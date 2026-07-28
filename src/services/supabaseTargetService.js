/**
 * supabaseTargetService.js
 * Clean version aligned with actual DB schema:
 * targets.target_amount
 */

import { supabase, invokeEdgeFunction } from './supabaseClient'

// ── Cache ─────────────────────────────────────────────────────────────────
let _cache = null
let _cacheAt = 0
const CACHE_TTL = 5 * 60 * 1000 // 5 minutes

// ── Normalize FY ──────────────────────────────────────────────────────────
function normFY(raw) {
  if (!raw) return null
  const s = raw.toString().trim()
  if (/^FY \d{2} - \d{2}$/.test(s)) return s
  const m = s.match(/(\d{2,4})\s*[-–]\s*(\d{2,4})/)
  if (m) return `FY ${m[1].slice(-2)} - ${m[2].slice(-2)}`
  return s
}

// ── Normalize Month ───────────────────────────────────────────────────────
const MON_MAP = {
  january:'Jan',february:'Feb',march:'Mar',april:'Apr',may:'May',june:'Jun',
  july:'Jul',august:'Aug',september:'Sep',october:'Oct',november:'Nov',december:'Dec',
  jan:'Jan',feb:'Feb',mar:'Mar',apr:'Apr',jun:'Jun',
  jul:'Jul',aug:'Aug',sep:'Sep',oct:'Oct',nov:'Nov',dec:'Dec',
}

function normMonth(raw) {
  if (!raw) return null
  const first = raw.toString().trim().split(/[\s,0-9]+/)[0].toLowerCase()
  return MON_MAP[first] || null
}

// ── Fetch All Targets ─────────────────────────────────────────────────────
export async function fetchAllTargets(force = false) {
  if (!force && _cache && Date.now() - _cacheAt < CACHE_TTL) return _cache

  const { data, error } = await supabase
    .from('targets')
    .select('fy, month, centre, product, target_amount')
    .order('fy')
    .order('month')
    .order('centre')
    .order('product')

  if (error) throw new Error(`Failed to fetch targets: ${error.message}`)

  const result = {}

  ;(data || []).forEach(row => {
    const fy      = normFY(row.fy)
    const month   = normMonth(row.month)
    const centre  = row.centre ? row.centre.trim() : null  // null = online target
    const product = row.product?.trim()
    const target  = parseFloat(row.target_amount) || 0

    // Skip rows missing the truly required fields; centre CAN be null (online)
    if (!fy || !month || !product) return

    if (!result[fy]) result[fy] = { centres: {}, online: {} }

    if (centre) {
      // Offline target — keyed by centre name
      if (!result[fy].centres[centre]) result[fy].centres[centre] = { months: {} }
      if (!result[fy].centres[centre].months[month]) {
        result[fy].centres[centre].months[month] = { products: {} }
      }
      result[fy].centres[centre].months[month].products[product] = target
    } else {
      // Online target — stored separately under result[fy].online
      if (!result[fy].online[month]) result[fy].online[month] = { products: {} }
      result[fy].online[month].products[product] = target
    }
  })

  _cache = result
  _cacheAt = Date.now()

  return result
}

// ── Get Single Target ─────────────────────────────────────────────────────
export async function getTarget(fy, month, centre, product) {
  const all = await fetchAllTargets()
  return all?.[fy]?.centres?.[centre]?.months?.[month]?.products?.[product] || 0
}

// ── Update Target ────────────────────────────────────────────────────────
export async function updateTarget({ fy, month, centre, product, newTarget, changedBy, note = '' }) {
  const rawFy = fy.replace('FY ', '').replace(/ - /g, '-').replace(/ /g, '')

  await invokeEdgeFunction('admin-targets', {
    method: 'POST',
    body: {
      fy: rawFy,
      month,
      centre: centre || null,
      product,
      target_amount: newTarget,
      note,
    }
  })

  _cache = null

  return { ok: true }
}


// ── Batch Update ──────────────────────────────────────────────────────────
export async function updateCentreMonth({ fy, month, centre, products, changedBy, note = '' }) {
  const results = await Promise.all(
    Object.entries(products).map(([product, value]) =>
      updateTarget({
        fy,
        month,
        centre,
        product,
        newTarget: parseFloat(value) || 0,
        changedBy,
        note,
      })
    )
  )

  _cache = null
  return results
}

// ── Fetch Change Log ──────────────────────────────────────────────────────
export async function fetchChangeLog(fy = null, limit = 100) {
  let q = supabase
    .from('target_change_log')
    .select('*')
    .order('changed_at', { ascending: false })
    .limit(limit)

  if (fy) q = q.eq('fy', fy.replace('FY ', '').replace(/ - /g, '-').replace(/ /g, ''))

  const { data, error } = await q

  if (error) throw new Error(`Change log fetch failed: ${error.message}`)
  return data || []
}

// ── FY List ───────────────────────────────────────────────────────────────
export async function fetchFYList() {
  const { data, error } = await supabase
    .from('targets')
    .select('fy')

  if (error) throw new Error(error.message)

  const fys = [...new Set((data || []).map(r => normFY(r.fy)).filter(Boolean))]
  return fys
}

// ── Invalidate Cache ──────────────────────────────────────────────────────
export function invalidateTargetCache() {
  _cache = null
}