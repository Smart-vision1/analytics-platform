import React from 'react'
import { formatCr, formatNumber, formatRevenue } from '../utils/formatters'

const ACCENTS = {
  'Total Revenue':    { color: 'bg-blue-500',   light: 'bg-blue-50',   text: 'text-blue-700' },
  'Total Admissions': { color: 'bg-violet-500',  light: 'bg-violet-50', text: 'text-violet-700' },
  'ARPU':             { color: 'bg-emerald-500', light: 'bg-emerald-50',text: 'text-emerald-700' },
  'Active Centres':   { color: 'bg-amber-500',   light: 'bg-amber-50',  text: 'text-amber-700' },
}

export default function KPICard({ title, value, format = 'currency', growth, subtitle, loading, growthLabel = 'vs last FY', prevValue }) {
  const formatted = formatValue(value, format)
  const isPositive = parseFloat(growth) > 0
  const isNegative = parseFloat(growth) < 0
  const accent = ACCENTS[title] || { color: 'bg-gray-400', light: 'bg-gray-50', text: 'text-gray-600' }

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-5 relative overflow-hidden"
      style={{ boxShadow: '0 1px 4px 0 rgb(0 0 0 / 0.06)' }}>
      {/* Accent strip */}
      <div className={`absolute top-0 left-0 right-0 h-0.5 ${accent.color}`} />

      <div className="flex items-start justify-between">
        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider">{title}</p>
        <div className={`w-7 h-7 rounded-lg ${accent.light} flex items-center justify-center flex-shrink-0`}>
          <div className={`w-2.5 h-2.5 rounded-full ${accent.color}`} />
        </div>
      </div>

      {loading ? (
        <div className="mt-3 h-8 w-32 bg-gray-100 rounded-lg animate-pulse" />
      ) : (
        <p className="text-2xl font-bold text-gray-900 mt-2 leading-none tracking-tight">{formatted}</p>
      )}

      <div className="flex items-center gap-2 mt-3 min-h-[20px]">
        {growth !== null && growth !== undefined && !loading ? (
          <span className={`inline-flex items-center gap-0.5 text-xs font-bold px-2 py-0.5 rounded-full ${
            isPositive ? 'bg-emerald-50 text-emerald-700' :
            isNegative ? 'bg-red-50 text-red-600' :
            'bg-gray-100 text-gray-500'
          }`}>
            {isPositive ? '↑' : isNegative ? '↓' : '—'} {Math.abs(parseFloat(growth))}%
          </span>
        ) : null}
        {subtitle && <span className="text-xs text-gray-400">{subtitle}</span>}
        {growth !== null && growth !== undefined && !subtitle && (
          <span className="text-xs text-gray-400">{growthLabel}</span>
        )}
      </div>
      {prevValue != null && !loading && (
        <div className="text-[10px] text-gray-400 mt-1.5">
          LY: <span className="font-semibold text-gray-500">{formatValue(prevValue, format)}</span>
        </div>
      )}
    </div>
  )
}

function formatValue(value, format) {
  if (value === null || value === undefined) return '—'
  switch (format) {
    case 'cr': return formatCr(value)
    case 'currency': return formatRevenue(value, true)
    case 'number': return formatNumber(value)
    case 'percent': return `${value}%`
    default: return value?.toString()
  }
}
