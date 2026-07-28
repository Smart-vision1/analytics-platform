import { useState, useEffect, useMemo } from 'react'
import {
  fetchSheetData,
  applyFilters,
  computeMonthlyTrend,
  computeProductMix,
  computeCentreLeaderboard,
  computeModeSplit,
  computeTypeSplit,
  getFilterOptions,
} from '../services/sheetsService'


// ── Helper: compute KPI object from a set of rows + classroomType mode ────
function computeKPIsForMode(rows, ct) {
  const totalRevenue   = rows.reduce((s, r) => s + r.revenue, 0)
  const totalCount     = rows.reduce((s, r) => s + r.count,   0)
  const classroomCount = rows.filter(isClassroom).reduce((s, r) => s + r.count, 0)
  const ncRows         = rows.filter(isNonClassroom)
  const ncRevenue      = ncRows.reduce((s, r) => s + r.revenue, 0)
  const ncCount        = ncRows.reduce((s, r) => s + r.count,   0)
  const activeCentres  = new Set(rows.map(r => r.centre)).size

  if (ct === 'Classroom') {
    // Revenue = TOTAL always (classroom rule). Count = classroom only. ARPU = total / classroom.
    const arpu = classroomCount > 0 ? Math.round(totalRevenue / classroomCount) : 0
    return { totalRevenue, totalCount: classroomCount, classroomCount, arpu, activeCentres }
  }
  if (ct === 'Non Classroom') {
    // Revenue = NC only. Count = NC count. ARPU = NC rev / NC count.
    const arpu = ncCount > 0 ? Math.round(ncRevenue / ncCount) : 0
    return { totalRevenue: ncRevenue, totalCount: ncCount, classroomCount, arpu, activeCentres }
  }
  // All: total revenue, total count, ARPU = total / classroom
  const arpu = classroomCount > 0 ? Math.round(totalRevenue / classroomCount) : 0
  return { totalRevenue, totalCount, classroomCount, arpu, activeCentres }
}

// ── Apply NC filter to rows for charts (current + prev year consistent) ───
function applyClassroomFilter(rows, ct) {
  if (ct === 'Non Classroom') return rows.filter(isNonClassroom)
  return rows  // Classroom or All → all rows (classroom rule: revenue = total)
}

let _cachedData = null
let _fetchPromise = null

export function useSheetData(filters = {}, classroomCats = []) {
  const isClassroom    = r => classroomCats.includes((r.category || '').trim())
  const isNonClassroom = r => !classroomCats.includes((r.category || '').trim())
  const [rawData, setRawData] = useState(_cachedData)
  const [loading, setLoading] = useState(!_cachedData)
  const [error,   setError]   = useState(null)

  useEffect(() => {
    if (_cachedData) { setRawData(_cachedData); setLoading(false); return }
    if (!_fetchPromise) {
      _fetchPromise = fetchSheetData()
        .then(data => { _cachedData = data; return data })
        .catch(err  => { _fetchPromise = null; throw err })
    }
    _fetchPromise
      .then(data => { setRawData(data); setLoading(false) })
      .catch(err  => { setError(err.message || 'Failed to load data'); setLoading(false) })
  }, [])

  const ct = filters.classroomType || 'All'

  // ── Base filtered data (no classroomType) — current FY ──────────────────
  const baseData = useMemo(() => {
    if (!rawData) return []
    return applyFilters(rawData, { ...filters, classroomType: 'All' })
  }, [rawData, filters])

  // ── Chart/leaderboard data — current FY, with NC filter if needed ────────
  const filteredData = useMemo(() => applyClassroomFilter(baseData, ct), [baseData, ct])

  // ── Prev FY base data (no classroomType) ────────────────────────────────
  const prevBaseData = useMemo(() => {
    if (!rawData || !filters.fy) return []
    const prevFY = filters.fy === 'FY 25 - 26' ? 'FY 24 - 25'
                 : filters.fy === 'FY 24 - 25' ? 'FY 23 - 24' : null
    if (!prevFY) return []
    return applyFilters(rawData, { ...filters, fy: prevFY, classroomType: 'All' })
  }, [rawData, filters])

  // ── Prev FY chart data — same NC filter as current for apples-to-apples ──
  const prevFYData = useMemo(() => applyClassroomFilter(prevBaseData, ct), [prevBaseData, ct])

  // ── KPIs: mode-aware for current FY ──────────────────────────────────────
  const kpis = useMemo(() => computeKPIsForMode(baseData, ct), [baseData, ct])

  // ── prev KPIs: same mode so YoY is apples-to-apples ─────────────────────
  const prevKpis = useMemo(() => computeKPIsForMode(prevBaseData, ct), [prevBaseData, ct])

  // ── totalRevenueForTracker: ALWAYS full revenue for Growth Tracker ───────
  // Growth Tracker shows progress vs annual target — always use total, never NC-only
  const totalRevenueForTracker = useMemo(
    () => baseData.reduce((s, r) => s + r.revenue, 0),
    [baseData]
  )
  const prevTotalRevenueForTracker = useMemo(
    () => prevBaseData.reduce((s, r) => s + r.revenue, 0),
    [prevBaseData]
  )

  // ── Charts — both current and prev use the same NC filter ────────────────
  const monthlyTrend      = useMemo(() => computeMonthlyTrend(filteredData, prevFYData, classroomCats),      [filteredData, prevFYData, classroomCats])
  const productMix        = useMemo(() => computeProductMix(filteredData),                                   [filteredData])
  const centreLeaderboard = useMemo(() => computeCentreLeaderboard(filteredData, prevFYData, classroomCats), [filteredData, prevFYData, classroomCats])
  const modeSplit         = useMemo(() => computeModeSplit(filteredData),                      [filteredData])
  const typeSplit         = useMemo(() => computeTypeSplit(filteredData),                      [filteredData])
  const filterOptions     = useMemo(() => getFilterOptions(rawData || []),                    [rawData])

  return {
    rawData,
    filteredData,
    loading,
    error,
    kpis,
    prevKpis,
    monthlyTrend,
    productMix,
    centreLeaderboard,
    modeSplit,
    typeSplit,
    filterOptions,
    totalRows: rawData?.length || 0,
    // Separate tracker revenue — always total, never filtered by classroomType
    totalRevenueForTracker,
    prevTotalRevenueForTracker,
  }
}
