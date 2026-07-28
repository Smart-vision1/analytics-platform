import React, { useState, useMemo, useEffect } from 'react'
import ReactDOM from 'react-dom'
import { useConfig } from '../context/ConfigContext'
import { useAuth } from '../hooks/useAuth'
import { useSalesData } from '../hooks/useSalesData'
import KPICard from '../components/KPICard'
import RevenueChart from '../components/charts/RevenueChart'
import ProductMixChart from '../components/charts/ProductMixChart'
import ModeSplitChart from '../components/charts/ModeSplitChart'
import CentreLeaderboard from '../components/CentreLeaderboard'
import GrowthTracker from '../components/charts/GrowthTracker'
import { formatGrowth, formatRevenue, formatNumber, absoluteTitle } from '../utils/formatters'

// ── Filter Pill ───────────────────────────────────────────────────────────
function FilterPill({ label, options, value, onChange, multi, selected = [], searchable = false }) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const isActive = multi ? selected.length > 0 : (value && value !== 'All')
  const display = multi
    ? selected.length === 0 ? label : `${label} (${selected.length})`
    : (!value || value === 'All') ? label : value
  const filteredOptions = searchable && search
    ? options.filter(o => o.toLowerCase().includes(search.toLowerCase()))
    : options

  return (
    <div className="relative">
      <button onClick={() => setOpen(o => !o)}
        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm border transition-all whitespace-nowrap
          ${isActive
            ? 'bg-blue-600 text-white border-transparent'
            : 'bg-white text-gray-600 border-gray-300 hover:border-gray-400'}`}>
        {display}
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" className={`transition-transform ${open ? 'rotate-180' : ''}`}>
          <path d="M2 3.5L5 6.5L8 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
        </svg>
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => { setOpen(false); setSearch('') }} />
          <div className="absolute top-full mt-1.5 left-0 bg-white border border-gray-200 rounded-xl shadow-2xl z-40 overflow-hidden" style={{ minWidth: '200px', maxHeight: '280px' }}>
            {/* Header */}
            <div className="px-3 py-2 border-b border-gray-100 bg-gray-50/80 flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{label}</span>
              {(multi ? selected.length > 0 : value && value !== 'All') && (
                <button onClick={() => { onChange(multi ? [] : 'All') }}
                  className="text-xs text-red-500 hover:text-red-700 font-medium">Clear</button>
              )}
            </div>
            <div className="overflow-y-auto" style={{ maxHeight: '220px' }}>
              {searchable && (
                <div className="px-3 py-2 border-b border-gray-100">
                  <input
                    autoFocus
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    onClick={e => e.stopPropagation()}
                    placeholder="Search..."
                    className="w-full text-xs px-2 py-1.5 border border-gray-200 rounded-lg outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-200"
                  />
                </div>
              )}
              {!multi && (
                <label className={`flex items-center gap-2.5 px-3 py-2.5 cursor-pointer hover:bg-gray-50 border-b border-gray-50
                  ${!value || value === 'All' ? 'bg-blue-50/50' : ''}`}>
                  <span className={`w-4 h-4 rounded-full border-2 flex-shrink-0 flex items-center justify-center transition-colors
                    ${!value || value === 'All' ? 'border-blue-600 bg-blue-600' : 'border-gray-300'}`}>
                    {(!value || value === 'All') && <span className="w-1.5 h-1.5 rounded-full bg-white block" />}
                  </span>
                  <span className={`text-xs ${!value || value === 'All' ? 'font-semibold text-blue-700' : 'text-gray-600'}`}>All {label}</span>
                </label>
              )}
              {filteredOptions.map(opt => {
                const isChecked = multi ? selected.includes(opt) : value === opt
                return (
                  <label key={opt} onClick={() => {
                    if (multi) onChange(selected.includes(opt) ? selected.filter(x => x !== opt) : [...selected, opt])
                    else { onChange(opt); setOpen(false) }
                  }}
                    className={`flex items-center gap-2.5 px-3 py-2.5 cursor-pointer hover:bg-gray-50 transition-colors
                      ${isChecked ? 'bg-blue-50/40' : ''}`}>
                    {multi ? (
                      <span className={`w-4 h-4 rounded border-2 flex-shrink-0 flex items-center justify-center transition-colors
                        ${isChecked ? 'border-blue-600 bg-blue-600' : 'border-gray-300'}`}>
                        {isChecked && (
                          <svg width="10" height="8" viewBox="0 0 10 8" fill="none">
                            <path d="M1 4L3.5 6.5L9 1" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                          </svg>
                        )}
                      </span>
                    ) : (
                      <span className={`w-4 h-4 rounded-full border-2 flex-shrink-0 flex items-center justify-center transition-colors
                        ${isChecked ? 'border-blue-600 bg-blue-600' : 'border-gray-300'}`}>
                        {isChecked && <span className="w-1.5 h-1.5 rounded-full bg-white block" />}
                      </span>
                    )}
                    <span className={`text-xs ${isChecked ? 'font-semibold text-blue-400' : 'text-gray-600'}`}>{opt}</span>
                  </label>
                )
              })}
            </div>
          </div>
        </>
      )}
    </div>
  )
}



// ── Constants ─────────────────────────────────────────────────────────────
const CMP_COLORS = [
  { bg: '#2563eb', light: '#eff6ff', border: '#bfdbfe', text: '#1d4ed8' },
  { bg: '#7c3aed', light: '#f5f3ff', border: '#ddd6fe', text: '#6d28d9' },
  { bg: '#059669', light: '#ecfdf5', border: '#a7f3d0', text: '#047857' },
  { bg: '#d97706', light: '#fffbeb', border: '#fde68a', text: '#b45309' },
]
const FY_MONTHS_CMP = ['Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec','Jan','Feb','Mar']
const QUARTER_MONTHS_MAP = {
  'Q1 (Apr–Jun)': ['Apr','May','Jun'],
  'Q2 (Jul–Sep)': ['Jul','Aug','Sep'],
  'Q3 (Oct–Dec)': ['Oct','Nov','Dec'],
  'Q4 (Jan–Mar)': ['Jan','Feb','Mar'],
}
const QUARTER_OPTS = Object.keys(QUARTER_MONTHS_MAP)
const PRODUCTS = ['Product A','Product B','Product C','Product D']
const PROD_COLORS = { 'Product A':'#2563eb','Product B':'#7c3aed','Product C':'#0891b2','Product D':'#d97706' }

// ── Helpers ───────────────────────────────────────────────────────────────
function GrowthBadge({ curr, base }) {
  if (!base || base === 0) return <span className="text-gray-300 text-xs">—</span>
  const g = ((curr - base) / base) * 100
  return <span className={`text-xs font-bold ${g >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
    {g >= 0 ? '↑' : '↓'}{Math.abs(g).toFixed(1)}%
  </span>
}

function MultiSelect({ label, options, selected, onChange, max = 99 }) {
  const [open, setOpen] = useState(false)
  const toggle = v => onChange(selected.includes(v) ? selected.filter(x=>x!==v) : selected.length < max ? [...selected, v] : selected)
  return (
    <div className="relative">
      <button onClick={() => setOpen(o=>!o)}
        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all whitespace-nowrap
          ${selected.length > 0 ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300'}`}>
        {selected.length === 0 ? label : `${label} (${selected.length})`}
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" className={`transition-transform ${open ? 'rotate-180' : ''}`}>
          <path d="M2 3.5L5 6.5L8 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
        </svg>
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute top-full mt-1 left-0 bg-white border border-gray-200 rounded-xl shadow-2xl z-40 overflow-hidden" style={{ minWidth: 200, maxHeight: 260 }}>
            <div className="px-3 py-2 border-b border-gray-100 bg-gray-50 flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{label}{max < 99 ? ` (max ${max})` : ''}</span>
              {selected.length > 0 && <button onClick={() => onChange([])} className="text-xs text-red-500 font-medium">Clear</button>}
            </div>
            <div className="overflow-y-auto" style={{ maxHeight: 200 }}>
              {options.map(opt => {
                const checked = selected.includes(opt)
                return (
                  <label key={opt} onClick={() => toggle(opt)}
                    className={`flex items-center gap-2.5 px-3 py-2 cursor-pointer hover:bg-gray-50 ${checked ? 'bg-blue-50/40' : ''}`}>
                    <span className={`w-4 h-4 rounded border-2 flex-shrink-0 flex items-center justify-center transition-colors ${checked ? 'border-blue-600 bg-blue-600' : 'border-gray-300'}`}>
                      {checked && <svg width="10" height="8" viewBox="0 0 10 8" fill="none"><path d="M1 4L3.5 6.5L9 1" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>}
                    </span>
                    <span className={`text-xs ${checked ? 'font-semibold text-blue-700' : 'text-gray-600'}`}>{opt}</span>
                  </label>
                )
              })}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

function SingleSelect({ label, options, value, onChange }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="relative">
      <button onClick={() => setOpen(o=>!o)}
        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all whitespace-nowrap
          ${value !== 'All' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300'}`}>
        {value !== 'All' ? `${label}: ${value}` : label}
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" className={`transition-transform ${open ? 'rotate-180' : ''}`}>
          <path d="M2 3.5L5 6.5L8 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
        </svg>
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute top-full mt-1 left-0 bg-white border border-gray-200 rounded-xl shadow-2xl z-40 overflow-hidden" style={{ minWidth: 180, maxHeight: 260 }}>
            <div className="px-3 py-2 border-b border-gray-100 bg-gray-50 flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{label}</span>
              {value !== 'All' && <button onClick={() => { onChange('All'); setOpen(false) }} className="text-xs text-red-500 font-medium">Clear</button>}
            </div>
            <div className="overflow-y-auto" style={{ maxHeight: 200 }}>
              {['All', ...options].map(opt => (
                <label key={opt} onClick={() => { onChange(opt); setOpen(false) }}
                  className={`flex items-center gap-2.5 px-3 py-2 cursor-pointer hover:bg-gray-50 ${value === opt ? 'bg-blue-50/40' : ''}`}>
                  <span className={`w-4 h-4 rounded-full border-2 flex-shrink-0 flex items-center justify-center ${value === opt ? 'border-blue-600 bg-blue-600' : 'border-gray-300'}`}>
                    {value === opt && <span className="w-1.5 h-1.5 rounded-full bg-white block"/>}
                  </span>
                  <span className={`text-xs ${value === opt ? 'font-semibold text-blue-700' : 'text-gray-600'}`}>{opt === 'All' ? `All ${label}` : opt}</span>
                </label>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

// ── Build metrics from rows ───────────────────────────────────────────────
function buildMetrics(rows, catsSet = new Set()) {
  const revenue      = rows.reduce((s,r) => s+r.revenue, 0)
  const count        = rows.reduce((s,r) => s+r.count,   0)
  // PERMANENT RULE: admissions = classroom count always. Revenue = total always.
  const classroomCount = rows.filter(r => catsSet.has((r.category||'').trim())).reduce((s,r) => s+r.count, 0)
  const arpu         = classroomCount > 0 ? Math.round(revenue / classroomCount) : (count > 0 ? Math.round(revenue/count) : 0)
  const byProduct = {}, byCategory = {}, byMode = {}, byExamYear = {}
  rows.forEach(r => {
    const p = r.product || 'Other'
    if (!byProduct[p]) byProduct[p] = { revenue:0, count:0, classroomCount:0 }
    byProduct[p].revenue += r.revenue; byProduct[p].count += r.count
    if (catsSet.has((r.category||'').trim())) byProduct[p].classroomCount += r.count
    const cat = r.category || 'Other'
    if (!byCategory[cat]) byCategory[cat] = { revenue:0, count:0 }
    byCategory[cat].revenue += r.revenue; byCategory[cat].count += r.count
    const m = r.mode || 'Unknown'
    if (!byMode[m]) byMode[m] = { revenue:0, count:0 }
    byMode[m].revenue += r.revenue; byMode[m].count += r.count
    const ey = r.examYear || 'Unknown'
    if (!byExamYear[ey]) byExamYear[ey] = { revenue:0, count:0 }
    byExamYear[ey].revenue += r.revenue; byExamYear[ey].count += r.count
  })
  return { revenue, count, classroomCount, arpu, byProduct, byCategory, byMode, byExamYear }
}

// ── Drill table (bar rows) ────────────────────────────────────────────────
function DrillTable({ rows, baseRows, color }) {
  const sorted = [...rows].sort((a,b) => b.value - a.value).slice(0, 12)
  const total  = sorted.reduce((s,r) => s+r.value, 0)
  if (sorted.length === 0) return <p className="text-xs text-gray-400 py-2">No data</p>
  return (
    <div className="space-y-2 mt-1">
      {sorted.map(row => {
        const share   = total > 0 ? (row.value / total * 100).toFixed(0) : 0
        const baseRow = baseRows?.find(r => r.key === row.key)
        return (
          <div key={row.key}>
            <div className="flex items-center justify-between text-[11px] mb-0.5">
              <span className="text-gray-600 truncate max-w-[110px]" title={row.key}>{row.key}</span>
              <div className="flex items-center gap-1.5 flex-shrink-0">
                <span className="font-semibold text-gray-800" title={absoluteTitle(row.value)}>{formatRevenue(row.value, true)}</span>
                {baseRow && <GrowthBadge curr={row.value} base={baseRow.value} />}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="flex-1 h-1 bg-gray-100 rounded-full overflow-hidden">
                <div className="h-full rounded-full" style={{ width:`${Math.min(share,100)}%`, background: color.bg, opacity:0.7 }} />
              </div>
              <span className="text-[10px] text-gray-400 w-5">{share}%</span>
            </div>
          </div>
        )
      })}
    </div>
  )
}

// ── Single compare card ───────────────────────────────────────────────────
function CompareCard({ label, sublabel, metrics, baseMetrics, color, isBase }) {
  const [tab, setTab] = useState('overview')
  const TABS = ['overview','products','category','mode','examyear']

  // Use actual products from data (not hardcoded list)
  const prodKeys  = Object.keys(metrics.byProduct || {})
  const prodRows  = prodKeys.map(p => ({ key:p, value: metrics.byProduct[p]?.revenue||0 }))
  const bProdRows = prodKeys.map(p => ({ key:p, value: baseMetrics?.byProduct[p]?.revenue||0 }))
  const catRows   = Object.entries(metrics.byCategory).map(([k,v]) => ({ key:k, value:v.revenue }))
  const bCatRows  = Object.entries(baseMetrics?.byCategory||{}).map(([k,v]) => ({ key:k, value:v.revenue }))
  const modeRows  = Object.entries(metrics.byMode).map(([k,v]) => ({ key:k, value:v.revenue }))
  const bModeRows = Object.entries(baseMetrics?.byMode||{}).map(([k,v]) => ({ key:k, value:v.revenue }))
  const eyRows    = Object.entries(metrics.byExamYear).filter(([k]) => parseFloat(k)>2000).map(([k,v]) => ({ key:k, value:v.revenue }))
  const bEyRows   = Object.entries(baseMetrics?.byExamYear||{}).filter(([k]) => parseFloat(k)>2000).map(([k,v]) => ({ key:k, value:v.revenue }))

  return (
    <div className="flex-1 min-w-[210px] rounded-2xl border-2 overflow-hidden flex flex-col" style={{ borderColor:color.border, background:color.light }}>
      <div className="px-4 py-3 flex-shrink-0" style={{ background:color.bg }}>
        {sublabel && <p className="text-[10px] text-white/60 truncate">{sublabel}</p>}
        <p className="text-sm font-bold text-white leading-tight">{label}</p>
        {isBase && <span className="text-[10px] bg-white/20 text-white px-2 py-0.5 rounded-full mt-1 inline-block">Base</span>}
      </div>
      <div className="flex border-b border-gray-100 bg-white/60 overflow-x-auto flex-shrink-0">
        {TABS.map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-2.5 py-1.5 text-[10px] font-semibold whitespace-nowrap capitalize transition-colors border-b-2 ${tab===t ? 'border-current' : 'border-transparent text-gray-400 hover:text-gray-600'}`}
            style={tab===t ? { color:color.text } : {}}>
            {t === 'examyear' ? 'Exam Yr' : t.charAt(0).toUpperCase()+t.slice(1)}
          </button>
        ))}
      </div>
      <div className="px-4 py-3 flex-1 bg-white overflow-y-auto" style={{ maxHeight: 260 }}>
        {tab === 'overview' && (
          <div className="divide-y divide-gray-100">
            {[['Revenue', formatRevenue(metrics.revenue,true), metrics.revenue, baseMetrics?.revenue],
              ['Admissions', formatNumber(metrics.classroomCount), metrics.classroomCount, baseMetrics?.classroomCount],
              ['ARPU', formatRevenue(metrics.arpu,true), metrics.arpu, baseMetrics?.arpu],
            ].map(([lbl,fmt,val,base]) => (
              <div key={lbl} className="flex items-center justify-between py-2.5">
                <span className="text-xs text-gray-500">{lbl}</span>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold" style={{ color:color.text }} title={lbl !== 'Admissions' ? absoluteTitle(val) : undefined}>{fmt}</span>
                  {!isBase && <GrowthBadge curr={val} base={base} />}
                  {isBase && <span className="text-[10px] bg-gray-100 text-gray-400 px-1.5 py-0.5 rounded-full">base</span>}
                </div>
              </div>
            ))}
          </div>
        )}
        {tab === 'products'  && <DrillTable rows={prodRows} baseRows={isBase?null:bProdRows} color={color} />}
        {tab === 'category'  && <DrillTable rows={catRows.filter(r=>r.value>0)} baseRows={isBase?null:bCatRows} color={color} />}
        {tab === 'mode'      && <DrillTable rows={modeRows.filter(r=>r.value>0)} baseRows={isBase?null:bModeRows} color={color} />}
        {tab === 'examyear'  && <DrillTable rows={eyRows.filter(r=>r.value>0)} baseRows={isBase?null:bEyRows} color={color} />}
      </div>
    </div>
  )
}

// ── Month-by-month table with expandable product rows ─────────────────────
function MonthTable({ columns, mode, grain, cvPeriods, pvCentres, rawData, filters, cmpFilters }) {
  const [expandedMonth, setExpandedMonth] = useState(null)

  const expandMonths = p => QUARTER_MONTHS_MAP[p] ? QUARTER_MONTHS_MAP[p] : [p]

  // Which months to show: if quarter grain, only months in selected quarters
  const visibleMonths = useMemo(() => {
    if (mode === 'centre' && grain === 'quarter' && cvPeriods.length > 0) {
      return cvPeriods.flatMap(p => QUARTER_MONTHS_MAP[p] || [])
    }
    if (mode === 'period') {
      // Show only months that appear in at least one period column
      const allMonths = new Set()
      columns.forEach(col => {
        expandMonths(col.key).forEach(m => allMonths.add(m))
      })
      return FY_MONTHS_CMP.filter(m => allMonths.has(m))
    }
    return FY_MONTHS_CMP
  }, [mode, grain, cvPeriods, columns])

  const getMonthRevenue = (col, month) => {
    if (!rawData) return 0
    const centres = mode === 'centre' ? [col.key] : pvCentres
    if (mode === 'period' && !expandMonths(col.key).includes(month)) return null
    return rawData.filter(r =>
      r.financialYear === filters.fy &&
      (centres.length === 0 || centres.includes(r.centre)) &&
      r.monthLabel === month &&
      (cmpFilters.product === 'All' || r.product === cmpFilters.product) &&
      (cmpFilters.mode    === 'All' || r.mode    === cmpFilters.mode) &&
      (cmpFilters.category=== 'All' || r.category=== cmpFilters.category)
    ).reduce((s,r) => s+r.revenue, 0)
  }

  const getProductBreakdown = (col, month) => {
    if (!rawData) return {}
    const centres = mode === 'centre' ? [col.key] : pvCentres
    const rows = rawData.filter(r =>
      r.financialYear === filters.fy &&
      (centres.length === 0 || centres.includes(r.centre)) &&
      r.monthLabel === month &&
      (cmpFilters.product === 'All' || r.product === cmpFilters.product) &&
      (cmpFilters.mode    === 'All' || r.mode    === cmpFilters.mode) &&
      (cmpFilters.category=== 'All' || r.category=== cmpFilters.category)
    )
    const byProd = {}
    // Use dynamic products from actual data (not hardcoded list)
    rows.forEach(r => {
      const p = r.product || 'Other'
      byProd[p] = (byProd[p] || 0) + r.revenue
    })
    return byProd
  }

  return (
    <div className="card overflow-hidden">
      <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between">
        <div>
          <h3 className="font-semibold text-gray-800 text-sm">Month-by-month Revenue</h3>
          <p className="text-xs text-gray-400 mt-0.5">Click any month to see product breakdown</p>
        </div>
        {columns.length >= 2 && <p className="text-xs text-gray-400">% vs <strong>{columns[0].label}</strong></p>}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-100">
              <th className="text-left px-5 py-3 text-gray-400 font-semibold uppercase tracking-wide w-24">Month</th>
              {columns.map((col, idx) => (
                <th key={col.key} className="text-right px-4 py-3 font-bold uppercase tracking-wide" style={{ color:CMP_COLORS[idx].bg }}>
                  {col.label.length > 13 ? col.label.slice(0,13)+'…' : col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {visibleMonths.map(month => {
              const vals = columns.map(col => getMonthRevenue(col, month))
              if (vals.every(v => v === 0 || v === null)) return null
              const realVals = vals.filter(v => v !== null && v > 0)
              const maxVal = realVals.length > 0 ? Math.max(...realVals) : 0
              const isExpanded = expandedMonth === month

              return (
                <React.Fragment key={month}>
                  <tr
                    className={`cursor-pointer transition-colors ${isExpanded ? 'bg-blue-50/30' : 'hover:bg-gray-50/60'}`}
                    onClick={() => setExpandedMonth(m => m === month ? null : month)}
                  >
                    <td className="px-5 py-2.5 text-gray-600 font-medium">
                      <span className="flex items-center gap-1">
                        <span className={`transition-transform text-gray-300 ${isExpanded ? 'rotate-90' : ''}`}>›</span>
                        {month}
                      </span>
                    </td>
                    {vals.map((val, idx) => val === null ? <td key={idx} className="px-4 py-2.5" /> : (
                      <td key={idx} className="px-4 py-2.5 text-right">
                        <span className={`font-semibold ${val === maxVal && val > 0 ? 'text-emerald-600' : 'text-gray-700'}`} title={absoluteTitle(val)}>
                          {formatRevenue(val, true)}
                        </span>
                        {idx > 0 && vals[0] > 0 && val > 0 && (
                          <div className="mt-0.5"><GrowthBadge curr={val} base={vals[0]} /></div>
                        )}
                        {maxVal > 0 && val > 0 && (
                          <div className="w-10 h-0.5 bg-gray-100 rounded-full overflow-hidden mt-1 ml-auto">
                            <div className="h-full rounded-full" style={{ width:`${(val/maxVal)*100}%`, background:CMP_COLORS[idx].bg }} />
                          </div>
                        )}
                      </td>
                    ))}
                  </tr>

                  {/* Expanded product breakdown */}
                  {isExpanded && (
                    <tr>
                      <td colSpan={columns.length + 1} className="px-5 pb-2 pt-0 bg-blue-50/20">
                        <div className="border border-blue-100 rounded-xl overflow-hidden">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="bg-blue-50/60">
                                <th className="text-left px-4 py-1.5 text-blue-600 font-semibold w-40">Product</th>
                                {columns.map((col, idx) => (
                                  <th key={col.key} className="text-right px-4 py-1.5 font-semibold" style={{ color:CMP_COLORS[idx].bg }}>
                                    {col.label.length > 10 ? col.label.slice(0,10)+'…' : col.label}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-blue-50">
                              {(() => {
                                // Get all products that appear in ANY column for this month
                                const allProds = [...new Set(
                                  columns.flatMap(col => Object.keys(getProductBreakdown(col, month)))
                                )].sort()
                                return allProds.map(prod => {
                                  const pVals = columns.map(col => getProductBreakdown(col, month)[prod] || 0)
                                  if (pVals.every(v => v === 0)) return null
                                  return (
                                    <tr key={prod} className="hover:bg-blue-50/30">
                                      <td className="px-4 py-1.5 font-medium text-gray-700">
                                        <span className="flex items-center gap-1.5">
                                          <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: PROD_COLORS[prod] || '#94a3b8' }} />
                                          {prod}
                                        </span>
                                      </td>
                                      {pVals.map((val, idx) => (
                                        <td key={idx} className="px-4 py-1.5 text-right text-gray-600 font-medium">
                                          {val > 0 ? <span title={absoluteTitle(val)}>{formatRevenue(val, true)}</span> : <span className="text-gray-300">—</span>}
                                          {idx > 0 && pVals[0] > 0 && val > 0 && (
                                            <span className="ml-1"><GrowthBadge curr={val} base={pVals[0]} /></span>
                                          )}
                                        </td>
                                      ))}
                                    </tr>
                                  )
                                })
                              })()}
                            </tbody>
                          </table>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              )
            })}
          </tbody>
          <tfoot className="border-t-2 border-gray-200">
            <tr className="bg-gray-50">
              <td className="px-5 py-3 text-xs font-bold text-gray-500 uppercase tracking-wide">Total</td>
              {columns.map((col, idx) => (
                <td key={col.key} className="px-4 py-3 text-right text-sm font-bold" style={{ color:CMP_COLORS[idx].bg }}>
                  <span title={absoluteTitle(col.metrics.revenue)}>{formatRevenue(col.metrics.revenue, true)}</span>
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  )
}

// ── Main CompareView ──────────────────────────────────────────────────────
function CompareView({ rawData, filters, filterOptions }) {
  const config = useConfig()   // ← MUST be here — CompareView can't access DashboardPage's config
  const [mode, setMode]           = useState('centre')
  const [grain, setGrain]         = useState('month')
  const [filterOpen, setFilterOpen] = useState(true)

  // Centre vs Centre
  const [cvCentres, setCvCentres] = useState([])
  const [cvPeriods, setCvPeriods] = useState([])

  // Period vs Period
  const [pvCentres, setPvCentres] = useState([])
  const [pvPeriods, setPvPeriods] = useState([])

  // Compare-level data filters (applied inside compare, not dashboard)
  const [cmpFilters, setCmpFilters] = useState({ product:'All', mode:'All', category:'All' })
  const setCF = (k,v) => setCmpFilters(f => ({ ...f, [k]:v }))

  const periodOpts = grain === 'month' ? FY_MONTHS_CMP : QUARTER_OPTS
  const expandMonths = p => QUARTER_MONTHS_MAP[p] ? QUARTER_MONTHS_MAP[p] : [p]

  const columns = useMemo(() => {
    if (!rawData) return []
    const base = (centres, periods) => {
      const months = periods.flatMap(expandMonths)
      const rows = rawData.filter(r =>
        r.financialYear === filters.fy &&
        (centres.length === 0 || centres.includes(r.centre)) &&
        months.includes(r.monthLabel) &&
        (cmpFilters.product  === 'All' || r.product  === cmpFilters.product) &&
        (cmpFilters.mode     === 'All' || r.mode     === cmpFilters.mode) &&
        (cmpFilters.category === 'All' || r.category === cmpFilters.category)
      )
      return buildMetrics(rows, classroomCatsSet)
    }
    if (mode === 'centre') {
      const periods = cvPeriods.length > 0 ? cvPeriods : (grain === 'month' ? FY_MONTHS_CMP : QUARTER_OPTS)
      return cvCentres.map((c, i) => ({
        key:c, label:c, sublabel: cvPeriods.length > 0 ? cvPeriods.join(', ') : 'Full year',
        metrics: base([c], periods), color: CMP_COLORS[i],
      }))
    } else {
      return pvPeriods.map((p, i) => ({
        key:p, label:p,
        sublabel: pvCentres.length > 0 ? pvCentres.join(', ') : 'All centres',
        metrics: base(pvCentres, [p]), color: CMP_COLORS[i],
      }))
    }
  }, [rawData, filters.fy, mode, grain, cvCentres, cvPeriods, pvCentres, pvPeriods, cmpFilters])

  const baseMetrics = columns[0]?.metrics
  const anyActive   = mode === 'centre' ? cvCentres.length + cvPeriods.length : pvCentres.length + pvPeriods.length
  const cmpActive   = [cmpFilters.product !== 'All', cmpFilters.mode !== 'All', cmpFilters.category !== 'All'].filter(Boolean).length

  return (
    <div className="p-5">
      {/* Top controls row */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        {/* Mode */}
        <div className="flex bg-gray-100 rounded-xl p-1 gap-1">
          {[['centre','🏢 Centre vs Centre'],['period','📅 Period vs Period']].map(([m,lbl]) => (
            <button key={m} onClick={() => setMode(m)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${mode===m ? 'bg-blue-600 text-white shadow' : 'text-gray-500 hover:text-gray-700'}`}>
              {lbl}
            </button>
          ))}
        </div>
        {/* Grain */}
        <div className="flex bg-gray-100 rounded-xl p-1 gap-1">
          {[['month','Month'],['quarter','Quarter']].map(([g,lbl]) => (
            <button key={g} onClick={() => { setGrain(g); setCvPeriods([]); setPvPeriods([]) }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all ${grain===g ? 'bg-white text-gray-800 shadow' : 'text-gray-500'}`}>
              {lbl}
            </button>
          ))}
        </div>

        <div className="w-px h-5 bg-gray-200" />

        {/* Selections toggle */}
        <button onClick={() => setFilterOpen(o=>!o)}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${filterOpen ? 'bg-gray-100 text-gray-700 border-gray-300' : 'bg-white text-gray-500 border-gray-200'}`}>
          ⊟ Selections
          {anyActive > 0 && <span className="bg-blue-600 text-white text-[10px] px-1.5 py-0.5 rounded-full">{anyActive}</span>}
        </button>

        {/* Data filters inside compare */}
        <SingleSelect label="Product"  options={filterOptions.products||[]}        value={cmpFilters.product}  onChange={v => setCF('product',v)} />
        <SingleSelect label="Mode"     options={config?.modes || ['Hybrid','Online']} value={cmpFilters.mode}     onChange={v => setCF('mode',v)} />
        <SingleSelect label="Category" options={filterOptions.categories||[]}      value={cmpFilters.category} onChange={v => setCF('category',v)} />
        {cmpActive > 0 && (
          <button onClick={() => setCmpFilters({ product:'All', mode:'All', category:'All' })}
            className="text-xs text-red-500 hover:text-red-700 px-2 py-1 rounded-lg border border-red-100 font-medium">
            Clear filters
          </button>
        )}
      </div>

      {/* Selection panel */}
      {filterOpen && (
        <div className="card p-4 mb-4">
          {mode === 'centre' ? (
            <div className="flex flex-wrap items-start gap-4">
              <div>
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide mb-1.5">Centres (max 4)</p>
                <MultiSelect label="POS"     options={filterOptions.pos||filterOptions.centres||[]} selected={cvCentres} onChange={setCvCentres} max={4} />
              </div>
              <div>
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide mb-1.5">{grain==='month'?'Months':'Quarters'} to include</p>
                <MultiSelect label={grain==='month'?'Months':'Quarters'} options={periodOpts} selected={cvPeriods} onChange={setCvPeriods} />
              </div>
              {cvCentres.length > 0 && (
                <div className="w-full flex flex-wrap gap-1.5 mt-1">
                  {cvCentres.map((c,i) => (
                    <span key={c} className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full text-white"
                      style={{ background:CMP_COLORS[i]?.bg }}>
                      {i+1} {c}
                      <button onClick={() => setCvCentres(p=>p.filter(x=>x!==c))} className="opacity-70 hover:opacity-100 ml-0.5">×</button>
                    </span>
                  ))}
                  {cvPeriods.length > 0 && cvPeriods.map(p => (
                    <span key={p} className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full bg-gray-100 text-gray-600">
                      {p}
                      <button onClick={() => setCvPeriods(prev=>prev.filter(x=>x!==p))} className="opacity-70 hover:opacity-100 ml-0.5">×</button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-start gap-4">
              <div>
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide mb-1.5">Centres to aggregate</p>
                <MultiSelect label="POS"     options={filterOptions.pos||filterOptions.centres||[]} selected={pvCentres} onChange={setPvCentres} />
              </div>
              <div>
                <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide mb-1.5">{grain==='month'?'Periods':'Quarters'} (max 4)</p>
                <MultiSelect label={grain==='month'?'Months':'Quarters'} options={periodOpts} selected={pvPeriods} onChange={setPvPeriods} max={4} />
              </div>
              {pvPeriods.length > 0 && (
                <div className="w-full flex flex-wrap gap-1.5 mt-1">
                  {pvPeriods.map((p,i) => (
                    <span key={p} className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full text-white"
                      style={{ background:CMP_COLORS[i]?.bg }}>
                      {i+1} {p}
                      <button onClick={() => setPvPeriods(prev=>prev.filter(x=>x!==p))} className="opacity-70 hover:opacity-100 ml-0.5">×</button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Empty state */}
      {columns.length === 0 ? (
        <div className="card p-16 text-center">
          <p className="text-4xl mb-3">{mode==='centre'?'🏢':'📅'}</p>
          <p className="text-gray-500 font-semibold">{mode==='centre' ? 'Select centres above to compare' : 'Select periods to compare'}</p>
          <p className="text-gray-400 text-sm mt-1">Revenue · Admissions · ARPU — drill into Products, Category, Mode, Exam Year</p>
        </div>
      ) : (
        <>
          {/* Cards */}
          <div className="flex gap-4 overflow-x-auto pb-2 mb-4">
            {columns.map((col, i) => (
              <CompareCard key={col.key} label={col.label} sublabel={col.sublabel}
                metrics={col.metrics} baseMetrics={i===0 ? null : baseMetrics}
                color={col.color} isBase={i===0} />
            ))}
          </div>

          {/* Month table with product drill-down */}
          <MonthTable
            columns={columns} mode={mode} grain={grain}
            cvPeriods={cvPeriods} pvCentres={pvCentres}
            rawData={rawData} filters={filters} cmpFilters={cmpFilters}
          />
        </>
      )}
    </div>
  )
}

// ── Main Dashboard ───────────────────────────────────────────────────────
export default function DashboardPage() {
  const [compareMode, setCompareMode] = useState(false)
  const [filters, setFilters] = useState({
    fy: 'FY 26 - 27', classroomType: 'All', mode: 'All',
    months: [], products: [], cocoFofos: [],
    centres: [], onlineTeams: []
  })

  const { loading, error, kpis, prevKpis, monthlyTrend, productMix,
    centreLeaderboard, modeSplit, filterOptions, rawData, filteredData,
    totalRevenueForTracker, prevTotalRevenueForTracker,
    prevPrevMonthlyTrend, isMTD, maxDay, latestMonthLabel } = useSalesData(filters)
  const config = useConfig()
  const { classroomCats } = useConfig()
  const classroomCatsSet = useMemo(() => new Set(classroomCats || []), [classroomCats])
  const { allowedCentres, allowedTeams, canSeeAll } = useAuth()

  // Sync to config.currentFY once ConfigContext finishes loading from Supabase
  useEffect(() => {
    if (config?.currentFY) setFilters(f => ({ ...f, fy: config.currentFY }))
  }, [config?.currentFY])

  // Dynamic prevFY — works for any FY, not just hardcoded years
  const prevFY = useMemo(() => {
    const m = filters.fy?.match(/FY (\d+) - (\d+)/)
    if (!m) return null
    return `FY ${parseInt(m[1]) - 1} - ${parseInt(m[2]) - 1}`
  }, [filters.fy])

  const sf = (k, v) => setFilters(f => ({ ...f, [k]: v }))

  const revenueGrowth = useMemo(() => formatGrowth(kpis.totalRevenue, prevKpis.totalRevenue), [kpis, prevKpis])
  const countGrowth   = useMemo(() => formatGrowth(kpis.totalCount,   prevKpis.totalCount),   [kpis, prevKpis])
  const arpuGrowth    = useMemo(() => formatGrowth(kpis.arpu,         prevKpis.arpu),          [kpis, prevKpis])

  const revenueGrowthYTD = useMemo(
    () => formatGrowth(kpis.totalRevenue, prevKpis.totalRevenue),
    [kpis.totalRevenue, prevKpis.totalRevenue]
  )
  const countGrowthYTD = useMemo(
    () => formatGrowth(kpis.totalCount, prevKpis.totalCount),
    [kpis.totalCount, prevKpis.totalCount]
  )
  const arpuGrowthYTD = useMemo(
    () => formatGrowth(kpis.arpu, prevKpis.arpu),
    [kpis.arpu, prevKpis.arpu]
  )
  const ytdLabel = useMemo(() => {
    if (!maxDay) return ''
    const modeLabel = isMTD ? 'MTD' : 'YTD'
    const monthName = isMTD && filters.months?.length === 1
      ? filters.months[0]
      : (latestMonthLabel ?? '')
    return `vs LY (${modeLabel} ${maxDay} ${monthName})`
  }, [isMTD, maxDay, latestMonthLabel, filters.months])

  const hasTypeFilter = filters.cocoFofos?.length > 0
  const typeIsOfflineOnly = hasTypeFilter && !filters.cocoFofos.includes('Online')

  const revenueSplit = useMemo(() => {
    if (!filteredData?.length) return []

    const hasPOSFilter = filters.centres?.length > 0
    const isRestrictedCentre = allowedCentres?.length > 0 && !canSeeAll
    const isRestrictedTeam = allowedTeams?.length > 0 && !canSeeAll

    // Show mode split (Offline Product vs Online Product) when:
    // - Type filter is COCO/FOFO only (no Online team selected)
    // - OR POS filter active, OR centre-restricted user
    const showModeSplit = typeIsOfflineOnly || hasPOSFilter || isRestrictedCentre || isRestrictedTeam

    if (showModeSplit) {
      const onlineProdRev  = filteredData
        .filter(r => r.mode === 'Online')
        .reduce((s, r) => s + (r.revenue || 0), 0)
      const offlineProdRev = filteredData
        .filter(r => r.mode !== 'Online')
        .reduce((s, r) => s + (r.revenue || 0), 0)
      const onlineProdCnt  = filteredData
        .filter(r => r.mode === 'Online')
        .reduce((s, r) => s + (r.count || 0), 0)
      const offlineProdCnt = filteredData
        .filter(r => r.mode !== 'Online')
        .reduce((s, r) => s + (r.count || 0), 0)
      const total = onlineProdRev + offlineProdRev
      return [
        { label: 'Offline Product', revenue: offlineProdRev,
          count: offlineProdCnt,
          share: total > 0 ? (offlineProdRev/total*100).toFixed(1) : '0' },
        { label: 'Online Product', revenue: onlineProdRev,
          count: onlineProdCnt,
          share: total > 0 ? (onlineProdRev/total*100).toFixed(1) : '0' },
      ]
    }

    // Default: Offline Centres vs Online Team
    const offRev = filteredData
      .filter(r => r.cocoFofo !== 'Online')
      .reduce((s, r) => s + (r.revenue || 0), 0)
    const onRev  = filteredData
      .filter(r => r.cocoFofo === 'Online')
      .reduce((s, r) => s + (r.revenue || 0), 0)
    const offCnt = filteredData
      .filter(r => r.cocoFofo !== 'Online')
      .reduce((s, r) => s + (r.count || 0), 0)
    const onCnt  = filteredData
      .filter(r => r.cocoFofo === 'Online')
      .reduce((s, r) => s + (r.count || 0), 0)
    const total = offRev + onRev
    return [
      { label: 'Offline Centres', revenue: offRev, count: offCnt,
        share: total > 0 ? (offRev/total*100).toFixed(1) : '0' },
      { label: 'Online Team', revenue: onRev, count: onCnt,
        share: total > 0 ? (onRev/total*100).toFixed(1) : '0' },
    ]
  }, [filteredData, filters.centres, filters.cocoFofos, allowedCentres, allowedTeams, canSeeAll, typeIsOfflineOnly])

  const offlineRevenue = useMemo(
    () => filteredData
      .filter(r => r.cocoFofo !== 'Online')
      .reduce((s, r) => s + (r.revenue || 0), 0),
    [filteredData]
  )

  const onlineRevenue = useMemo(
    () => filteredData
      .filter(r => r.cocoFofo === 'Online')
      .reduce((s, r) => s + (r.revenue || 0), 0),
    [filteredData]
  )

  const offlinePrevRevenue = useMemo(
    () => (prevKpis?._offlineRevenue) || 0,
    [prevKpis]
  )

  const onlinePrevRevenue = 0

  const activeFilters = [
    filters.months.length > 0, filters.products.length > 0, filters.cocoFofos.length > 0,
    filters.centres.length > 0, filters.onlineTeams.length > 0,
    filters.mode && filters.mode !== 'All'
  ].filter(Boolean).length

  const clearFilters = () => setFilters(f => ({
    ...f, months:[], products:[], cocoFofos:[], centres:[], onlineTeams:[], mode: 'All'
  }))

  // Portal into Layout header
  const headerSlot = document.getElementById('header-controls')

  if (error) return (
    <div className="p-8 flex items-center justify-center min-h-96">
      <div className="text-center">
        <p className="text-4xl mb-3">⚠️</p>
        <p className="font-semibold text-gray-700 mb-1">Failed to load data</p>
        <p className="text-gray-500 text-sm mb-4">{error}</p>
        <button onClick={() => window.location.reload()} className="btn-primary">Retry</button>
      </div>
    </div>
  )

  return (
    <>
      {/* ── Header controls portal ── */}
      {headerSlot && ReactDOM.createPortal(
        <div className="flex items-center gap-2">
          {/* Classroom type — exclusive pill group */}
          <div className="flex bg-gray-100 rounded-lg p-0.5">
            {['All','Classroom','Non Classroom'].map(t => (
              <button key={t} onClick={() => sf('classroomType', t)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-all ${
                  filters.classroomType === t ? 'bg-white text-gray-800 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                }`}>
                {t === 'All' ? 'All Courses' : t}
              </button>
            ))}
          </div>

          {/* Divider */}
          <div className="w-px h-5 bg-gray-200" />

          {/* FY selector */}
          <select className="text-xs border border-gray-200 rounded-lg px-2.5 py-1.5 bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium cursor-pointer"
            value={filters.fy}
            onChange={e => sf('fy', e.target.value)}
            onMouseDown={e => e.stopPropagation()}>
            {(filterOptions.financialYears?.length ? filterOptions.financialYears : ['FY 25 - 26']).map(fy =>
              <option key={fy} value={fy}>{fy}</option>
            )}
          </select>

          {/* Compare toggle */}
          <button onClick={() => setCompareMode(m => !m)}
            className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg font-medium border transition-all ${
              compareMode ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
            }`}>
            ⇄ {compareMode ? 'Exit Compare' : 'Compare'}
          </button>
        </div>,
        headerSlot
      )}

      {compareMode ? (
        <CompareView rawData={rawData} filters={filters} filterOptions={filterOptions} />
      ) : (
        <div className="p-5">

          {/* ── Filter bar ── */}
          <div className="bg-white border-b border-gray-200 px-4 py-2.5 flex items-center gap-2 mb-5">
            <FilterPill
              label="Month"
              options={filterOptions.months || []}
              multi
              selected={filters.months}
              onChange={v => sf('months', v)}
              searchable={false}
            />
            <FilterPill
              label="Product"
              options={filterOptions.products || []}
              multi
              selected={filters.products}
              onChange={v => sf('products', v)}
              searchable={false}
            />
            <FilterPill
              label="Type"
              options={config?.attributionTypes || ['COCO','FOFO','Online']}
              multi
              selected={filters.cocoFofos}
              onChange={v => sf('cocoFofos', v)}
              searchable={false}
            />
            <FilterPill
              label="Mode"
              options={config?.modes || ['Hybrid','Online','Offline']}
              value={filters.mode}
              onChange={v => sf('mode', v)}
              searchable={false}
            />
            <FilterPill label="POS" options={filterOptions.pos || filterOptions.centres || []} multi selected={filters.centres} onChange={v => sf('centres',v)} searchable />
            <FilterPill
              label="Online Team"
              options={
                (config?.onlineTeams || []).length > 0
                  ? config.onlineTeams
                  : ['Product A Online','Product B Online','Product C Online',
                     'Product D Online','Product E Online','Product F Online',
                     'Product A After College Online','Udaan Online']
              }
              multi
              selected={filters.onlineTeams}
              onChange={v => sf('onlineTeams', v)}
            />
            {activeFilters > 0 && (
              <button onClick={clearFilters}
                className="text-sm text-red-500 hover:text-red-600 ml-auto font-medium">
                Clear all
              </button>
            )}
          </div>

          {/* ── KPI cards ── */}
          {/* CLASSROOM LOGIC:
              All          → Revenue=total, Admissions=total,          ARPU=total/classroomCount
              Classroom    → Revenue=total, Admissions=classroomCount, ARPU=total/classroomCount
              Non Classroom→ Revenue=ncRev, Admissions=ncCount,        ARPU=ncRev/ncCount
              All of this is computed in useSheetData — kpis always has the correct values. */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
            <KPICard
              title={filters.classroomType === 'Non Classroom' ? 'Non-Classroom Revenue' : 'Total Revenue'}
              value={kpis.totalRevenue}
              format="cr" growth={revenueGrowthYTD} growthLabel={ytdLabel} loading={loading}
              subtitle={filters.classroomType === 'Non Classroom' ? 'excl. classroom' : null}
              prevValue={prevKpis.totalRevenue}
            />
            <KPICard
              title="Total Admissions"
              value={kpis.totalCount}
              format="number" growth={countGrowthYTD} growthLabel={ytdLabel} loading={loading}
              subtitle={
                filters.classroomType === 'Classroom'     ? 'classroom only'     :
                filters.classroomType === 'Non Classroom' ? 'non-classroom only' : null
              }
              prevValue={prevKpis.totalCount}
            />
            <KPICard title="ARPU" value={kpis.arpu} format="currency" growth={arpuGrowthYTD} growthLabel={ytdLabel} loading={loading} prevValue={prevKpis.arpu} />
            <KPICard title="Active Centres" value={kpis.activeCentres} format="number" subtitle="reporting" loading={loading} />
          </div>

          {/* ── Row 1 ── */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 mb-4">
            <div className="xl:col-span-2">
              <RevenueChart data={monthlyTrend} currentFY={filters.fy} prevFY={prevFY} showPrev={true} prevPrevFY={prevPrevMonthlyTrend} />
            </div>
            <GrowthTracker
              currentRevenue={totalRevenueForTracker}
              prevRevenue={prevTotalRevenueForTracker}
              offlineRevenue={offlineRevenue}
              offlinePrevRevenue={prevTotalRevenueForTracker}
              onlineRevenue={onlineRevenue}
              onlinePrevRevenue={0}
              selectedFY={filters.fy}
              filters={filters}
              allowedCentres={allowedCentres}
              allowedTeams={allowedTeams || []}
              showOffline={!allowedTeams?.length || canSeeAll}
              showOnline={!allowedCentres?.length || canSeeAll}
            />
          </div>

          {/* ── Row 2 ── */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
            <ProductMixChart data={productMix} />
            <ModeSplitChart
              data={revenueSplit}
              subtitle={
                typeIsOfflineOnly
                  ? `Mode split for ${filters.cocoFofos.join(' + ')}`
                  : (filters.centres?.length > 0 || (allowedCentres?.length > 0 && !canSeeAll))
                    ? 'Mode split for selected POS'
                    : 'Offline Centres vs Online Team'
              }
            />
          </div>

          {/* ── Leaderboard ── */}
          <CentreLeaderboard
            data={centreLeaderboard}
            showClassroom={filters.classroomType === 'Classroom'}
          />
        </div>
      )}
    </>
  )
}

function ActiveChip({ label, onRemove }) {
  return (
    <span className="inline-flex items-center gap-1.5 bg-blue-600 text-white text-xs font-semibold px-2.5 py-1 rounded-lg shadow-sm">
      {label}
      <button onClick={onRemove}
        className="w-3.5 h-3.5 rounded-full bg-blue-500 hover:bg-blue-400 flex items-center justify-center transition-colors flex-shrink-0">
        <svg width="6" height="6" viewBox="0 0 6 6" fill="none">
          <path d="M1 1L5 5M5 1L1 5" stroke="white" strokeWidth="1.2" strokeLinecap="round"/>
        </svg>
      </button>
    </span>
  )
}
