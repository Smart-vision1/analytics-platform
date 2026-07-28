import React, { useMemo, useEffect, useState } from 'react'
import { formatCr, formatRevenue } from '../../utils/formatters'
import { fetchAllTargets } from '../../services/supabaseTargetService'

const ALL_MONTHS = ['Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec','Jan','Feb','Mar']

const Q_MONTHS = {
  Q1: ['Apr','May','Jun'], Q2: ['Jul','Aug','Sep'],
  Q3: ['Oct','Nov','Dec'], Q4: ['Jan','Feb','Mar'],
}

function centreMonthTotal(cd, m) {
  const prods = cd?.months?.[m]?.products || {}
  return Object.values(prods).reduce((s, v) => s + (parseFloat(v) || 0), 0)
}

// Returns { target, monthsSet } where monthsSet = number of months with non-zero targets
// allowedCentres — when non-empty, only those centres contribute to the target sum (RBAC)
function computeTargetFromData(allTargets, filters, allowedCentres = []) {
  if (!allTargets || !filters) return { target: null, monthsSet: 0 }
  const fyData = allTargets[filters?.fy]
  if (!fyData) return { target: null, monthsSet: 0 }

  const { month, quarter, centres: selCentres } = filters || {}

  // Apply RBAC: restrict to allowed centres when the user has restrictions
  const allCentresObj = fyData.centres || {}
  const centresObj = allowedCentres.length > 0
    ? Object.fromEntries(Object.entries(allCentresObj).filter(([k]) => allowedCentres.includes(k)))
    : allCentresObj

  const allCentresMonthTotal = (m) =>
    Object.values(centresObj).reduce((s, cd) => s + centreMonthTotal(cd, m), 0)

  if (selCentres?.length === 1) {
    const cd = centresObj[selCentres[0]]
    if (!cd) return { target: null, monthsSet: 0 }
    if (month && month !== 'All') {
      const t = centreMonthTotal(cd, month)
      return { target: t || null, monthsSet: t > 0 ? 1 : 0 }
    }
    if (quarter && quarter !== 'All') {
      const t = (Q_MONTHS[quarter] || []).reduce((s, m) => s + centreMonthTotal(cd, m), 0)
      return { target: t || null, monthsSet: (Q_MONTHS[quarter] || []).filter(m => centreMonthTotal(cd, m) > 0).length }
    }
    // Annual for single centre
    const monthsSet = ALL_MONTHS.filter(m => centreMonthTotal(cd, m) > 0).length
    const t = ALL_MONTHS.reduce((s, m) => s + centreMonthTotal(cd, m), 0)
    return { target: t || null, monthsSet }
  }

  if (selCentres?.length > 1) {
    // Filter centresObj to only selected centres
    const selCentresObj = Object.fromEntries(
      Object.entries(centresObj).filter(([k]) => selCentres.includes(k))
    )
    const selMonthTotal = (m) =>
      Object.values(selCentresObj).reduce((s, cd) => s + centreMonthTotal(cd, m), 0)

    if (month && month !== 'All') {
      const t = selMonthTotal(month)
      return { target: t || null, monthsSet: t > 0 ? 1 : 0 }
    }
    if (quarter && quarter !== 'All') {
      const t = (Q_MONTHS[quarter] || []).reduce((s, m) => s + selMonthTotal(m), 0)
      return { target: t || null, monthsSet: (Q_MONTHS[quarter]||[]).filter(m => selMonthTotal(m) > 0).length }
    }
    const monthsSet = ALL_MONTHS.filter(m => selMonthTotal(m) > 0).length
    const t = ALL_MONTHS.reduce((s, m) => s + selMonthTotal(m), 0)
    return { target: t || null, monthsSet }
  }

  if (month && month !== 'All') {
    const t = allCentresMonthTotal(month)
    return { target: t > 0 ? t : null, monthsSet: t > 0 ? 1 : 0 }
  }
  if (quarter && quarter !== 'All') {
    const t = (Q_MONTHS[quarter] || []).reduce((s, m) => s + allCentresMonthTotal(m), 0)
    return { target: t > 0 ? t : null, monthsSet: (Q_MONTHS[quarter] || []).filter(m => allCentresMonthTotal(m) > 0).length }
  }
  // Annual — sum all months; also count how many months have targets
  const monthsSet = ALL_MONTHS.filter(m => allCentresMonthTotal(m) > 0).length
  const annual    = ALL_MONTHS.reduce((s, m) => s + allCentresMonthTotal(m), 0)
  return { target: annual > 0 ? annual : null, monthsSet }
}

export default function GrowthTracker({
  currentRevenue,
  prevRevenue,
  offlineRevenue,
  onlineRevenue,
  selectedFY, filters,
  allowedCentres = [],
  showOffline = true,
  showOnline = true
}) {
  const [allTargets, setAllTargets] = useState(null)

  // Fetch Supabase targets once (cached internally in the service for 5 min)
  useEffect(() => {
    fetchAllTargets()
      .then(data => setAllTargets(data))
      .catch(() => setAllTargets({}))
  }, [])

  const { target, monthsSet } = useMemo(
    () => computeTargetFromData(allTargets, filters, allowedCentres),
    [allTargets, filters, allowedCentres]
  )

  const hasTarget    = target !== null && target !== undefined
  const hasData      = currentRevenue > 0
  const progress     = hasTarget && target > 0 ? Math.min((currentRevenue / target) * 100, 100) : 0
  const achieved     = hasTarget && target > 0 && currentRevenue >= target
  const needed       = hasTarget ? Math.max((target || 0) - currentRevenue, 0) : 0
  const growthNeeded = hasData && hasTarget && target > 0 && !achieved
    ? (((target - currentRevenue) / currentRevenue) * 100).toFixed(1) : null
  const yoyGrowth    = prevRevenue > 0 && hasData
    ? (((currentRevenue - prevRevenue) / prevRevenue) * 100).toFixed(1) : null

  const periodLabel = useMemo(() => {
    if (!filters) return selectedFY || 'FY'
    if (filters.month && filters.month !== 'All') return `${filters.month} Goal`
    if (filters.quarter && filters.quarter !== 'All') return `${filters.quarter} Goal`
    return `${selectedFY || 'FY'} Goal`
  }, [filters, selectedFY])

  const targetLabel = useMemo(() => {
    if (!filters) return null
    if (filters.month && filters.month !== 'All')
      return `Monthly target: ${hasTarget ? formatRevenue(target, true) : 'Not set'}`
    if (filters.quarter && filters.quarter !== 'All')
      return `Quarter target: ${hasTarget ? formatRevenue(target, true) : 'Not set'}`
    if (hasTarget && monthsSet < 12)
      return `Partial target (${monthsSet}/12 months set): ${formatCr(target)}`
    return `Annual target: ${hasTarget ? formatCr(target) : 'Not set'}`
  }, [filters, target, hasTarget, monthsSet])

  const yoyLabel = useMemo(() => {
    if (!filters) return 'vs LY'
    const isMTD = (filters.months?.length ?? 0) > 0
    return isMTD ? 'vs LY (same period)' : 'vs LY (YTD)'
  }, [filters])

  const subLabel = useMemo(() => {
    if (!filters) return '(Same period comparison)'
    const isMTD = (filters.months?.length ?? 0) > 0
    return isMTD ? '(Selected months comparison)' : '(YTD comparison)'
  }, [filters])

  return (
    <div className="card p-5 flex flex-col" style={{ boxShadow: '0 1px 4px 0 rgb(0 0 0 / 0.06)' }}>
      {/* Header */}
      <div className="flex items-start justify-between mb-4">
        <div>
          <h3 className="font-semibold text-gray-800">{periodLabel} Tracker</h3>
          <p className="text-xs text-gray-400 mt-0.5">{targetLabel}</p>
        </div>
        {hasTarget && hasData && (
          achieved ? (
            <span className="text-xs bg-emerald-50 text-emerald-700 px-2.5 py-1 rounded-full font-semibold border border-emerald-200 flex items-center gap-1">
              <span>✓</span> Achieved
            </span>
          ) : (
            <span className="text-xs bg-amber-50 text-amber-700 px-2.5 py-1 rounded-full font-semibold border border-amber-200">
              {progress.toFixed(1)}% of goal
            </span>
          )
        )}
      </div>

      {/* No target state */}
      {!hasTarget && (
        <div className="flex-1 flex flex-col items-center justify-center py-6 text-center">
          <div className="w-12 h-12 bg-gray-100 rounded-2xl flex items-center justify-center mb-3">
            <span className="text-2xl">🎯</span>
          </div>
          <p className="text-sm font-semibold text-gray-600">No target set</p>
          <p className="text-xs text-gray-400 mt-1 max-w-[160px]">
            Set targets in the Admin Panel → Target Management
          </p>
          {hasData && yoyGrowth && (
            <div className="mt-4 bg-blue-50 rounded-xl px-4 py-3 w-full border border-blue-100">
              <p className="text-xs text-blue-500 font-medium">YoY growth vs prev FY</p>
              <p className={`text-xl font-bold mt-0.5 ${parseFloat(yoyGrowth) >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                {parseFloat(yoyGrowth) >= 0 ? '↑' : '↓'} {Math.abs(parseFloat(yoyGrowth))}%
              </p>
              <p className="text-xs text-blue-400 mt-0.5">{formatRevenue(prevRevenue, true)} → {formatRevenue(currentRevenue, true)}</p>
            </div>
          )}
        </div>
      )}

      {/* Has target */}
      {hasTarget && (
        <>
          <div className="mb-4">
            <div className="flex justify-between text-xs text-gray-400 mb-1.5">
              <span>₹0</span>
              <span>{filters?.month && filters.month !== 'All' ? formatRevenue(target, true) : formatCr(target)}</span>
            </div>
            <div className="h-3 bg-gray-100 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-700 ${achieved ? 'bg-emerald-500' : 'bg-blue-600'}`}
                style={{ width: `${progress}%` }}
              />
            </div>
            {prevRevenue > 0 && (
              <p className="text-xs text-gray-400 mt-1.5">
                {filters?.months?.length > 0 ? 'Prev FY (same period):' : 'Prev FY YTD actual:'} {formatCr(prevRevenue)}
              </p>
            )}
          </div>

          {/* Offline / Online breakdown pills */}
          <div className="flex gap-2 mb-4">
            {showOffline && (
              <div className="flex-1 bg-blue-50 border border-blue-100 rounded-xl px-3 py-2">
                <div className="flex items-center gap-1.5 mb-1">
                  <span className="text-xs">🏢</span>
                  <span className="text-xs font-semibold text-blue-700">Offline</span>
                </div>
                <p className="text-sm font-bold text-blue-800">{formatRevenue(offlineRevenue, true)}</p>
                <p className="text-xs text-blue-400 mt-0.5">
                  {hasTarget ? `of ${formatRevenue(target, true)} target` : 'target set'}
                </p>
              </div>
            )}
            {showOnline && (
              <div className="flex-1 bg-violet-50 border border-violet-100 rounded-xl px-3 py-2">
                <div className="flex items-center gap-1.5 mb-1">
                  <span className="text-xs">🌐</span>
                  <span className="text-xs font-semibold text-violet-700">Online</span>
                </div>
                <p className="text-sm font-bold text-violet-800">{formatRevenue(onlineRevenue, true)}</p>
                <p className="text-xs text-violet-400 mt-0.5">no target yet</p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2 mt-auto">
            <div className={`rounded-xl p-3 text-center ${achieved ? 'bg-emerald-50 border border-emerald-100' : 'bg-gray-50'}`}>
              <p className={`text-xs mb-0.5 font-medium ${achieved ? 'text-emerald-500' : 'text-gray-400'}`}>Current</p>
              <p className={`text-sm font-bold leading-tight ${achieved ? 'text-emerald-700' : 'text-gray-800'}`}>
                {hasData ? formatRevenue(currentRevenue, true) : '—'}
              </p>
            </div>

            {achieved ? (
              <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-3 text-center">
                <p className="text-xs text-emerald-500 font-medium mb-0.5">Over target</p>
                <p className="text-sm font-bold text-emerald-700 leading-tight">+{formatRevenue(currentRevenue - target, true)}</p>
              </div>
            ) : (
              <div className="bg-amber-50 border border-amber-100 rounded-xl p-3 text-center">
                <p className="text-xs text-amber-600 font-medium mb-0.5">Still needed</p>
                <p className="text-sm font-bold text-amber-700 leading-tight">{hasData ? formatRevenue(needed, true) : formatRevenue(target, true)}</p>
              </div>
            )}

            <div className="bg-blue-50 border border-blue-100 rounded-xl p-3 text-center">
              {achieved ? (
                <>
                  <p className="text-xs text-blue-500 font-medium mb-0.5">Exceeded</p>
                  <p className="text-sm font-bold text-blue-700 leading-tight">
                    {((currentRevenue / target - 1) * 100).toFixed(1)}%
                  </p>
                </>
              ) : yoyGrowth ? (
                <>
                  <p className="text-xs text-blue-500 font-medium mb-0.5">{yoyLabel}</p>
                  <p className={`text-sm font-bold leading-tight ${parseFloat(yoyGrowth) >= 0 ? 'text-blue-700' : 'text-red-500'}`}>
                    {parseFloat(yoyGrowth) >= 0 ? '↑' : ''}{yoyGrowth}%
                  </p>
                  <p className="text-[10px] text-gray-400 leading-tight">{subLabel}</p>
                </>
              ) : growthNeeded ? (
                <>
                  <p className="text-xs text-blue-500 font-medium mb-0.5">Growth req.</p>
                  <p className="text-sm font-bold text-blue-700 leading-tight">{growthNeeded}%</p>
                </>
              ) : (
                <>
                  <p className="text-xs text-blue-500 font-medium mb-0.5">Progress</p>
                  <p className="text-sm font-bold text-blue-700 leading-tight">{progress.toFixed(1)}%</p>
                </>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
