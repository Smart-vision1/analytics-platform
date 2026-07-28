/**
 * useSalesData.js — stable refs, RBAC guard, ConfigContext integration
 */
import { useState, useEffect, useMemo, useRef } from 'react'
import { useConfig } from '../context/ConfigContext'
import { useAuth } from './useAuth'
import {
  fetchSalesData, applyFilters,
  computeMonthlyTrend, computeProductMix, computeCentreLeaderboard,
  computeModeSplit, computeTypeSplit, getFilterOptions,
  clearSalesCache, checkSalesFreshness,
} from '../services/salesService'

// Session cache — prevents refetch on SPA navigation
// Keyed by userEmail so user switch invalidates immediately
let _sessionCache = { data: null, email: null, ts: 0 }
let _fetchPromise = null

export function invalidateSalesData() {
  clearSalesCache()
  _sessionCache = { data: null, email: null, ts: 0 }
  _fetchPromise = null
}

function getPrevFY(fy) {
  const m = fy?.match(/FY (\d{2}) - (\d{2})/)
  if (!m) return null
  return `FY ${parseInt(m[1])-1} - ${parseInt(m[2])-1}`
}

// Stable empty array ref — prevents useMemo firing on every render
const EMPTY_ARR = []

export function useSalesData(filters = {}) {
  const config = useConfig()
  const auth   = useAuth()
  const [refreshTrigger, setRefreshTrigger] = useState(0)

  // Pull access arrays — use stable refs to prevent cascade re-renders
  const allowedCentres  = auth?.allowedCentres  || EMPTY_ARR
  const allowedProducts = auth?.allowedProducts || EMPTY_ARR
  const allowedTeams    = auth?.allowedTeams    || EMPTY_ARR
  const canSeeAll       = auth?.canSeeAll       ?? true
  const userEmail       = auth?.user?.email     || ''
  const isAdmin         = auth?.isAdmin         ?? false
  const centresUnrestricted = auth?.centresUnrestricted ?? true
  const teamsUnrestricted   = auth?.teamsUnrestricted   ?? true

  const { classroomCats: classroomCatsList } = useConfig()
  const classroomCats = useMemo(
    () => new Set((classroomCatsList || []).map(n => n.trim().toLowerCase())),
    [classroomCatsList],
  )

  const [rawData, setRawData] = useState(_sessionCache.data)
  const [loading, setLoading] = useState(!_sessionCache.data)
  const [error,   setError]   = useState(null)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true

    // Session cache hit — show cached data immediately, check freshness in background
    if (_sessionCache.data && _sessionCache.email === userEmail) {
      setRawData(_sessionCache.data)
      setLoading(false)

      const allFYsForCheck = (config?.financialYears || ['FY 26 - 27','FY 25 - 26','FY 24 - 25'])
        .map(fy => fy.replace('FY ', '').replace(/ - /g, '-').replace(/ /g, ''))
        .filter(Boolean)
      const currentFYForCheck = allFYsForCheck[0] || '26-27'

      checkSalesFreshness(currentFYForCheck).then(latestDbTs => {
        if (!mounted.current) return
        if (latestDbTs > (_sessionCache.ts || 0)) {
          invalidateSalesData()
          setRefreshTrigger(n => n + 1)
        }
      })
      return
    }

    if (!_fetchPromise) {
      // Derive stored FY list from config
      // ConfigContext orders FYs descending — first = current
      const allFYs = (config?.financialYears || ['FY 26 - 27','FY 25 - 26','FY 24 - 25'])
        .map(fy => fy.replace('FY ', '').replace(/ - /g, '-').replace(/ /g, ''))
        .filter(Boolean)
      const currentFY = allFYs[0] || '26-27'

      _fetchPromise = fetchSalesData({
        userEmail,
        isAdmin,
        canSeeAll,
        allowedCentres: isAdmin || canSeeAll ? [] : allowedCentres,
        allowedTeams:   isAdmin || canSeeAll ? [] : allowedTeams,
        allFYs,
        currentFY,
      })
        .then(d => {
          _sessionCache = { data: d, email: userEmail, ts: Date.now() }
          _fetchPromise = null
          return d
        })
        .catch(e => { _fetchPromise = null; throw e })
    }

    _fetchPromise
      .then(d => {
        if (mounted.current) { setRawData(d); setLoading(false) }
      })
      .catch(e => {
        if (mounted.current) {
          setError(e.message || 'Failed to load data')
          setLoading(false)
        }
      })

    return () => { mounted.current = false }
  }, [userEmail, refreshTrigger])  // only re-run if user changes or manual refresh triggered

  const ct = filters.classroomType || 'All'

  const accessFilteredData = useMemo(() => {
    if (!rawData) return EMPTY_ARR

    // Admin / executive — unrestricted, see everything
    if (canSeeAll) return rawData

    // Both explicitly unrestricted — see everything
    if (centresUnrestricted && teamsUnrestricted) return rawData

    return rawData.filter(r => {
      const isOnlineRow = r.cocoFofo === 'Online'

      if (isOnlineRow) {
        // Online row — check teamsUnrestricted flag
        if (teamsUnrestricted) return true  // all online teams allowed
        // Restricted to specific teams — must match allowedTeams
        return allowedTeams.length > 0 && (
          allowedTeams.includes(r.centre) ||
          allowedTeams.includes(r.product)
        )
      } else {
        // Offline row — check centresUnrestricted flag
        if (centresUnrestricted) return true  // all offline centres allowed
        // Restricted to specific centres
        return allowedCentres.includes(r.centre)
      }
    })
  }, [rawData, allowedCentres, allowedTeams, canSeeAll, centresUnrestricted, teamsUnrestricted])

  const baseData = useMemo(() => {
    if (!accessFilteredData.length) return EMPTY_ARR
    const base = applyFilters(accessFilteredData, { ...filters, classroomType: 'All' })
    if (!filters.onlineTeams || filters.onlineTeams.length === 0) return base
    const hasCentres = filters.centres?.length > 0
    return base.filter(r => {
      if (r.cocoFofo === 'Online') {
        // Online row: must match a selected online team
        return (
          filters.onlineTeams.includes(r.onlineTeam) ||
          filters.onlineTeams.includes(r.online_team) ||
          filters.onlineTeams.includes(r.centre)
        )
      } else {
        // Offline row: only keep if centres filter is
        // also active (user selected both POS + online team)
        return hasCentres
      }
    })
  }, [accessFilteredData, filters])

  const isMTD = (filters.months?.length ?? 0) > 0

  const FY_MONTH_ORDER = [
    'Apr','May','Jun','Jul','Aug','Sep',
    'Oct','Nov','Dec','Jan','Feb','Mar'
  ]

  // Latest month present in current baseData (by FY month order)
  const latestMonthLabel = useMemo(() => {
    if (!baseData.length) return null
    const months = [...new Set(baseData.map(r => r.monthLabel))]
    return months.sort(
      (a, b) => FY_MONTH_ORDER.indexOf(a) - FY_MONTH_ORDER.indexOf(b)
    ).at(-1) ?? null
  }, [baseData])

  // maxDay = max day in the LATEST month of current data
  // (not across all months — April day 30 should not cap May)
  const maxDay = useMemo(() => {
    if (!baseData.length || !latestMonthLabel) return null
    return baseData
      .filter(r => r.monthLabel === latestMonthLabel)
      .reduce((m, r) => Math.max(m, r.day || 0), 0) || null
  }, [baseData, latestMonthLabel])

  // Months present in current baseData — used to scope prevBaseData
  const ytdMonths = useMemo(
    () => new Set(baseData.map(r => r.monthLabel)),
    [baseData]
  )

  const normCat    = v => (v || '').trim().toLowerCase()
  const isClassroom    = r => classroomCats.has(normCat(r.category))
  const isNonClassroom = r => !classroomCats.has(normCat(r.category))

  const filteredData = useMemo(() => {
    if (ct === 'Non Classroom') return baseData.filter(isNonClassroom)
    return baseData
  }, [baseData, ct, classroomCats])

  const prevBaseData = useMemo(() => {
    if (!accessFilteredData.length || !filters.fy) return EMPTY_ARR
    const prevFY = getPrevFY(filters.fy)
    if (!prevFY) return EMPTY_ARR

    // Apply all filters except fy + months
    // then scope to same months as current data
    let base = applyFilters(
      accessFilteredData,
      { ...filters, fy: prevFY, months: [], classroomType: 'All' }
    ).filter(r => ytdMonths.has(r.monthLabel))

    // Day cap logic:
    // Cap ONLY the latest month to maxDay.
    // Completed months (e.g. Apr/May when today is June) are left uncapped.
    if (maxDay) {
      base = base.filter(r =>
        r.monthLabel !== latestMonthLabel ||
        (r.day || 0) <= maxDay
      )
    }

    if (!filters.onlineTeams || filters.onlineTeams.length === 0) return base
    const hasCentres = filters.centres?.length > 0
    return base.filter(r => {
      if (r.cocoFofo === 'Online') {
        return (
          filters.onlineTeams.includes(r.onlineTeam) ||
          filters.onlineTeams.includes(r.online_team) ||
          filters.onlineTeams.includes(r.centre)
        )
      } else {
        return hasCentres
      }
    })
  }, [accessFilteredData, filters, maxDay,
      latestMonthLabel, ytdMonths])

  // 3-year chart: 2 FYs ago
  const prevPrevBaseData = useMemo(() => {
    if (!accessFilteredData.length || !filters.fy) return EMPTY_ARR
    const prevFY = getPrevFY(filters.fy)
    if (!prevFY) return EMPTY_ARR
    const prevPrevFY = getPrevFY(prevFY)
    if (!prevPrevFY) return EMPTY_ARR

    let base = applyFilters(
      accessFilteredData,
      { ...filters, fy: prevPrevFY, months: [], classroomType: 'All' }
    ).filter(r => ytdMonths.has(r.monthLabel))

    if (maxDay) {
      base = base.filter(r =>
        r.monthLabel !== latestMonthLabel ||
        (r.day || 0) <= maxDay
      )
    }

    if (!filters.onlineTeams || filters.onlineTeams.length === 0) return base
    const hasCentres = filters.centres?.length > 0
    return base.filter(r => {
      if (r.cocoFofo === 'Online') {
        return (
          filters.onlineTeams.includes(r.onlineTeam) ||
          filters.onlineTeams.includes(r.online_team) ||
          filters.onlineTeams.includes(r.centre)
        )
      } else {
        return hasCentres
      }
    })
  }, [accessFilteredData, filters, maxDay,
      latestMonthLabel, ytdMonths])

  const prevFYData = useMemo(() => {
    if (ct === 'Non Classroom') return prevBaseData.filter(isNonClassroom)
    return prevBaseData
  }, [prevBaseData, ct, classroomCats])

  function computeKPIs(rows) {
    const totalRevenue   = rows.reduce((s,r) => s+(Number(r.revenue)||0), 0)
    const totalCount     = rows.reduce((s,r) => s+(Number(r.count)||0), 0)
    const classroomCount = rows.filter(isClassroom).reduce((s,r) => s+r.count, 0)
    const ncRows         = rows.filter(isNonClassroom)
    const ncRevenue      = ncRows.reduce((s,r) => s+(Number(r.revenue)||0), 0)
    const ncCount        = ncRows.reduce((s,r) => s+(Number(r.count)||0), 0)
    const activeCentres  = new Set(rows.filter(r=>r.cocoFofo!=='Online').map(r=>r.centre)).size
    if (ct==='Classroom')    return { totalRevenue, totalCount:classroomCount, classroomCount, arpu:classroomCount>0?Math.round(totalRevenue/classroomCount):0, activeCentres }
    if (ct==='Non Classroom') return { totalRevenue:ncRevenue, totalCount:ncCount, classroomCount, arpu:ncCount>0?Math.round(ncRevenue/ncCount):0, activeCentres }
    return { totalRevenue, totalCount, classroomCount, arpu:classroomCount>0?Math.round(totalRevenue/classroomCount):0, activeCentres }
  }

  const kpis     = useMemo(() => computeKPIs(baseData),     [baseData, ct, classroomCats])
  const prevKpis = useMemo(() => computeKPIs(prevBaseData), [prevBaseData, ct, classroomCats])
  const totalRevenueForTracker     = useMemo(() => baseData.reduce((s,r)=>s+(Number(r.revenue)||0),0),     [baseData])
  const prevTotalRevenueForTracker = useMemo(() => prevBaseData.reduce((s,r)=>s+(Number(r.revenue)||0),0), [prevBaseData])
  const monthlyTrend         = useMemo(() => computeMonthlyTrend(filteredData, prevFYData, classroomCatsList),      [filteredData, prevFYData, classroomCatsList])
  const prevPrevMonthlyTrend = useMemo(() => computeMonthlyTrend(prevPrevBaseData, EMPTY_ARR, classroomCatsList), [prevPrevBaseData, classroomCatsList])
  const productMix        = useMemo(() => computeProductMix(filteredData),                    [filteredData])
  const centreLeaderboard = useMemo(() => computeCentreLeaderboard(filteredData, prevFYData, classroomCatsList), [filteredData, prevFYData, classroomCatsList])
  const modeSplit         = useMemo(() => computeModeSplit(filteredData),                      [filteredData])
  const typeSplit         = useMemo(() => computeTypeSplit(filteredData),                      [filteredData])

  // filterOptions — products from SALES DATA (single source of truth, no duplicates)
  const filterOptions = useMemo(() => {
    if (!config?.loaded) return {}
    const base = getFilterOptions(accessFilteredData)

    // Offline centres from DB config (clean list)
    const allCentres = config.centres || []
    const centreList = allowedCentres.length > 0 && !canSeeAll
      ? allCentres.filter(c => allowedCentres.includes(c))
      : allCentres

    // Online product channels = distinct product values from ACTUAL online sales rows
    // This avoids the dash vs space naming mismatch between DB and CRM
    const onlineChannels = [...new Set(
      (accessFilteredData || [])
        .filter(r => r.cocoFofo === 'Online' && r.product)
        .map(r => r.product)
    )].sort()

    // POS = offline centres + online product channels
    const posList = [...centreList, ...onlineChannels]

    // Products from SALES DATA only — avoids mismatch with products table naming
    const salesProducts = [...new Set(
      (accessFilteredData || []).map(r => r.product).filter(Boolean)
    )].sort()
    const products = allowedProducts.length > 0 && !canSeeAll
      ? salesProducts.filter(p => allowedProducts.includes(p))
      : salesProducts

    return {
      ...base,
      financialYears: config.financialYears,
      quarters:       config.quarters,
      products,
      modes:          config.modes,
      cocoFofo:       config.attributionTypes,
      categories:     config.categories,
      centres:        posList,   // kept as 'centres' for filter state compatibility
      pos:            posList,
    }
  }, [accessFilteredData, config, allowedCentres, allowedProducts, canSeeAll])

  return {
    rawData: accessFilteredData,
    filteredData, loading, error,
    kpis, prevKpis,
    monthlyTrend, productMix, centreLeaderboard, modeSplit, typeSplit,
    filterOptions,
    totalRows: accessFilteredData?.length || 0,
    totalRevenueForTracker, prevTotalRevenueForTracker,
    prevPrevMonthlyTrend,
    isMTD,
    maxDay,
    latestMonthLabel,
    refresh: () => { invalidateSalesData(); setRefreshTrigger(n => n + 1) },
  }
}
