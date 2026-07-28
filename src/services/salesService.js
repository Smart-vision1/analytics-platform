/**
 * salesService.js
 * Fetches ALL sales rows from Supabase: COCO + FOFO + Online
 * Online rows: centre_name may be null → normalized to 'Online'
 */

import { supabase } from './supabaseClient'
import {
  applyFilters,
  computeMonthlyTrend,
  computeProductMix,
  computeCentreLeaderboard,
  computeModeSplit,
  computeTypeSplit,
  getFilterOptions,
} from './sheetsService'

export {
  applyFilters, computeMonthlyTrend, computeProductMix,
  computeCentreLeaderboard, computeModeSplit, computeTypeSplit, getFilterOptions,
}

const MONTH_ABBR = {
  January:'Jan', February:'Feb', March:'Mar',    April:'Apr',
  May:'May',     June:'Jun',     July:'Jul',      August:'Aug',
  September:'Sep', October:'Oct', November:'Nov', December:'Dec',
}

function normalizeRow(row) {
  const [fyA, fyB] = (row.fy || '').split('-')
  const financialYear = `FY ${fyA} - ${fyB}`
  const monthLabel = MONTH_ABBR[row.month_name] || (row.month_name || '').slice(0, 3)
  const saleDate   = new Date(row.sale_date)
  const yearShort  = saleDate.getFullYear().toString().slice(-2)
  const attrType   = row.attribution_type || ''
  const isOnline   = attrType === 'Online'

  // Centre: offline rows use centre_name, online rows use 'Online'
  const centre = isOnline
    ? (row.online_team || 'Online')
    : (row.centre_name || '')

  const studentName = (row.student_name ?? '').toString().trim()
  const courseName = (row.course_name ?? '').toString().trim()

  return {
    financialYear,
    quarter:    row.quarter   || '',
    month:      saleDate,
    monthLabel,
    monthYear:  `${monthLabel} ${yearShort}`,
    centre,
    pos:        centre,
    cocoFofo:   attrType,         // 'COCO' | 'FOFO' | 'Online'
    product:    (row.product || '').trim(),
    category:   (row.category || '').trim(),
    mode:       row.mode     || (isOnline ? 'Online' : 'Hybrid'),
    revenue:    Number(parseFloat(row.revenue)) || 0,
    count:      1,
    day:        row.sale_date ? new Date(row.sale_date).getDate() : null,
    examYear:   row.exam_year != null ? row.exam_year.toString() : '',
    isOnline,
    packageId:     row.package_id || '',
    studentUserId: row.student_user_id != null ? row.student_user_id.toString() : '',
    studentName:   studentName || 'Unknown',
    courseName:    courseName || '',
  }
}

const PAGE_SIZE     = 1000
const CACHE_VERSION = 'v4-fy-user-scoped'
const CURRENT_TTL   = 45 * 60 * 1000  // 45 min for current FY
// Historical FYs: no TTL — they never change

function _cacheKey(storedFY, userEmail) {
  return `sales_${CACHE_VERSION}_${storedFY}_${
    (userEmail || 'anon').replace(/[@.]/g, '_')
  }`
}

function _readCache(key, isCurrentFY) {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const { rows, ts } = JSON.parse(raw)
    if (!Array.isArray(rows) || !rows.length) return null
    if (isCurrentFY && Date.now() - ts > CURRENT_TTL) return null
    return rows  // raw DB rows pre-normalizeRow
  } catch { return null }
}

function _writeCache(key, rows) {
  try {
    localStorage.setItem(key, JSON.stringify({ rows, ts: Date.now() }))
  } catch { /* quota exceeded — non-fatal */ }
}

export function clearSalesCache() {
  try {
    const prefix = `sales_${CACHE_VERSION}_`
    Object.keys(localStorage)
      .filter(k => k.startsWith(prefix))
      .forEach(k => localStorage.removeItem(k))
  } catch {}
}

export async function checkSalesFreshness(storedFY) {
  try {
    const { data } = await supabase
      .from('sales')
      .select('created_at')
      .eq('fy', storedFY)
      .order('created_at', { ascending: false })
      .limit(1)
    return data?.[0]?.created_at ? new Date(data[0].created_at).getTime() : 0
  } catch {
    return 0
  }
}

async function _fetchOneFY(storedFY, {
  userEmail, isAdmin, canSeeAll,
  allowedCentres, allowedTeams,
  isCurrentFY,
}) {
  const key    = _cacheKey(storedFY, userEmail)
  const cached = _readCache(key, isCurrentFY)
  if (cached) {
    return cached.map(normalizeRow)
  }

  let allRows = [], from = 0

  while (true) {
    let query = supabase
      .from('sales')
      .select(
        'sale_date, fy, quarter, month_name, ' +
        'centre_name, attribution_type, online_team, ' +
        'product, category, mode, revenue, exam_year, ' +
        'package_id, student_name, course_name, student_user_id'
      )
      .eq('fy', storedFY)
      .in('attribution_type', ['COCO', 'FOFO', 'Online'])
      .order('id', { ascending: true })   // REQUIRED — never remove
      .range(from, from + PAGE_SIZE - 1)

    // DB-level scoping — skip entirely for admin/canSeeAll
    if (!isAdmin && !canSeeAll) {
      const hasCentres = allowedCentres.length > 0
      const hasTeams   = allowedTeams.length   > 0
      if (hasCentres && !hasTeams) {
        query = query.in('centre_name', allowedCentres)
      } else if (hasTeams && !hasCentres) {
        query = query.in('online_team', allowedTeams)
      }
      // Mixed or neither: no DB filter; client RBAC in useSalesData handles it
    }

    const { data, error } = await query
    if (error) throw new Error(`FY ${storedFY}: ${error.message}`)
    if (!data || data.length === 0) break

    allRows = allRows.concat(data)
    if (data.length < PAGE_SIZE) break
    from += PAGE_SIZE
  }

  _writeCache(key, allRows)
  return allRows.map(normalizeRow)
}

/**
 * Main fetch — all FYs in parallel, each cached separately.
 */
export async function fetchSalesData({
  userEmail      = '',
  isAdmin        = false,
  canSeeAll      = false,
  allowedCentres = [],
  allowedTeams   = [],
  allFYs         = [],
  currentFY      = '',
} = {}) {
  if (!allFYs.length) {
    // Fallback if config not ready — legacy behaviour
    allFYs    = ['26-27', '25-26', '24-25']
    currentFY = '26-27'
  }

  const results = await Promise.all(
    allFYs.map(fy =>
      _fetchOneFY(fy, {
        userEmail, isAdmin, canSeeAll,
        allowedCentres, allowedTeams,
        isCurrentFY: fy === currentFY,
      })
    )
  )

  return results.flat()
}
