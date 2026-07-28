import React, { useState, useMemo, useEffect, useRef } from 'react'
import { ComposedChart, Bar, Line, LineChart, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, Legend } from 'recharts'
import { useSalesData as useSheetData } from '../hooks/useSalesData'
import { fetchAllTargets } from '../services/supabaseTargetService'
import { formatRevenue, FY_MONTHS } from '../utils/formatters'
import { useConfig } from '../context/ConfigContext'
import { useAuth } from '../hooks/useAuth'

// ── Local target helpers ────────────────────────────────────────────────
function getCentreMonthTotal(centreData, month) {
  const prods = centreData?.months?.[month]?.products || {}
  return Object.values(prods).reduce((s, v) => s + (parseFloat(v) || 0), 0)
}

// ── Constants ─────────────────────────────────────────────────────────────
const PRODUCTS = ['Product A', 'Product B', 'Product C', 'Product D']
const PROD_COLOR = { 'Product A':'#2563eb','Product B':'#7c3aed','Product C':'#0891b2','Product D':'#d97706' }
const PROD_BADGE = {
  'Product A':'bg-blue-50 text-blue-700 border-blue-100',
  'Product B':'bg-purple-50 text-purple-700 border-purple-100',
  'Product C':'bg-cyan-50 text-cyan-700 border-cyan-100',
  'Product D':'bg-amber-50 text-amber-700 border-amber-100',
}
const TYPE_BADGE = {
  COCO:'bg-indigo-50 text-indigo-600 border border-indigo-100',
  FOFO:'bg-orange-50 text-orange-600 border border-orange-100',
}


// City grouping of centres
// cityGroups — module-level default (updated at component level from ConfigContext)
const CITY_GROUPS = {
  'Meridian':     ['Meridian Central','Meridian Westgate','Meridian Parkside','Meridian Northfield','Meridian Southgate'],
  'Coastal':    ['Coastal Harbor','Coastal Westpoint','Coastal Midtown','Coastal Bayview','Coastal Eastside'],
  'Crestview': ['Crestview (North)','Crestview (West)','Crestview (East)'],
}

const FY_OPTIONS = ['FY 26 - 27','FY 25 - 26','FY 24 - 25']  // fallback — overridden by config
const MONTH_TO_JS = { Apr:3,May:4,Jun:5,Jul:6,Aug:7,Sep:8,Oct:9,Nov:10,Dec:11,Jan:0,Feb:1,Mar:2 }

// ── Helpers ───────────────────────────────────────────────────────────────
function fyStartYear(fy) { return 2000 + parseInt(fy.split(' - ')[0].replace('FY','').trim()) }
function getDaysInMonth(month, fy) {
  const sy = fyStartYear(fy), jsM = MONTH_TO_JS[month]
  return new Date(jsM >= 3 ? sy : sy+1, jsM+1, 0).getDate()
}
function getDaysElapsed(month, fy) {
  const sy = fyStartYear(fy), jsM = MONTH_TO_JS[month]
  const year = jsM >= 3 ? sy : sy+1
  const asOf = new Date(); asOf.setDate(asOf.getDate()-1)
  const start = new Date(year, jsM, 1), end = new Date(year, jsM+1, 0)
  if (asOf < start) return 0
  if (asOf >= end)  return end.getDate()
  return asOf.getDate()
}
function prevFYStr(fy) {
  const [s,e] = fy.replace('FY','').trim().split(' - ').map(Number)
  return `FY ${s-1} - ${e-1}`
}
function prevMonthInfo(month, fy) {
  const idx = FY_MONTHS.indexOf(month)
  return idx === 0 ? { month:'Mar', fy: prevFYStr(fy) } : { month: FY_MONTHS[idx-1], fy }
}
function getDataAsOf() {
  const d = new Date(); d.setDate(d.getDate()-1)
  return d.toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' })
}
function computePacing(actual, target, de, dim) {
  const expected = dim > 0 ? (target/dim)*de : 0
  const gap      = actual - expected
  const achPct   = target > 0 ? (actual/target)*100 : null
  const rem      = dim - de
  const runRate  = rem > 0 ? Math.max(0,(target-actual)/rem) : 0
  const gap80    = Math.max(0, target*0.8 - actual)
  return { expected, gap, achPct, rem, runRate, gap80 }
}
function getStatus(actual, expected, target) {
  if (!target) return 'no-target'
  if (expected === 0) return 'on-track'
  const r = actual / expected
  if (r >= 1.1) return 'ahead'
  if (r >= 1.0) return 'on-track'
  if (r >= 0.85) return 'at-risk'
  return 'critical'
}
const STATUS = {
  'ahead':    { label:'🟢 Ahead',    cls:'bg-emerald-100 text-emerald-700' },
  'on-track': { label:'✅ On Track', cls:'bg-blue-100 text-blue-700'       },
  'at-risk':  { label:'🟡 At Risk',  cls:'bg-amber-100 text-amber-700'     },
  'critical': { label:'🔴 Critical', cls:'bg-red-100 text-red-600'         },
  'no-target':{ label:'— No Target', cls:'bg-gray-100 text-gray-400'       },
}

const fmtR   = v => formatRevenue(v, true)
const fmtPct = v => v != null ? `${v.toFixed(1)}%` : '—'
const fmtN   = v => v ? v.toLocaleString('en-IN') : '—'

// ── Sort helpers ───────────────────────────────────────────────────────────
const STATUS_ORDER = { ahead: 0, 'on-track': 1, 'at-risk': 2, critical: 3, 'no-target': 4 }
function getCentreSortValue(key, centre, actuals, lyActuals, pmActuals, centreTargets, month, de, dim) {
  const act = actuals[centre]?.total || 0
  const tgt = getCentreMonthTotal(centreTargets[centre], month)
  const p   = computePacing(act, tgt, de, dim)
  const st  = getStatus(act, p.expected, tgt)
  switch (key) {
    case 'centre':   return centre.toLowerCase()
    case 'status':   return STATUS_ORDER[st] ?? 9
    case 'target':   return tgt
    case 'actual':   return act
    case 'adm':      return actuals[centre]?.classAdm || 0
    case 'ly':       return lyActuals[centre]?.total || 0
    case 'lyGrowth': {
      const lyVal = lyActuals[centre]?.total || 0
      if (lyVal < 10000) return -Infinity
      const pct = Math.abs(((act - lyVal) / lyVal) * 100)
      if (pct > 999.9) return -Infinity
      return ((act - lyVal) / lyVal) * 100
    }
    case 'pm':       return pmActuals[centre]?.total || 0
    case 'expected': return p.expected
    case 'gap':      return p.gap
    case 'ach':      return p.achPct ?? -Infinity
    case 'runrate':  return p.runRate
    default:         return act
  }
}

// ── Reusable multi-select dropdown with search ─────────────────────────────
function MultiSelect({ options, selected, onChange, placeholder = 'items', icon = '' }) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const ref = useRef(null)

  useEffect(() => {
    const h = e => { if (ref.current && !ref.current.contains(e.target)) { setOpen(false); setSearch('') } }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [])

  const filtered = options.filter(o => o.toLowerCase().includes(search.toLowerCase()))
  const allSelected = selected.length === 0
  const btnLabel = allSelected
    ? `All ${placeholder}`
    : selected.length === 1 ? selected[0] : `${selected.length} ${placeholder}`

  const toggle = opt => onChange(selected.includes(opt) ? selected.filter(s => s !== opt) : [...selected, opt])

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(o => !o)}
        className={`text-xs border rounded-lg px-3 py-1.5 bg-white font-medium flex items-center gap-1.5 max-w-[180px] transition-colors
          ${selected.length > 0 ? 'border-blue-400 text-blue-700 bg-blue-50' : 'border-gray-200 text-gray-700 hover:border-gray-300'}`}>
        {icon && <span>{icon}</span>}
        <span className="truncate">{btnLabel}</span>
        <span className="text-gray-400 flex-shrink-0 ml-auto">{open ? '▲' : '▼'}</span>
      </button>

      {open && (
        <div className="absolute top-full mt-1 z-[100] bg-white border border-gray-200 rounded-xl shadow-2xl w-60">
          {/* Search */}
          <div className="p-2 border-b border-gray-100">
            <input
              autoFocus
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={`Search ${placeholder}…`}
              className="w-full text-xs border border-gray-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          {/* Options */}
          <div className="py-1 max-h-56 overflow-y-auto">
            <label className="flex items-center gap-2.5 px-3 py-2 cursor-pointer hover:bg-gray-50">
              <input type="checkbox" checked={allSelected} onChange={() => onChange([])}
                className="rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
              <span className="text-xs font-semibold text-gray-700">All {placeholder}</span>
            </label>
            <div className="border-t border-gray-50 mt-0.5" />
            {filtered.map(opt => (
              <label key={opt} className="flex items-center gap-2.5 px-3 py-1.5 cursor-pointer hover:bg-gray-50">
                <input type="checkbox" checked={selected.includes(opt)} onChange={() => toggle(opt)}
                  className="rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
                <span className="text-xs text-gray-700 truncate">{opt}</span>
              </label>
            ))}
            {filtered.length === 0 && (
              <p className="text-xs text-gray-400 px-3 py-3 text-center">No matches for "{search}"</p>
            )}
          </div>
          {/* Footer */}
          {selected.length > 0 && (
            <div className="border-t border-gray-100 px-3 py-2 flex items-center justify-between">
              <span className="text-[10px] text-gray-400">{selected.length} selected</span>
              <button onClick={() => { onChange([]); setSearch('') }}
                className="text-xs text-blue-600 font-semibold hover:text-blue-700">
                Clear all ×
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}



// ── Aggregate data helpers ─────────────────────────────────────────────────
function buildActuals(rows, catsSet = new Set()) {
  // Returns { [centre]: { total, products:{}, classAdm, type } }
  const map = {}
  rows.forEach(r => {
    if (!map[r.centre]) map[r.centre] = { total:0, products:{}, classAdm:0, type: r.cocoFofo }
    map[r.centre].total += r.revenue
    const p = r.product || 'Other'
    map[r.centre].products[p] = (map[r.centre].products[p] || 0) + r.revenue
    if (catsSet.has((r.category||'').trim())) map[r.centre].classAdm += r.count
  })
  return map
}

// ════════════════════════════════════════════════════════
// STUDENT PANEL — double-click drill-down
// ════════════════════════════════════════════════════════
function StudentPanel({ rawData, centre, month, fy, onClose }) {
  const { classroomCats } = useConfig()
  const classroomCatsSet = useMemo(() => new Set(classroomCats || []), [classroomCats])
  const [sortCol, setSortCol] = useState('date')
  const [sortDir, setSortDir] = useState('asc')

  const allRows = useMemo(() => {
    if (!rawData) return []
    return rawData.filter(r =>
      r.financialYear === fy &&
      r.monthLabel === month &&
      r.centre === centre
    )
  }, [rawData, fy, month, centre])

  const sortedRows = useMemo(() => {
    return [...allRows].sort((a, b) => {
      const dir = sortDir === 'asc' ? 1 : -1
      if (sortCol === 'date')    return dir * ((a.month instanceof Date ? a.month : new Date(0)) - (b.month instanceof Date ? b.month : new Date(0)))
      if (sortCol === 'student') return dir * (a.studentName || '').localeCompare(b.studentName || '')
      if (sortCol === 'product') return dir * (a.product || '').localeCompare(b.product || '')
      if (sortCol === 'revenue') return dir * (a.revenue - b.revenue)
      return 0
    })
  }, [allRows, sortCol, sortDir])

  const visibleRows   = sortedRows
  const totalRev      = visibleRows.reduce((s, r) => s + r.revenue, 0)

  const handleSort = col => {
    if (sortCol === col) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortCol(col); setSortDir('asc') }
  }

  const SortIcon = ({ col }) => (
    <span className="text-[8px] ml-0.5">
      {sortCol === col ? (sortDir === 'asc' ? '▲' : '▼') : <span className="text-purple-300">⇅</span>}
    </span>
  )

  const downloadCSV = () => {
    const headers = ['#', 'Student ID', 'Student Name', 'Product', 'Course', 'Category', 'Date', 'Revenue (₹)', 'Package ID']
    const csvRows = visibleRows.map((r, i) => [
      i + 1,
      `"${(r.studentUserId || '').replace(/"/g, '""')}"`,
      `"${(r.studentName || '').replace(/"/g, '""')}"`,
      `"${(r.product || '').replace(/"/g, '""')}"`,
      `"${(r.courseName || '').replace(/"/g, '""')}"`,
      `"${(r.category || '').replace(/"/g, '""')}"`,
      r.month instanceof Date ? r.month.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '',
      r.revenue,
      `"${r.packageId || ''}"`,
    ])
    const csv = [headers, ...csvRows].map(row => row.join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url  = URL.createObjectURL(blob)
    const a    = document.createElement('a')
    a.href     = url
    a.download = `${centre.replace(/ /g, '_')}_${month}_${fy.replace(/ |-/g, '')}_admissions.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  return (
    <div className="rounded-xl border border-purple-200 overflow-hidden bg-white mt-1">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 bg-purple-50 border-b border-purple-100">
        <div>
          <h4 className="text-sm font-bold text-purple-900">
            {centre} — {month} {fy}
          </h4>
          <p className="text-xs text-purple-600 mt-0.5">
            <span className="font-bold">{allRows.length}</span> total admissions ·{' '}
            <span className="font-bold">{fmtR(totalRev)}</span> total revenue
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={downloadCSV}
            className="text-xs text-purple-700 border border-purple-200 rounded-lg px-3 py-1.5 hover:bg-purple-100 font-semibold transition-colors"
          >
            ⬇ CSV
          </button>
          <button
            onClick={onClose}
            className="text-xs text-gray-400 hover:text-gray-600 px-2 py-1.5 rounded-lg hover:bg-gray-100 transition-colors font-semibold"
          >
            ✕ Close
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto" style={{ maxHeight: '320px', overflowY: 'auto' }}>
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-purple-50 border-b border-purple-100 z-10">
            <tr>
              <th className="text-left px-3 py-2 text-purple-600 font-semibold w-8">#</th>
              <th className="text-left px-3 py-2 text-purple-600 font-semibold">Student ID</th>
              <th
                className="text-left px-3 py-2 text-purple-600 font-semibold cursor-pointer hover:bg-purple-100 select-none"
                onClick={() => handleSort('student')}
              >
                Student Name <SortIcon col="student" />
              </th>
              <th
                className="text-left px-3 py-2 text-purple-600 font-semibold cursor-pointer hover:bg-purple-100 select-none"
                onClick={() => handleSort('product')}
              >
                Product <SortIcon col="product" />
              </th>
              <th className="text-left px-3 py-2 text-purple-600 font-semibold">Course</th>
              <th className="text-left px-3 py-2 text-purple-600 font-semibold">Category</th>
              <th
                className="text-center px-3 py-2 text-purple-600 font-semibold cursor-pointer hover:bg-purple-100 select-none"
                onClick={() => handleSort('date')}
              >
                Date <SortIcon col="date" />
              </th>
              <th
                className="text-right px-3 py-2 text-purple-600 font-semibold cursor-pointer hover:bg-purple-100 select-none"
                onClick={() => handleSort('revenue')}
              >
                Revenue <SortIcon col="revenue" />
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-purple-50">
            {visibleRows.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-gray-400 text-sm">
                  No records for this selection
                </td>
              </tr>
            ) : (
              visibleRows.map((r, i) => {
                const isClassroom = classroomCatsSet.has((r.category || '').trim())
                return (
                  <tr
                    key={r.packageId || `${r.studentName}-${i}`}
                    className={`transition-colors ${
                      isClassroom
                        ? 'bg-emerald-50/40 hover:bg-emerald-50/70'
                        : 'hover:bg-purple-50/30 opacity-70'
                    }`}
                  >
                    <td className="px-3 py-2 text-gray-400 text-center">{i + 1}</td>
                    <td className="px-3 py-2 text-gray-600">{r.studentUserId || '—'}</td>
                    <td className="px-3 py-2 font-semibold text-gray-800">
                      {r.studentName || <span className="text-gray-300 italic">Unknown</span>}
                    </td>
                    <td className="px-3 py-2">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border ${PROD_BADGE[r.product] || 'bg-gray-50 text-gray-600 border-gray-200'}`}>
                        <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: PROD_COLOR[r.product] || '#94a3b8' }} />
                        {r.product || '—'}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-gray-600 max-w-[180px]">
                      <span className="truncate block" title={r.courseName}>{r.courseName || '—'}</span>
                    </td>
                    <td className="px-3 py-2">
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                        isClassroom
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-gray-100 text-gray-500'
                      }`}>
                        {r.category || '—'}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-gray-600 text-center whitespace-nowrap">
                      {r.month instanceof Date
                        ? r.month.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
                        : '—'}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold text-gray-800">
                      {fmtR(r.revenue)}
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
          <tfoot className="border-t-2 border-purple-200 bg-purple-50/50 sticky bottom-0">
            <tr>
              <td colSpan={7} className="px-3 py-2 text-xs font-semibold text-purple-700">
                {visibleRows.length} records shown · Overall admissions
              </td>
              <td className="px-3 py-2 text-right text-sm font-bold text-purple-800">
                {fmtR(totalRev)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  )
}

// ════════════════════════════════════════════════════════════════
// VIEW 1 — DAILY TRACKER
// ════════════════════════════════════════════════════════════════
function TrackerView({ rawData, fy, month, targets, grouped, cityGroups = CITY_GROUPS, filterProducts = [], filterCentres = [], availableProducts = PRODUCTS }) {
  const [expanded, setExpanded] = useState(null)
  const [expandedGroup, setExpandedGroup] = useState({})
  const [studentCentre, setStudentCentre] = useState(null)
  const [criticalOpen, setCriticalOpen] = useState(true)
  const [sortKey, setSortKey] = useState('actual')
  const [sortDir, setSortDir] = useState('desc')

  const handleSort = key => {
    if (sortKey === key) setSortDir(d => d === 'desc' ? 'asc' : 'desc')
    else { setSortKey(key); setSortDir(key === 'centre' ? 'asc' : 'desc') }
  }

  // Sortable TH component
  const SortTh = ({ col, children, className = '' }) => (
    <th className={`cursor-pointer select-none hover:bg-gray-100 transition-colors ${className}`}
      onClick={() => handleSort(col)}>
      <div className="flex items-center gap-0.5" style={{ justifyContent: className.includes('text-left') ? 'flex-start' : 'flex-end' }}>
        {children}
        <span className="text-[8px] text-gray-300 ml-0.5 flex-shrink-0">
          {sortKey === col ? (sortDir === 'desc' ? '▼' : '▲') : '⇅'}
        </span>
      </div>
    </th>
  )
  const de  = getDaysElapsed(month, fy)
  const dim = getDaysInMonth(month, fy)
  const fyData = targets?.[fy]
  const centreTargets = fyData?.centres || {}
  const prevFY = prevFYStr(fy)
  const { month: prevMon, fy: prevMonFY } = prevMonthInfo(month, fy)

  // Is the selected month currently in progress? (for LY till-date filter)
  const isLiveMonth = de > 0 && de < dim

  const { classroomCats } = useConfig()
  const classroomCatsSet = useMemo(() => new Set(classroomCats || []), [classroomCats])

  // Build actuals maps
  const actuals = useMemo(() => {
    if (!rawData) return {}
    return buildActuals(rawData.filter(r => {
      if (r.financialYear !== fy || r.monthLabel !== month || r.cocoFofo === 'Online') return false
      if (filterProducts.length > 0 && !filterProducts.includes(r.product)) return false
      return true
    }), classroomCatsSet)
  }, [rawData, fy, month, filterProducts, classroomCatsSet])

  const lyActuals = useMemo(() => {
    if (!rawData) return {}
    return buildActuals(rawData.filter(r => {
      if (r.financialYear !== prevFY || r.monthLabel !== month || r.cocoFofo === 'Online') return false
      if (filterProducts.length > 0 && !filterProducts.includes(r.product)) return false
      // LY till-date: only count LY days up to same day-of-month as today
      if (isLiveMonth && r.month instanceof Date && r.month.getDate() > de) return false
      return true
    }), classroomCatsSet)
  }, [rawData, prevFY, month, filterProducts, isLiveMonth, de, classroomCatsSet])

  const pmActuals = useMemo(() => {
    if (!rawData) return {}
    return buildActuals(rawData.filter(r => {
      if (r.financialYear !== prevMonFY || r.monthLabel !== prevMon || r.cocoFofo === 'Online') return false
      if (filterProducts.length > 0 && !filterProducts.includes(r.product)) return false
      return true
    }), classroomCatsSet)
  }, [rawData, prevMon, prevMonFY, filterProducts, classroomCatsSet])

  // All centres (from data + targets), sorted by sortKey/sortDir, filtered by centre filter
  const allCentres = useMemo(() => {
    const s = new Set([...Object.keys(centreTargets), ...Object.keys(actuals)])
    let list = [...s].sort((a, b) => {
      const va = getCentreSortValue(sortKey, a, actuals, lyActuals, pmActuals, centreTargets, month, de, dim)
      const vb = getCentreSortValue(sortKey, b, actuals, lyActuals, pmActuals, centreTargets, month, de, dim)
      if (typeof va === 'string') return sortDir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va)
      return sortDir === 'asc' ? va - vb : vb - va
    })
    if (filterCentres.length > 0) list = list.filter(c => filterCentres.includes(c))
    return list
  }, [centreTargets, actuals, lyActuals, pmActuals, filterCentres, sortKey, sortDir, month, de, dim])

  // All available centres (unfiltered) for dropdown population
  const availableCentres = useMemo(() => {
    const s = new Set([...Object.keys(centreTargets), ...Object.keys(actuals)])
    return [...s].sort()
  }, [centreTargets, actuals])

  // Grand totals
  const grandAct  = allCentres.reduce((s,c) => s+(actuals[c]?.total||0), 0)
  const grandTgt  = allCentres.reduce((s,c) => s+getCentreMonthTotal(centreTargets[c], month), 0)
  const grandLY   = allCentres.reduce((s,c) => s+(lyActuals[c]?.total||0), 0)
  const grandPM   = allCentres.reduce((s,c) => s+(pmActuals[c]?.total||0), 0)
  const grandAdm  = allCentres.reduce((s,c) => s+(actuals[c]?.classAdm||0), 0)
  const grandLYAdm= allCentres.reduce((s,c) => s+(lyActuals[c]?.classAdm||0), 0)
  const gp        = computePacing(grandAct, grandTgt, de, dim)

  const criticals = allCentres.filter(c => {
    const act = actuals[c]?.total||0, tgt = getCentreMonthTotal(centreTargets[c], month)
    if (!tgt) return false
    const p = computePacing(act, tgt, de, dim)
    return getStatus(act, p.expected, tgt) === 'critical'
  })

  // Build grouped list
  const groupedInCity = new Set(Object.values(cityGroups).flat())
  const rows = useMemo(() => {
    if (!grouped) return allCentres.map(c => ({ type:'centre', centre:c }))
    const result = []
    Object.entries(cityGroups).forEach(([city, members]) => {
      const presentMembers = members.filter(m => allCentres.includes(m))
      if (presentMembers.length === 0) return
      result.push({ type:'group', city, members: presentMembers })
    })
    allCentres.filter(c => !groupedInCity.has(c)).forEach(c => result.push({ type:'centre', centre:c }))
    return result
  }, [allCentres, grouped])

  const CentreRow = ({ centre, isGroupChild = false }) => {
    const act  = actuals[centre]?.total||0
    const tgt  = getCentreMonthTotal(centreTargets[centre], month)
    const ly   = lyActuals[centre]?.total||0
    const pm   = pmActuals[centre]?.total||0
    const adm  = actuals[centre]?.classAdm||0
    const lyAdm= lyActuals[centre]?.classAdm||0
    const p    = computePacing(act, tgt, de, dim)
    const st   = getStatus(act, p.expected, tgt)
    const ss   = STATUS[st]
    const isOpen = expanded === centre
    const cType = actuals[centre]?.type || ''

    return (
      <React.Fragment>
        <tr className={`cursor-pointer transition-colors ${isGroupChild ? 'bg-gray-50/30' : ''} ${isOpen ? 'bg-blue-50/30' : 'hover:bg-gray-50/50'}`}
          onClick={(e) => { if (e.detail > 1) return; setExpanded(x => x === centre ? null : centre) }}
          onDoubleClick={(e) => { e.stopPropagation(); setStudentCentre(s => s === centre ? null : centre) }}>
          <td className="px-4 py-2.5">
            <div className="flex items-center gap-2">
              {isGroupChild && <span className="text-gray-300 text-xs ml-2">└</span>}
              {cType && <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${TYPE_BADGE[cType]||'bg-gray-100 text-gray-500'}`}>{cType}</span>}
              <span className={`font-semibold text-gray-800 ${isGroupChild ? 'text-xs' : 'text-sm'}`}>{centre}</span>
              <span className={`text-gray-300 text-xs transition-transform ${isOpen?'rotate-90':''}`}>›</span>
              <span className="text-[9px] text-gray-300 block leading-tight mt-0.5 ml-1">double-click for students</span>
            </div>
          </td>
          <td className="px-2 py-2.5 text-center">
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${ss.cls}`}>{ss.label}</span>
          </td>
          <td className="px-3 py-2.5 text-right text-xs text-gray-600">{tgt>0?fmtR(tgt):<span className="text-gray-300">—</span>}</td>
          <td className="px-3 py-2.5 text-right">
            <span className="text-sm font-bold text-gray-800">{act>0?fmtR(act):<span className="text-gray-300 text-xs">—</span>}</span>
          </td>
          {/* Admissions vs LY */}
          <td className="px-3 py-2.5 text-right">
            {adm > 0 ? (
              <div>
                <div className="text-xs font-bold text-gray-800">{fmtN(adm)}</div>
                {lyAdm > 0 && (() => { const pct = Math.abs(((adm-lyAdm)/lyAdm)*100); return pct <= 999.9 ? <div className={`text-[10px] font-bold ${adm>=lyAdm?'text-emerald-600':'text-red-500'}`}>{adm>=lyAdm?'↑':'↓'}{pct.toFixed(0)}% YoY</div> : null })()}
              </div>
            ) : <span className="text-gray-300 text-xs">—</span>}
          </td>
          {/* Revenue vs LY */}
          <td className="px-3 py-2.5 text-right">
            {ly > 0 ? (() => { const pct = Math.abs(((act-ly)/ly)*100); return (ly < 10000 || pct > 999.9) ? <span className="text-gray-300 text-xs">—</span> : <div><div className="text-xs font-semibold text-gray-600">{fmtR(ly)}</div><div className={`text-[10px] font-bold ${act>=ly?'text-emerald-600':'text-red-500'}`}>{act>=ly?'↑':'↓'}{pct.toFixed(1)}%</div></div> })() : <span className="text-gray-300 text-xs">—</span>}
          </td>
          {/* vs prev month */}
          <td className="px-3 py-2.5 text-right">
            {pm>0?(<div>
              <div className="text-xs font-semibold text-gray-600">{fmtR(pm)}</div>
              <div className={`text-[10px] font-bold ${act>=pm?'text-emerald-600':'text-amber-500'}`}>
                {act>=pm?'↑':'↓'}{Math.abs(((act-pm)/pm)*100).toFixed(1)}%
              </div>
            </div>):<span className="text-gray-300 text-xs">—</span>}
          </td>
          <td className="px-3 py-2.5 text-right text-xs text-gray-600">{tgt>0?fmtR(p.expected):<span className="text-gray-300">—</span>}</td>
          <td className="px-3 py-2.5 text-right">
            {tgt>0?<span className={`text-xs font-bold ${p.gap>=0?'text-emerald-600':'text-red-500'}`}>{p.gap>=0?'+':''}{fmtR(p.gap)}</span>:<span className="text-gray-300 text-xs">—</span>}
          </td>
          <td className="px-3 py-2.5 text-right">
            {p.achPct!=null?<span className={`text-xs font-bold px-2 py-0.5 rounded-full ${p.achPct>=100?'bg-emerald-100 text-emerald-700':p.achPct>=80?'bg-amber-100 text-amber-700':'bg-red-100 text-red-600'}`}>{fmtPct(p.achPct)}</span>:<span className="text-gray-300 text-xs">—</span>}
          </td>
          <td className="px-3 py-2.5 text-right text-xs text-gray-600">
            {tgt>0&&p.rem>0?fmtR(p.runRate):<span className="text-gray-300">—</span>}
          </td>
        </tr>
        {isOpen && (
          <tr>
            <td colSpan={11} className="px-4 pb-3 pt-0 bg-blue-50/10">
              <div className="rounded-xl border border-blue-100 overflow-hidden">
                <table className="w-full text-xs">
                  <thead><tr className="bg-blue-50/60">
                    <th className="text-left px-4 py-1.5 text-blue-700 font-semibold w-36">Product</th>
                    <th className="text-right px-3 py-1.5 text-gray-500 font-semibold">Target</th>
                    <th className="text-right px-3 py-1.5 text-gray-500 font-semibold">Actual</th>
                    <th className="text-right px-3 py-1.5 text-gray-500 font-semibold">vs LY</th>
                    <th className="text-right px-3 py-1.5 text-gray-500 font-semibold">Expected till date</th>
                    <th className="text-right px-3 py-1.5 text-gray-500 font-semibold">Gap till date</th>
                    <th className="text-right px-3 py-1.5 text-gray-500 font-semibold">Achvmt%</th>
                    <th className="text-right px-3 py-1.5 text-gray-500 font-semibold">Required run rate</th>
                  </tr></thead>
                  <tbody className="divide-y divide-blue-50/50">
                    {availableProducts.map(prod => {
                      const pAct = actuals[centre]?.products?.[prod]||0
                      const pTgt = centreTargets[centre]?.months?.[month]?.products?.[prod]||0
                      const pLY  = lyActuals[centre]?.products?.[prod]||0
                      const pp   = computePacing(pAct, pTgt, de, dim)
                      if (pAct===0 && pTgt===0) return null
                      return (
                        <tr key={prod} className="hover:bg-blue-50/20">
                          <td className="px-4 py-1.5">
                            <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full font-medium border ${PROD_BADGE[prod]||'bg-gray-50 text-gray-600 border-gray-200'}`}>
                              <span className="w-1.5 h-1.5 rounded-full" style={{background:PROD_COLOR[prod]}}/>
                              {prod}
                            </span>
                          </td>
                          <td className="px-3 py-1.5 text-right text-gray-600">{pTgt>0?fmtR(pTgt):'—'}</td>
                          <td className="px-3 py-1.5 text-right font-semibold text-gray-800">{pAct>0?fmtR(pAct):'—'}</td>
                          <td className="px-3 py-1.5 text-right">
                            {pLY > 0 ? (() => { const pct = Math.abs(((pAct-pLY)/pLY)*100); return (pLY < 10000 || pct > 999.9) ? <span className="text-gray-300">—</span> : <span className={`font-bold ${pAct>=pLY?'text-emerald-600':'text-red-500'}`}>{pAct>=pLY?'↑':'↓'}{pct.toFixed(1)}%</span> })() : '—'}
                          </td>
                          <td className="px-3 py-1.5 text-right text-gray-600">{pTgt>0?fmtR(pp.expected):'—'}</td>
                          <td className="px-3 py-1.5 text-right">
                            {pTgt>0?<span className={`font-bold ${pp.gap>=0?'text-emerald-600':'text-red-500'}`}>{pp.gap>=0?'+':''}{fmtR(pp.gap)}</span>:'—'}
                          </td>
                          <td className="px-3 py-1.5 text-right">
                            {pp.achPct!=null?<span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${pp.achPct>=100?'bg-emerald-100 text-emerald-700':pp.achPct>=80?'bg-amber-100 text-amber-700':'bg-red-100 text-red-600'}`}>{fmtPct(pp.achPct)}</span>:'—'}
                          </td>
                          <td className="px-3 py-1.5 text-right text-gray-600">{pTgt>0&&pp.rem>0?fmtR(pp.runRate):'—'}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </td>
          </tr>
        )}
        {studentCentre === centre && (
          <tr>
            <td colSpan={11} className="px-4 pb-3 pt-1 bg-purple-50/10">
              <StudentPanel
                rawData={rawData}
                centre={centre}
                month={month}
                fy={fy}
                onClose={() => setStudentCentre(null)}
              />
            </td>
          </tr>
        )}
      </React.Fragment>
    )
  }

  const GroupRow = ({ city, members }) => {
    const isOpen = expandedGroup[city]
    const grpAct = members.reduce((s,c)=>s+(actuals[c]?.total||0),0)
    const grpTgt = members.reduce((s,c)=>s+getCentreMonthTotal(centreTargets[c],month),0)
    const grpAdm = members.reduce((s,c)=>s+(actuals[c]?.classAdm||0),0)
    const grpLY  = members.reduce((s,c)=>s+(lyActuals[c]?.total||0),0)
    const grpPM  = members.reduce((s,c)=>s+(pmActuals[c]?.total||0),0)
    const grpLYAdm=members.reduce((s,c)=>s+(lyActuals[c]?.classAdm||0),0)
    const p = computePacing(grpAct, grpTgt, de, dim)
    const st = getStatus(grpAct, p.expected, grpTgt)
    const ss = STATUS[st]

    return (
      <React.Fragment>
        <tr className={`cursor-pointer transition-colors bg-slate-50 border-l-2 border-blue-400 hover:bg-blue-50/30 ${isOpen?'bg-blue-50/20':''}`}
          onClick={() => setExpandedGroup(g => ({...g, [city]: !g[city]}))}>
          <td className="px-4 py-2.5">
            <div className="flex items-center gap-2">
              <span className={`text-gray-500 text-xs font-bold transition-transform ${isOpen?'rotate-90':''}`}>▶</span>
              <span className="text-sm font-bold text-gray-700">{city}</span>
              <span className="text-[10px] text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded-full">{members.length} centres</span>
            </div>
          </td>
          <td className="px-2 py-2.5 text-center"><span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${ss.cls}`}>{ss.label}</span></td>
          <td className="px-3 py-2.5 text-right text-xs text-gray-600 font-semibold">{grpTgt>0?fmtR(grpTgt):'—'}</td>
          <td className="px-3 py-2.5 text-right"><span className="text-sm font-bold text-gray-800">{grpAct>0?fmtR(grpAct):'—'}</span></td>
          <td className="px-3 py-2.5 text-right">
            {grpAdm>0?(<div><div className="text-xs font-bold text-gray-800">{fmtN(grpAdm)}</div>
              {grpLYAdm>0&&(()=>{ const pct=Math.abs(((grpAdm-grpLYAdm)/grpLYAdm)*100); return pct<=999.9?<div className={`text-[10px] font-bold ${grpAdm>=grpLYAdm?'text-emerald-600':'text-red-500'}`}>{grpAdm>=grpLYAdm?'↑':'↓'}{pct.toFixed(0)}% YoY</div>:null })()}
            </div>):'—'}
          </td>
          <td className="px-3 py-2.5 text-right">
            {grpLY>0?(()=>{ const pct=Math.abs(((grpAct-grpLY)/grpLY)*100); return (grpLY<10000||pct>999.9)?<span className="text-gray-300 text-xs">—</span>:<div><div className="text-xs font-semibold text-gray-600">{fmtR(grpLY)}</div><div className={`text-[10px] font-bold ${grpAct>=grpLY?'text-emerald-600':'text-red-500'}`}>{grpAct>=grpLY?'↑':'↓'}{pct.toFixed(1)}%</div></div> })():'—'}
          </td>
          <td className="px-3 py-2.5 text-right">
            {grpPM>0?(<div><div className="text-xs font-semibold text-gray-600">{fmtR(grpPM)}</div><div className={`text-[10px] font-bold ${grpAct>=grpPM?'text-emerald-600':'text-amber-500'}`}>{grpAct>=grpPM?'↑':'↓'}{Math.abs(((grpAct-grpPM)/grpPM)*100).toFixed(1)}%</div></div>):'—'}
          </td>
          <td className="px-3 py-2.5 text-right text-xs text-gray-600">{grpTgt>0?fmtR(p.expected):'—'}</td>
          <td className="px-3 py-2.5 text-right">{grpTgt>0?<span className={`text-xs font-bold ${p.gap>=0?'text-emerald-600':'text-red-500'}`}>{p.gap>=0?'+':''}{fmtR(p.gap)}</span>:'—'}</td>
          <td className="px-3 py-2.5 text-right">{p.achPct!=null?<span className={`text-xs font-bold px-2 py-0.5 rounded-full ${p.achPct>=100?'bg-emerald-100 text-emerald-700':p.achPct>=80?'bg-amber-100 text-amber-700':'bg-red-100 text-red-600'}`}>{fmtPct(p.achPct)}</span>:'—'}</td>
          <td className="px-3 py-2.5 text-right text-xs text-gray-600">{grpTgt>0&&p.rem>0?fmtR(p.runRate):'—'}</td>
        </tr>
        {isOpen && members.map(c => <CentreRow key={c} centre={c} isGroupChild />)}
      </React.Fragment>
    )
  }

  const noTargets = grandTgt === 0
  const yoyRevDelta = grandLY > 0 ? ((grandAct-grandLY)/grandLY*100) : null
  const yoyAdmDelta = grandLYAdm > 0 ? ((grandAdm-grandLYAdm)/grandLYAdm*100) : null

  return (
    <div className="space-y-3">
      {noTargets && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-5 py-3 flex gap-3">
          <span>⚠️</span>
          <div>
            <p className="text-sm font-semibold text-amber-800">Targets not set for {month} · {fy}</p>
            <p className="text-xs text-amber-600 mt-0.5">Check your Google Sheet "Targets" tab or go to Admin Panel → Centre Distribution. Showing revenue data only.</p>
          </div>
        </div>
      )}
      {criticals.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-xl overflow-hidden">
          <button
            className="w-full px-5 py-3 flex items-center justify-between hover:bg-red-100/40 transition-colors"
            onClick={() => setCriticalOpen(o => !o)}>
            <p className="text-xs font-bold text-red-700">🔴 CRITICAL — {criticals.length} centre{criticals.length>1?'s':''} significantly behind:</p>
            <span className="text-red-400 text-xs ml-2 flex-shrink-0">{criticalOpen ? '▲ collapse' : '▼ expand'}</span>
          </button>
          {criticalOpen && (
            <div className="px-5 pb-3">
              <div className="flex flex-wrap gap-2">
                {criticals.map(c => {
                  const act=actuals[c]?.total||0, tgt=getCentreMonthTotal(centreTargets[c],month)
                  const p=computePacing(act,tgt,de,dim)
                  return <span key={c} className="text-xs bg-white border border-red-200 text-red-700 px-2.5 py-1 rounded-full font-semibold">{c} <span className="text-red-500">{fmtR(p.gap)}</span></span>
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* KPI summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          { label:'Monthly Target',  val: grandTgt>0?fmtR(grandTgt):'—',  sub:null, color:'text-gray-800' },
          { label:'Actual MTD',      val: fmtR(grandAct),                  sub:null, color:'text-blue-700' },
          { label:'Classroom Adm',   val: fmtN(grandAdm),
            sub: yoyAdmDelta!=null ? `${yoyAdmDelta>=0?'↑':'↓'}${Math.abs(yoyAdmDelta).toFixed(1)}% vs last year` : 'vs last year',
            color: yoyAdmDelta!=null ? (yoyAdmDelta>=0?'text-emerald-600':'text-red-500') : 'text-gray-400' },
          { label: isLiveMonth ? `vs LY (${month} till day ${de})` : `vs LY (${month})`, val: fmtR(grandLY),
            sub: yoyRevDelta!=null ? `${yoyRevDelta>=0?'↑':'↓'}${Math.abs(yoyRevDelta).toFixed(1)}% YoY revenue` : null,
            color: yoyRevDelta!=null ? (yoyRevDelta>=0?'text-emerald-600':'text-red-500') : 'text-gray-400' },
          { label:'Achievement',     val: grandTgt>0?fmtPct(gp.achPct):'—',
            sub: grandTgt>0 ? `Expected ${fmtPct((de/dim)*100)} by day ${de}` : `Day ${de} of ${dim}`,
            color: gp.achPct!=null && gp.achPct>=(de/dim)*100 ? 'text-emerald-600' : 'text-red-500' },
        ].map(({label,val,sub,color}) => (
          <div key={label} className="bg-white rounded-xl border border-gray-100 shadow-sm px-4 py-3">
            <p className="text-xs text-gray-400 font-medium mb-1">{label}</p>
            <p className={`text-lg font-bold ${color}`}>{val}</p>
            {sub && <p className={`text-xs font-semibold mt-0.5 ${color}`}>{sub}</p>}
          </div>
        ))}
      </div>

      {/* Days bar */}
      <div className="bg-white border border-gray-100 rounded-xl px-5 py-2 flex flex-wrap gap-4 text-xs text-gray-500 shadow-sm">
        <span>📅 Day <strong className="text-gray-700">{de}</strong> of <strong className="text-gray-700">{dim}</strong> · <strong className="text-gray-700">{dim-de}</strong> days remaining</span>
        {grandTgt>0&&<>
          <span>·</span>
          <span>Pacing gap: <strong className={gp.gap>=0?'text-emerald-600':'text-red-500'}>{gp.gap>=0?'+':''}{fmtR(gp.gap)}</strong></span>
          <span>·</span>
          <span>Run rate needed: <strong className="text-gray-700">{fmtR(gp.runRate)}/day</strong></span>
          {gp.gap80>0&&<><span>·</span><span className="text-amber-600">Gap to 80%: <strong>{fmtR(gp.gap80)}</strong></span></>}
        </>}
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <SortTh col="centre"   className="text-left  px-4 py-3 text-xs font-semibold text-gray-500 min-w-[170px]">Centre</SortTh>
                <SortTh col="status"   className="text-right px-2 py-3 text-xs font-semibold text-gray-500 min-w-[90px]">Status</SortTh>
                <SortTh col="target"   className="text-right px-3 py-3 text-xs font-semibold text-gray-500">Target</SortTh>
                <SortTh col="actual"   className="text-right px-3 py-3 text-xs font-semibold text-blue-600">Actual MTD</SortTh>
                <SortTh col="adm"      className="text-right px-3 py-3 text-xs font-semibold text-gray-500">Adm (class)</SortTh>
                <SortTh col="lyGrowth" className="text-right px-3 py-3 text-xs font-semibold text-gray-500">{isLiveMonth?`vs LY (d${de})`:'vs LY Rev'}</SortTh>
                <SortTh col="pm"       className="text-right px-3 py-3 text-xs font-semibold text-gray-500">vs {prevMon}</SortTh>
                <SortTh col="expected" className="text-right px-3 py-3 text-xs font-semibold text-gray-500">Expected till date</SortTh>
                <SortTh col="gap"      className="text-right px-3 py-3 text-xs font-semibold text-gray-500">Gap till date</SortTh>
                <SortTh col="ach"      className="text-right px-3 py-3 text-xs font-semibold text-gray-500">Achvmt%</SortTh>
                <SortTh col="runrate"  className="text-right px-3 py-3 text-xs font-semibold text-gray-500">Required run rate</SortTh>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {rows.map((row, i) =>
                row.type === 'group'
                  ? <GroupRow key={row.city} city={row.city} members={row.members} />
                  : <CentreRow key={row.centre} centre={row.centre} />
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

// ════════════════════════════════════════════════════════════════
// VIEW 2 — PERFORMANCE MATRIX
// ════════════════════════════════════════════════════════════════
function MatrixView({ rawData, fy, selectedMonth, targets, availableProducts = PRODUCTS }) {
  const [mfps, setMfps] = useState([])    // product multi-filter (empty = All)
  const [mfcs, setMfcs] = useState([])    // centre multi-filter
  const [mft,  setMft]  = useState('All') // type filter COCO/FOFO
  const [matSort, setMatSort] = useState('fyTotal') // 'fyTotal' | 'centre' | month label
  const [matDir,  setMatDir]  = useState('desc')
  const fyData = targets?.[fy], prevFY = prevFYStr(fy)

  const availableCentres = useMemo(() => {
    if (!rawData) return []
    return [...new Set(rawData.filter(r => r.financialYear === fy && r.cocoFofo !== 'Online').map(r => r.centre))].sort()
  }, [rawData, fy])

  // Days elapsed for the currently-live month (for LY till-date)
  const deSelected = getDaysElapsed(selectedMonth, fy)
  const dimSelected = getDaysInMonth(selectedMonth, fy)
  const isLiveSelected = deSelected > 0 && deSelected < dimSelected

  const matrix = useMemo(() => {
    if (!rawData) return {}
    const map = {}
    rawData.filter(r => {
      if (r.financialYear !== fy || r.cocoFofo === 'Online') return false
      if (mfps.length > 0 && !mfps.includes(r.product)) return false
      if (mfcs.length > 0 && !mfcs.includes(r.centre)) return false
      if (mft !== 'All' && r.cocoFofo !== mft) return false
      return true
    }).forEach(r => {
      if (!map[r.centre]) map[r.centre] = { type: r.cocoFofo }
      map[r.centre][r.monthLabel] = (map[r.centre][r.monthLabel]||0) + r.revenue
    })
    return map
  }, [rawData, fy, mfps, mfcs, mft])
  const prevMatrix = useMemo(() => {
    if (!rawData) return {}
    const map = {}
    rawData.filter(r => {
      if (r.financialYear !== prevFY || r.cocoFofo === 'Online') return false
      if (mfps.length > 0 && !mfps.includes(r.product)) return false
      if (mfcs.length > 0 && !mfcs.includes(r.centre)) return false
      if (mft !== 'All' && r.cocoFofo !== mft) return false
      if (isLiveSelected && r.monthLabel === selectedMonth && r.month instanceof Date && r.month.getDate() > deSelected) return false
      return true
    }).forEach(r => {
      if (!map[r.centre]) map[r.centre] = {}
      map[r.centre][r.monthLabel] = (map[r.centre][r.monthLabel]||0) + r.revenue
    })
    return map
  }, [rawData, prevFY, mfps, mfcs, mft, isLiveSelected, deSelected, selectedMonth])
  const activeMonths = useMemo(() => {
    const s = new Set()
    Object.values(matrix).forEach(c => FY_MONTHS.forEach(m => { if(c[m]>0) s.add(m) }))
    return FY_MONTHS.filter(m => s.has(m))
  }, [matrix])
  const centres = useMemo(() => {
    const list = Object.keys(matrix)
    list.sort((a, b) => {
      if (matSort === 'centre') return matDir === 'asc' ? a.localeCompare(b) : b.localeCompare(a)
      const va = matSort === 'fyTotal'
        ? FY_MONTHS.reduce((s, m) => s + (matrix[a][m] || 0), 0)
        : (matrix[a][matSort] || 0)
      const vb = matSort === 'fyTotal'
        ? FY_MONTHS.reduce((s, m) => s + (matrix[b][m] || 0), 0)
        : (matrix[b][matSort] || 0)
      return matDir === 'asc' ? va - vb : vb - va
    })
    return list
  }, [matrix, matSort, matDir])
  if (!centres.length) return <div className="card p-12 text-center"><p className="text-3xl mb-3">🗓️</p><p className="text-gray-500">No data for {fy}</p></div>
  const ach = (a,t) => t>0?(a/t*100):null
  const achCls = p => p===null?'text-gray-300':p>=100?'text-emerald-600':p>=80?'text-amber-600':'text-red-500'
  const cellBg = (p, isSel) => isSel?'bg-blue-50':p===null?'':p>=100?'bg-emerald-50':p>=80?'bg-amber-50':'bg-red-50'
  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-gray-100">
        <div className="flex items-start justify-between flex-wrap gap-2 mb-3">
          <div>
            <h3 className="text-sm font-bold text-gray-800">Performance Matrix — {fy}</h3>
            <p className="text-xs text-gray-400 mt-0.5">Revenue · Achievement % · YoY {isLiveSelected ? `· LY ${selectedMonth} shown till day ${deSelected}` : '— coloured by achievement vs target'}</p>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            {[['bg-emerald-100 text-emerald-700','≥ 100%'],['bg-amber-100 text-amber-700','80–99%'],['bg-red-100 text-red-600','< 80%']].map(([c,l])=>(
              <span key={l} className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${c}`}>{l}</span>
            ))}
          </div>
        </div>
        {/* Filters + Sort */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-semibold text-gray-500">Filter:</span>
          <MultiSelect options={availableProducts} selected={mfps} onChange={setMfps} placeholder="Products" icon="📦" />
          <MultiSelect options={availableCentres} selected={mfcs} onChange={setMfcs} placeholder="Centres" icon="🏢" />
          <div className="flex items-center gap-1 ml-1">
            {['All','COCO','FOFO'].map(t => (
              <button key={t} onClick={() => setMft(t)}
                className={`text-xs font-semibold px-2.5 py-1 rounded-lg border transition-colors ${mft === t ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300'}`}>
                {t}
              </button>
            ))}
          </div>
          <div className="ml-auto flex items-center gap-1.5">
            <span className="text-xs text-gray-400">Sort:</span>
            <select value={matSort} onChange={e => setMatSort(e.target.value)}
              className="text-xs border border-gray-200 rounded-lg px-2 py-1 bg-white text-gray-700">
              <option value="fyTotal">FY Total</option>
              <option value="centre">Centre Name</option>
              {activeMonths.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
            <button onClick={() => setMatDir(d => d === 'desc' ? 'asc' : 'desc')}
              className="text-xs border border-gray-200 rounded-lg px-2 py-1 bg-white text-gray-600 hover:border-gray-300 font-semibold">
              {matDir === 'desc' ? '↓' : '↑'}
            </button>
          </div>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-gray-50 border-b border-gray-100">
            <tr>
              <th onClick={() => { setMatSort('centre'); setMatDir(d => matSort==='centre' ? (d==='desc'?'asc':'desc') : 'asc') }}
                className="text-left px-4 py-3 text-gray-500 font-semibold sticky left-0 bg-gray-50 z-10 min-w-[170px] border-r border-gray-100 cursor-pointer hover:bg-gray-100">
                Centre {matSort==='centre' ? (matDir==='desc'?'▼':'▲') : <span className="text-gray-300">⇅</span>}
              </th>
              {activeMonths.map(m => (
                <th key={m} onClick={() => { setMatSort(m); setMatDir(d => matSort===m ? (d==='desc'?'asc':'desc') : 'desc') }}
                  className={`text-center px-3 py-3 font-semibold whitespace-nowrap min-w-[90px] cursor-pointer hover:bg-gray-100 ${m===selectedMonth?'text-blue-600 bg-blue-50/60':'text-gray-500'}`}>
                  {m}{m===selectedMonth?' ←':''} {matSort===m ? (matDir==='desc'?'▼':'▲') : <span className="text-gray-300 text-[8px]">⇅</span>}
                </th>
              ))}
              <th onClick={() => { setMatSort('fyTotal'); setMatDir(d => matSort==='fyTotal' ? (d==='desc'?'asc':'desc') : 'desc') }}
                className="text-right px-4 py-3 text-gray-600 font-bold bg-gray-100/60 min-w-[85px] cursor-pointer hover:bg-gray-200">
                FY Total {matSort==='fyTotal' ? (matDir==='desc'?'▼':'▲') : <span className="text-gray-400 text-[8px]">⇅</span>}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {centres.map(centre => {
              const fyTot = activeMonths.reduce((s,m)=>s+(matrix[centre][m]||0),0)
              const fyTgt = activeMonths.reduce((s,m)=>s+getCentreMonthTotal(fyData?.centres?.[centre],m),0)
              const fyAch = ach(fyTot, fyTgt)
              return (
                <tr key={centre} className="hover:bg-blue-50/10">
                  <td className="px-4 py-2 sticky left-0 bg-white z-10 border-r border-gray-100">
                    <div className="flex items-center gap-1.5">
                      {matrix[centre].type && <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${TYPE_BADGE[matrix[centre].type]||'bg-gray-100 text-gray-500'}`}>{matrix[centre].type}</span>}
                      <span className="font-semibold text-gray-800">{centre}</span>
                    </div>
                  </td>
                  {activeMonths.map(m => {
                    const val = matrix[centre][m]||0, tgt = getCentreMonthTotal(fyData?.centres?.[centre],m)
                    const lyV = prevMatrix[centre]?.[m]||0, p = ach(val,tgt)
                    const yoy = lyV>0?((val-lyV)/lyV*100):null, isSel = m===selectedMonth
                    return (
                      <td key={m} className={`px-3 py-2 text-center ${cellBg(p,isSel)}`}>
                        {val>0?(<div>
                          <div className="font-bold text-gray-800">{fmtR(val)}</div>
                          {p!=null&&<div className={`text-[10px] font-bold ${achCls(p)}`}>{fmtPct(p)}</div>}
                          {yoy!=null&&<div className={`text-[10px] ${yoy>=0?'text-emerald-500':'text-red-400'}`}>{yoy>=0?'↑':'↓'}{Math.abs(yoy).toFixed(0)}% YoY</div>}
                        </div>):<span className="text-gray-200">—</span>}
                      </td>
                    )
                  })}
                  <td className={`px-4 py-2 text-right bg-gray-50/60 ${cellBg(fyAch,false)}`}>
                    <div className="font-bold text-gray-800">{fmtR(fyTot)}</div>
                    {fyAch!=null&&<div className={`text-[10px] font-bold ${achCls(fyAch)}`}>{fmtPct(fyAch)}</div>}
                  </td>
                </tr>
              )
            })}
          </tbody>
          <tfoot className="border-t-2 border-gray-200 bg-gray-50">
            <tr>
              <td className="px-4 py-3 text-xs font-bold text-gray-600 sticky left-0 bg-gray-50 border-r border-gray-100">TOTAL</td>
              {activeMonths.map(m => {
                const tot = centres.reduce((s,c)=>s+(matrix[c][m]||0),0)
                const tgt = centres.reduce((s,c)=>s+getCentreMonthTotal(fyData?.centres?.[c],m),0)
                const ly  = centres.reduce((s,c)=>s+(prevMatrix[c]?.[m]||0),0)
                const p = ach(tot,tgt), yoy = ly>0?((tot-ly)/ly*100):null
                const isSel = m===selectedMonth
                return (
                  <td key={m} className={`px-3 py-3 text-center ${isSel?'bg-blue-50/40':''}`}>
                    <div className={`text-sm font-bold ${isSel?'text-blue-700':'text-gray-800'}`}>{fmtR(tot)}</div>
                    {p!=null&&<div className={`text-[10px] font-bold ${achCls(p)}`}>{fmtPct(p)}</div>}
                    {yoy!=null&&<div className={`text-[10px] ${yoy>=0?'text-emerald-500':'text-red-400'}`}>{yoy>=0?'↑':'↓'}{Math.abs(yoy).toFixed(0)}% YoY</div>}
                  </td>
                )
              })}
              <td className="px-4 py-3 text-right text-sm font-bold text-gray-800 bg-gray-100/60">
                {fmtR(centres.reduce((s,c)=>s+activeMonths.reduce((ms,m)=>ms+(matrix[c][m]||0),0),0))}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  )
}

// ════════════════════════════════════════════════════════════════
// VIEW 3 — PACING CHART
// ════════════════════════════════════════════════════════════════
function PacingView({ rawData, fy, selectedMonth, targets, availableProducts = PRODUCTS }) {
  const [cfs, setCfs] = useState([])  // centre multi-filter
  const [pfs, setPfs] = useState([])  // product multi-filter
  const storedFY = fy.replace('FY ', '').replace(/ - /g, '-').replace(/ /g, '')
  const fyData = targets?.[fy] || targets?.[storedFY]
  const prevFY = prevFYStr(fy)
  const prevStoredFY = prevFY.replace('FY ', '').replace(/ - /g, '-').replace(/ /g, '')
  const centres = useMemo(() => rawData ? [...new Set(rawData.filter(r=>r.financialYear===fy && r.cocoFofo!=='Online').map(r=>r.centre))].sort() : [], [rawData, fy])
  const data = useMemo(() => {
    if (!rawData) return []
    return FY_MONTHS.map(month => {
      const f = r => (cfs.length===0||cfs.includes(r.centre)) && (pfs.length===0||pfs.includes(r.product)) && r.monthLabel===month
      const actual  = rawData.filter(r=>(r.financialYear===fy||r.financialYear===storedFY)&&r.cocoFofo!=='Online'&&f(r)).reduce((s,r)=>s+r.revenue,0)
      const prevAct = rawData.filter(r=>(r.financialYear===prevFY||r.financialYear===prevStoredFY)&&r.cocoFofo!=='Online'&&f(r)).reduce((s,r)=>s+r.revenue,0)
      // Target aggregation respecting multi-select filters
      let target = 0
      if (pfs.length === 0) {
        // All products
        if (cfs.length === 0) { Object.values(fyData?.centres||{}).forEach(cd=>{target+=getCentreMonthTotal(cd,month)}) }
        else { cfs.forEach(c => { target += getCentreMonthTotal(fyData?.centres?.[c], month) }) }
      } else {
        // Specific products
        const centreList = cfs.length === 0 ? Object.keys(fyData?.centres||{}) : cfs
        centreList.forEach(c => {
          pfs.forEach(p => { target += (fyData?.centres?.[c]?.months?.[month]?.products?.[p]||0) })
        })
      }
      const isCur = month===selectedMonth, din=getDaysInMonth(month,fy), del=getDaysElapsed(month,fy)
      const exp = target>0&&isCur?(target/din)*del:0
      const ach = target>0&&actual>0?(actual/target*100).toFixed(0):null
      const jsM = MONTH_TO_JS[month], sy = fyStartYear(fy)
      const mDate = new Date(jsM>=3?sy:sy+1, jsM, 1)
      const isFut = mDate>new Date()&&!isCur
      return { month, actual:isFut?0:actual, prevAct, target:target||null, expectedToDate:isCur?exp:null, remainingTarget:isCur&&target>actual?target-actual:0, ach, isCur, isFut }
    })
  }, [rawData, fy, prevFY, selectedMonth, cfs, pfs, fyData])
  const Tip = ({active,payload,label}) => {
    if (!active||!payload?.length) return null
    const d = data.find(c=>c.month===label); if(!d) return null
    return (
      <div className="bg-white border border-gray-200 rounded-xl shadow-xl p-4 min-w-[200px]">
        <p className="text-xs font-bold text-gray-500 uppercase mb-2">{label}{d.isCur?' (Current)':''}</p>
        {d.actual>0&&<div className="flex justify-between mb-1"><span className="text-xs text-gray-500">Actual</span><span className="text-xs font-bold text-blue-700">{fmtR(d.actual)}</span></div>}
        {d.prevAct>0&&<div className="flex justify-between mb-1"><span className="text-xs text-gray-500">Last Year</span><span className="text-xs font-semibold text-gray-400">{fmtR(d.prevAct)}</span></div>}
        {d.target&&<div className="flex justify-between mb-1"><span className="text-xs text-gray-500">Target</span><span className="text-xs font-semibold text-indigo-600">{fmtR(d.target)}</span></div>}
        {d.isCur&&d.expectedToDate>0&&<div className="flex justify-between mb-1"><span className="text-xs text-gray-500">Expected today</span><span className="text-xs font-semibold text-amber-600">{fmtR(d.expectedToDate)}</span></div>}
        {d.ach&&<div className="flex justify-between border-t border-gray-100 pt-1 mt-1"><span className="text-xs text-gray-500">Achievement</span><span className={`text-xs font-bold ${parseFloat(d.ach)>=100?'text-emerald-600':'text-amber-500'}`}>{d.ach}%</span></div>}
        {d.actual>0&&d.prevAct>0&&<div className="flex justify-between"><span className="text-xs text-gray-500">YoY</span><span className={`text-xs font-bold ${d.actual>=d.prevAct?'text-emerald-600':'text-red-500'}`}>{d.actual>=d.prevAct?'↑':'↓'}{Math.abs(((d.actual-d.prevAct)/d.prevAct)*100).toFixed(1)}%</span></div>}
      </div>
    )
  }
  const Lbl = ({x,y,width,value,index}) => {
    const d = data[index]; if(!d?.ach||d.isFut||d.actual===0) return null
    const pct=parseFloat(d.ach)
    return <text x={x+width/2} y={y-6} textAnchor="middle" fontSize={9} fontWeight="600" fill={pct>=100?'#16a34a':pct>=80?'#d97706':'#dc2626'}>{d.ach}%</text>
  }
  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
      <div className="flex items-start justify-between flex-wrap gap-3 mb-4">
        <div>
          <h3 className="text-sm font-bold text-gray-800">Pacing Chart — {fy}</h3>
          <p className="text-xs text-gray-400 mt-0.5">Monthly actual vs target · vs last year · Achievement % labels</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-semibold text-gray-500">Filter:</span>
          <MultiSelect options={availableProducts} selected={pfs} onChange={setPfs} placeholder="Products" icon="📦" />
          <MultiSelect options={centres} selected={cfs} onChange={setCfs} placeholder="Centres" icon="🏢" />
          {(pfs.length > 0 || cfs.length > 0) && (
            <button onClick={() => { setPfs([]); setCfs([]) }} className="text-xs text-blue-600 font-semibold hover:text-blue-700">Clear ×</button>
          )}
        </div>
      </div>
      <ResponsiveContainer width="100%" height={300}>
        <ComposedChart data={data} margin={{top:22,right:20,left:0,bottom:0}}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" vertical={false}/>
          <XAxis dataKey="month" tick={{fontSize:11,fill:'#9ca3af'}} axisLine={false} tickLine={false}/>
          <YAxis tickFormatter={v=>v>=1e7?`${(v/1e7).toFixed(0)}Cr`:v>=1e5?`${(v/1e5).toFixed(0)}L`:v} tick={{fontSize:10,fill:'#9ca3af'}} axisLine={false} tickLine={false} width={46}/>
          <Tooltip content={<Tip/>} cursor={{fill:'rgba(0,0,0,0.03)'}}/>
          <Bar dataKey="actual" maxBarSize={32} radius={[4,4,0,0]} label={<Lbl/>}>
            {data.map((d,i)=><Cell key={i} fill={d.isCur?'#2563eb':d.isFut?'#e5e7eb':'#93c5fd'} opacity={d.isFut?0.3:1}/>)}
          </Bar>
          <Bar dataKey="remainingTarget" maxBarSize={32} radius={[4,4,0,0]} fill="#dbeafe" opacity={0.5}/>
          <Line dataKey="prevAct" type="monotone" stroke="#d1d5db" strokeWidth={1.5} strokeDasharray="3 3" dot={false}/>
          <Line dataKey="target" type="monotone" stroke="#6366f1" strokeWidth={1.5} strokeDasharray="5 3" dot={false} activeDot={{r:4,fill:'#6366f1'}}/>
          <Line dataKey="expectedToDate" type="monotone" stroke="#f59e0b" strokeWidth={2} dot={{r:5,fill:'#f59e0b',stroke:'#fff',strokeWidth:2}}/>
        </ComposedChart>
      </ResponsiveContainer>
      <div className="flex items-center justify-center gap-5 mt-2 flex-wrap text-xs text-gray-500">
        {[['bg-blue-600','Current month'],['bg-blue-300','Past months'],['bg-blue-100 border border-blue-200','Remaining to target']].map(([c,l])=>(
          <span key={l} className="flex items-center gap-1.5"><span className={`w-3 h-3 rounded inline-block ${c}`}/><span>{l}</span></span>
        ))}
        <span className="flex items-center gap-1.5"><span style={{display:'inline-block',width:18,borderTop:'2px dashed #6366f1'}}/><span>Target</span></span>
        <span className="flex items-center gap-1.5"><span style={{display:'inline-block',width:18,borderTop:'2px dashed #d1d5db'}}/><span>Last Year</span></span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-amber-400 inline-block"/><span>Expected today</span></span>
      </div>
    </div>
  )
}

// ════════════════════════════════════════════════════════════════
// ── [NEW] TargetPlannerView ──
// ════════════════════════════════════════════════════════════════
function TargetPlannerView({ rawData, fy, month, targets, availableProducts = PRODUCTS, filterProducts = [], filterCentres = [] }) {
  const { classroomCats } = useConfig()
  const classroomCatsSet = useMemo(() => new Set(classroomCats || []), [classroomCats])
  const [goalMode, setGoalMode] = useState('percent')
  const [goalPctInput, setGoalPctInput] = useState('90')
  const [goalAmountInput, setGoalAmountInput] = useState('')
  const [asOfDayInput, setAsOfDayInput] = useState('')
  const [ft, setFt] = useState('All')

  const deDefault  = getDaysElapsed(month, fy)
  const dim = getDaysInMonth(month, fy)
  const asOfDayRaw = Number(asOfDayInput)
  const planDay = Number.isFinite(asOfDayRaw) && asOfDayInput !== '' ? Math.max(1, Math.min(dim, asOfDayRaw)) : dim
  const de = deDefault
  const rem = Math.max(0, planDay - de)
  const fyData = targets?.[fy]
  const centreTargets = fyData?.centres || {}

  useEffect(() => {
    try {
      const saved = localStorage.getItem('dailyMonitor.targetPlannerPrefs.v1')
      if (!saved) return
      const prefs = JSON.parse(saved)
      if (prefs?.goalMode === 'percent' || prefs?.goalMode === 'amount') setGoalMode(prefs.goalMode)
      if (prefs?.goalPctInput != null) setGoalPctInput(String(prefs.goalPctInput))
      if (prefs?.goalAmountInput != null) setGoalAmountInput(String(prefs.goalAmountInput))
      if (prefs?.asOfDayInput != null) setAsOfDayInput(String(prefs.asOfDayInput))
      if (prefs?.ft === 'All' || prefs?.ft === 'COCO' || prefs?.ft === 'FOFO') setFt(prefs.ft)
    } catch (_) {}
  }, [])

  useEffect(() => {
    localStorage.setItem('dailyMonitor.targetPlannerPrefs.v1', JSON.stringify({
      goalMode,
      goalPctInput,
      goalAmountInput,
      asOfDayInput,
      ft,
    }))
  }, [goalMode, goalPctInput, goalAmountInput, asOfDayInput, ft])

  const filteredRows = useMemo(() => {
    if (!rawData) return []
    return rawData.filter(r => {
      if (r.financialYear !== fy || r.monthLabel !== month || r.cocoFofo === 'Online') return false
      if (filterProducts.length > 0 && !filterProducts.includes(r.product)) return false
      if (filterCentres.length > 0 && !filterCentres.includes(r.centre)) return false
      if (ft !== 'All' && r.cocoFofo !== ft) return false
      return true
    })
  }, [rawData, fy, month, filterProducts, filterCentres, ft])

  const centreTypeMap = useMemo(() => {
    if (!rawData) return {}
    const map = {}
    rawData
      .filter(r => r.financialYear === fy && r.cocoFofo !== 'Online')
      .forEach(r => { map[r.centre] = r.cocoFofo })
    return map
  }, [rawData, fy])

  const plannerRows = useMemo(() => (
    filteredRows.filter(r => r.month instanceof Date && r.month.getDate() <= de)
  ), [filteredRows, de])

  const actuals = useMemo(() => buildActuals(plannerRows, classroomCatsSet), [plannerRows, classroomCatsSet])

  const getFilteredCentreMonthTarget = (centre) => {
    const products = centreTargets?.[centre]?.months?.[month]?.products || {}
    if (filterProducts.length === 0) {
      return Object.values(products).reduce((s, v) => s + (parseFloat(v) || 0), 0)
    }
    return filterProducts.reduce((s, p) => s + (parseFloat(products[p]) || 0), 0)
  }

  const totalTarget = useMemo(() => (
    Object.keys(centreTargets)
      .filter(c => filterCentres.length === 0 || filterCentres.includes(c))
      .filter(c => ft === 'All' || centreTypeMap[c] === ft)
      .reduce((s, c) => s + getFilteredCentreMonthTarget(c), 0)
  ), [centreTargets, filterCentres, month, ft, centreTypeMap, filterProducts])

  const totalActual = useMemo(() => (
    Object.values(actuals).reduce((s, v) => s + v.total, 0)
  ), [actuals])

  const avgRunRate = de > 0 ? totalActual / de : 0
  const goalPct = Math.max(0, Number(goalPctInput) || 0)
  const goalTarget = goalMode === 'amount' ? Math.max(0, Number(goalAmountInput) || 0) : (goalPct / 100) * totalTarget
  const goalRatio = totalTarget > 0 ? goalTarget / totalTarget : 0
  const stillNeeded = Math.max(0, goalTarget - totalActual)
  const reqPerDay = rem > 0 ? stillNeeded / rem : 0

  const feasibility = useMemo(() => {
    if (stillNeeded <= 0) return { label: '🟢 Achievable', cls: 'bg-emerald-100 text-emerald-700' }
    if (rem <= 0) return { label: '🔴 Deadline passed', cls: 'bg-red-100 text-red-600' }
    if (reqPerDay <= 1.2 * avgRunRate) return { label: '🟢 Achievable', cls: 'bg-emerald-100 text-emerald-700' }
    if (reqPerDay <= 2.0 * avgRunRate) return { label: '🟡 Stretch', cls: 'bg-amber-100 text-amber-700' }
    return { label: '🔴 Aggressive', cls: 'bg-red-100 text-red-600' }
  }, [stillNeeded, reqPerDay, avgRunRate, rem])

  const centres = useMemo(() => {
    const all = new Set([...Object.keys(centreTargets), ...Object.keys(actuals)])
    let list = [...all].sort()
    if (filterCentres.length > 0) list = list.filter(c => filterCentres.includes(c))
    if (ft !== 'All') list = list.filter(c => !centreTypeMap[c] || centreTypeMap[c] === ft)
    return list
  }, [centreTargets, actuals, filterCentres, ft, centreTypeMap])

  const rows = useMemo(() => (
    centres.map(centre => {
      const act = actuals[centre]?.total || 0
      const tgt = getFilteredCentreMonthTarget(centre)
      const cGoal = goalRatio * tgt
      const toHit = Math.max(0, cGoal - act)
      const cRunRate = de > 0 ? act / de : 0
      const cReqDay = rem > 0 && toHit > 0 ? toHit / rem : 0
      const cFeasibility =
        toHit <= 0 ? { label: '🟢 Achievable', cls: 'bg-emerald-100 text-emerald-700' } :
        cReqDay <= 1.2 * cRunRate ? { label: '🟢 Achievable', cls: 'bg-emerald-100 text-emerald-700' } :
        cReqDay <= 2.0 * cRunRate ? { label: '🟡 Stretch', cls: 'bg-amber-100 text-amber-700' } :
          { label: '🔴 Aggressive', cls: 'bg-red-100 text-red-600' }
      return { centre, act, tgt, toHit, cReqDay, cFeasibility }
    })
  ), [centres, actuals, centreTargets, month, goalRatio, de, rem])

  const dailyData = useMemo(() => {
    const byDay = {}
    plannerRows.forEach(r => {
      if (r.month instanceof Date) {
        const d = r.month.getDate()
        byDay[d] = (byDay[d] || 0) + r.revenue
      }
    })
    let cumActual = 0
    return Array.from({ length: dim }, (_, i) => {
      const day = i + 1
      cumActual += byDay[day] || 0
      const reqLine = day <= planDay ? (day / planDay) * goalTarget : goalTarget
      return {
        day,
        actual: day <= de ? cumActual : null,
        required: reqLine,
        projected: day > de ? totalActual + avgRunRate * (day - de) : null,
      }
    })
  }, [plannerRows, dim, de, goalTarget, avgRunRate, totalActual, planDay])

  return (
    <div className="space-y-4">
      <div className="bg-gradient-to-br from-slate-50 via-white to-blue-50/40 rounded-2xl border border-gray-100 shadow-sm px-5 py-4 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-1 flex-wrap">
          {['All', 'COCO', 'FOFO'].map(t => (
            <button
              key={t}
              onClick={() => setFt(t)}
              className={`text-xs font-semibold px-2.5 py-1 rounded-lg border transition-colors ${ft === t ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300'}`}
            >
              {t}
            </button>
          ))}
          </div>
          <p className="text-xs text-gray-500 bg-white/80 border border-gray-100 rounded-lg px-2.5 py-1">Actuals till day <span className="font-semibold text-gray-700">{de}</span> · goal deadline day <span className="font-semibold text-gray-700">{planDay}</span></p>
        </div>
        <div className="w-full md:max-w-[900px] flex flex-col md:flex-row md:justify-between md:items-end gap-6">
          <div className="w-full md:w-[280px] flex flex-col">
            <label className="text-sm font-semibold text-gray-700">Goal setup</label>
            <div className="flex items-center gap-2 mt-2">
              <button
                onClick={() => setGoalMode('percent')}
                className={`text-xs font-semibold px-3 py-1.5 rounded-lg border transition-colors ${goalMode === 'percent' ? 'bg-blue-600 text-white border-blue-600 shadow-sm' : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300'}`}
              >
                By %
              </button>
              <button
                onClick={() => setGoalMode('amount')}
                className={`text-xs font-semibold px-3 py-1.5 rounded-lg border transition-colors ${goalMode === 'amount' ? 'bg-blue-600 text-white border-blue-600 shadow-sm' : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300'}`}
              >
                By Amount
              </button>
            </div>
            {goalMode === 'percent' ? (
              <div className="mt-2 md:mt-auto">
                <label className="text-xs text-gray-500">I want to achieve (%) of monthly target</label>
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  value={goalPctInput}
                  onChange={e => setGoalPctInput(e.target.value)}
                  className="w-full md:w-[280px] h-[42px] mt-1 text-sm border border-gray-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>
            ) : (
              <div className="mt-2 md:mt-auto">
                <label className="text-xs text-gray-500">I want to achieve target amount</label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={goalAmountInput}
                  onChange={e => setGoalAmountInput(e.target.value)}
                  className="w-full md:w-[280px] h-[42px] mt-1 text-sm border border-gray-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>
            )}
          </div>
          <div className="w-full md:w-[280px] flex flex-col">
            <label className="text-sm font-semibold text-gray-700">Deadline day</label>
            <div className="mt-2 md:mt-auto">
              <input
                type="number"
                min="1"
                max={dim}
                step="1"
                value={asOfDayInput}
                onChange={e => setAsOfDayInput(e.target.value)}
                placeholder={`${dim}`}
                className="w-full md:w-[280px] h-[42px] text-sm border border-gray-200 rounded-xl px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
              <p className="text-[11px] text-gray-400 mt-1 text-left">Blank = month end ({dim})</p>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm px-4 py-3 min-h-[108px] flex flex-col justify-between">
          <p className="text-xs text-gray-400 font-medium mb-1">Monthly Target</p>
          <p className="text-lg font-bold text-gray-800">{fmtR(totalTarget)}</p>
        </div>
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm px-4 py-3 min-h-[108px] flex flex-col justify-between">
          <p className="text-xs text-gray-400 font-medium mb-1">Goal Set</p>
          <p className="text-lg font-bold text-indigo-700">{fmtR(goalTarget)}</p>
          <p className="text-xs font-semibold mt-0.5 text-gray-500">{goalMode === 'percent' ? `${goalPct.toFixed(1)}% of target` : `${totalTarget > 0 ? ((goalTarget / totalTarget) * 100).toFixed(1) : '0.0'}% of target`}</p>
        </div>
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm px-4 py-3 min-h-[108px] flex flex-col justify-between">
          <p className="text-xs text-gray-400 font-medium mb-1">Already Achieved</p>
          <p className="text-lg font-bold text-blue-700">{fmtR(totalActual)}</p>
          <p className="text-xs font-semibold mt-0.5 text-gray-500">{totalTarget > 0 ? `${((totalActual / totalTarget) * 100).toFixed(1)}% of target` : '—'}</p>
        </div>
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm px-4 py-3 min-h-[108px] flex flex-col justify-between">
          <p className="text-xs text-gray-400 font-medium mb-1">Still Needed</p>
          <p className="text-lg font-bold text-amber-700">{fmtR(stillNeeded)}</p>
          <p className="text-xs font-semibold mt-0.5 text-emerald-600">{stillNeeded <= 0 ? '✓ Goal met' : (goalMode === 'percent' ? `For ${goalPct.toFixed(1)}% goal` : 'For goal set')}</p>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-100 shadow-sm px-4 py-3 min-h-[108px] flex flex-col justify-between">
          <p className="text-xs text-gray-400 font-medium mb-1">Required Per Day</p>
          <p className="text-lg font-bold text-gray-800">{rem > 0 || stillNeeded <= 0 ? fmtR(reqPerDay) : '—'}</p>
          <span className={`inline-flex w-fit mt-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${feasibility.cls}`}>{feasibility.label}</span>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
        <h3 className="text-sm font-bold text-gray-800 mb-2">Cumulative Path ({month} · {fy})</h3>
        <ResponsiveContainer width="100%" height={280}>
          <LineChart data={dailyData} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" vertical={false} />
            <XAxis dataKey="day" label={{ value: 'Day', position: 'insideBottom', offset: -5 }} tick={{ fontSize: 11, fill: '#9ca3af' }} />
            <YAxis tickFormatter={v => fmtR(v)} tick={{ fontSize: 10, fill: '#9ca3af' }} width={60} />
            <Tooltip formatter={(v) => fmtR(v)} />
            <Legend />
            <Line type="monotone" dataKey="actual" name="Actual (to date)" stroke="#2563eb" strokeWidth={2} dot={false} connectNulls={false} />
            <Line type="monotone" dataKey="required" name={goalMode === 'percent' ? `Required for ${goalPct.toFixed(1)}% goal` : 'Required for goal set'} stroke="#9ca3af" strokeWidth={2} strokeDasharray="4 4" dot={false} />
            <Line type="monotone" dataKey="projected" name="Projected (current rate)" stroke="#16a34a" strokeWidth={2} strokeDasharray="4 4" dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100">
          <h3 className="text-sm font-bold text-gray-800">Centre Plan</h3>
          <p className="text-xs text-gray-400 mt-0.5">Centre-wise target plan in {month}</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="text-left px-4 py-3 text-gray-500 font-semibold min-w-[170px]">Centre</th>
                <th className="text-right px-3 py-3 text-gray-500 font-semibold">Target</th>
                <th className="text-right px-3 py-3 text-gray-500 font-semibold">Actual</th>
                <th className="text-right px-3 py-3 text-gray-500 font-semibold">To Hit Goal</th>
                <th className="text-right px-3 py-3 text-gray-500 font-semibold">Req/Day</th>
                <th className="text-center px-3 py-3 text-gray-500 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {rows.map(r => (
                <tr key={r.centre} className="hover:bg-blue-50/10">
                  <td className="px-4 py-2.5 font-semibold text-gray-800">{r.centre}</td>
                  <td className="px-3 py-2.5 text-right text-gray-600">{fmtR(r.tgt)}</td>
                  <td className="px-3 py-2.5 text-right font-bold text-blue-700">{fmtR(r.act)}</td>
                  <td className="px-3 py-2.5 text-right font-semibold text-amber-700">{fmtR(r.toHit)}</td>
                  <td className="px-3 py-2.5 text-right text-gray-700">{fmtR(r.cReqDay)}</td>
                  <td className="px-3 py-2.5 text-center">
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${r.cFeasibility.cls}`}>{r.cFeasibility.label}</span>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-gray-400">No centres match current filters</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

// ════════════════════════════════════════════════════════════════
// MAIN PAGE
// ════════════════════════════════════════════════════════════════
export default function DailyMonitorPage() {
  // ── Config first (hook ordering rule) ────────────────────────
  const config     = useConfig()
  const { classroomCats } = useConfig()
  const classroomCatsSet = useMemo(() => new Set(classroomCats || []), [classroomCats])
  const cityGroups = config?.cityGroups    || CITY_GROUPS
  const fyOptions  = config?.financialYears || FY_OPTIONS

  // ── Default FY = currentFY from config, synced when config loads ──
  const todayMon = new Date().toLocaleDateString('en-US', { month: 'short' })

  const { allowedCentres } = useAuth()

  const [view,    setView]    = useState('tracker')
  const [grouped, setGrouped] = useState(false)
  const [fy,      setFY]      = useState(config.currentFY || 'FY 25 - 26')
  const [month,   setMonth]   = useState(FY_MONTHS.includes(todayMon) ? todayMon : 'Apr')

  // Once config loads, update fy to the actual current FY (date-based in ConfigContext).
  useEffect(() => {
    if (config?.currentFY) setFY(config.currentFY)
  }, [config?.currentFY])

  // Tracker filters — shared across tracker tab (persists across tab switches)
  const [filterProducts, setFilterProducts] = useState([])
  const [filterCentres,  setFilterCentres]  = useState([])
  const [filterMode,     setFilterMode]     = useState('All')
  // Global day filter — filters rawData to specific day-of-month numbers across all views
  const [filterDays, setFilterDays] = useState([])

  // Fetch targets from Supabase
  const [targets,  setTargets]  = useState(null)
  const [tLoading, setTLoading] = useState(true)
  const [tError,   setTError]   = useState(null)
  useEffect(() => {
    fetchAllTargets()
      .then(data => { setTargets(data); setTError(null) })
      .catch(err  => { setTError(err.message); setTargets({}) })
      .finally(() => setTLoading(false))
  }, [])

  const { rawData, loading } = useSheetData({ fy, classroomType: 'All' })
  const isLoading = loading || tLoading

  // RBAC: filter targets to only show centres the current user can access.
  // When allowedCentres is empty the user has full access — no filtering needed.
  const rbacTargets = useMemo(() => {
    if (!targets || !allowedCentres?.length) return targets
    const filtered = {}
    Object.entries(targets).forEach(([fyKey, fyData]) => {
      const centresFiltered = {}
      Object.entries(fyData?.centres || {}).forEach(([centre, data]) => {
        if (allowedCentres.includes(centre)) centresFiltered[centre] = data
      })
      filtered[fyKey] = { ...fyData, centres: centresFiltered }
    })
    return filtered
  }, [targets, allowedCentres])

  // Day filter options — 1…N days in the selected month
  const dayOptions = useMemo(() => {
    const dim = getDaysInMonth(month, fy)
    return Array.from({ length: dim }, (_, i) => String(i + 1))
  }, [month, fy])

  // Pre-filter rawData by selected day-of-month numbers (empty = all days)
  const filteredByDays = useMemo(() => {
    if (!rawData) return rawData
    let rows = rawData
    if (filterMode !== 'All') {
      rows = rows.filter(r => r.mode === filterMode)
    }
    if (filterDays.length === 0) return rows
    return rows.filter(r => r.month instanceof Date && filterDays.includes(String(r.month.getDate())))
  }, [rawData, filterDays, filterMode])

  // ── [MODIFIED] VIEWS array ──
  const VIEWS = [
    { id: 'tracker', icon: '📋', label: 'Daily Tracker'           },
    { id: 'matrix',  icon: '🗓️', label: 'Performance Matrix'      },
    { id: 'pacing',  icon: '📈', label: 'Pacing Chart'            },
    { id: 'overall', icon: '🎯', label: 'Target Planner'            },
  ]

  // Available centres for the filter dropdown (populated once data loads)
  const availableCentres = useMemo(() => {
    const fromData = rawData
      ? [...new Set(rawData.filter(r => r.financialYear === fy && r.cocoFofo !== 'Online').map(r => r.centre).filter(Boolean))]
      : []
    const fromConfig = config?.centres || []
    return [...new Set([...fromConfig, ...fromData])].sort()
  }, [rawData, fy, config?.centres])

  // Available products derived from rawData (offline rows only)
  const availableProducts = useMemo(() => {
    if (!rawData) return PRODUCTS
    const ps = [...new Set(rawData.filter(r => r.cocoFofo !== 'Online').map(r => r.product).filter(Boolean))].sort()
    return ps.length ? ps : PRODUCTS
  }, [rawData])

  const hasFilters = filterProducts.length > 0 || filterCentres.length > 0 || filterMode !== 'All'

  return (
    <div className="p-3 md:p-5">
      {/* ── Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-4">
        <div>
          <h2 className="text-base font-bold text-gray-800">Daily Monitor</h2>
          <p className="text-xs text-gray-400 mt-0.5">
            Data as of <strong className="text-gray-600">{getDataAsOf()}</strong>
            {' · '}Day <strong className="text-gray-600">{getDaysElapsed(month, fy)}</strong> of <strong className="text-gray-600">{getDaysInMonth(month, fy)}</strong> in {month}
            {tLoading ? <span className="ml-2 text-amber-500">· Loading targets…</span>
              : tError ? <span className="ml-2 text-red-500">· ⚠ Target load failed</span>
              : <span className="ml-2 text-emerald-600">· ✓ Targets loaded</span>}
          </p>
        </div>
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2">
          <select value={fy} onChange={e => setFY(e.target.value)}
            className="text-xs border border-gray-200 rounded-lg px-3 py-1.5 bg-white text-gray-700 font-semibold">
            {fyOptions.map(f => <option key={f} value={f}>{f}</option>)}
          </select>
          {/* Month pills — scrollable on mobile */}
          <div className="flex bg-gray-100 rounded-lg p-0.5 gap-0.5 overflow-x-auto max-w-full">
            {FY_MONTHS.map(m => (
              <button key={m} onClick={() => setMonth(m)}
                className={`px-2 py-1 text-xs font-semibold rounded-md transition-all flex-shrink-0 ${month === m ? 'bg-white text-gray-800 shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}>
                {m}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── View tabs + group toggle ── */}
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        {VIEWS.map(v => (
          <button key={v.id} onClick={() => setView(v.id)}
            className={`flex items-center gap-2 px-3 md:px-4 py-2 rounded-xl text-xs font-semibold border transition-all
              ${view === v.id ? 'bg-blue-600 text-white border-blue-600 shadow-sm' : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300'}`}>
            {v.icon} <span className="hidden sm:inline">{v.label}</span>
          </button>
        ))}
        {view === 'tracker' && (
          <button onClick={() => setGrouped(g => !g)}
            className={`flex items-center gap-2 px-3 md:px-4 py-2 rounded-xl text-xs font-semibold border transition-all ml-auto
              ${grouped ? 'bg-slate-700 text-white border-slate-700' : 'bg-white text-gray-500 border-gray-200'}`}>
            🏙️ <span className="hidden sm:inline">{grouped ? 'Ungroup Cities' : 'Group by City'}</span>
          </button>
        )}
      </div>

      {/* ── Unified filter bar (all tabs) ── */}
      <div className="flex items-center gap-3 flex-wrap bg-white border border-gray-100 rounded-xl px-4 py-2.5 shadow-sm mb-3">
        <span className="text-xs font-semibold text-gray-500">Filter:</span>

        {/* Day filter — tracker tab only (day slicing makes no sense for monthly views) */}
        {view === 'tracker' && (
          <MultiSelect options={dayOptions} selected={filterDays} onChange={setFilterDays} placeholder="Days" icon="📅" />
        )}

        {/* Product + Centre filters — all tabs except pacing (pacing has its own product selector) */}
        {view !== 'pacing' && (
          <>
            <MultiSelect options={availableProducts} selected={filterProducts} onChange={setFilterProducts} placeholder="Products" icon="📦" />
            <MultiSelect options={availableCentres}  selected={filterCentres}  onChange={setFilterCentres}  placeholder="Centres"  icon="🏢" />
          </>
        )}

        {/* Mode filter */}
        <div className="flex border border-gray-200 rounded-lg overflow-hidden">
          {['All', ...(config?.modes || ['Hybrid','Online','Offline'])].map(m => (
            <button key={m} onClick={() => setFilterMode(m)}
              className={`px-2.5 py-1 text-xs font-medium transition-colors
                ${filterMode === m
                  ? 'bg-purple-600 text-white'
                  : 'text-gray-500 hover:bg-gray-50'}`}>
              {m}
            </button>
          ))}
        </div>

        {/* Clear all */}
        {(filterDays.length > 0 || hasFilters) && (
          <button
            onClick={() => { setFilterDays([]); setFilterProducts([]); setFilterCentres([]); setFilterMode('All') }}
            className="text-xs text-blue-600 font-semibold hover:text-blue-700 transition-colors">
            Clear all ×
          </button>
        )}
      </div>

      {/* ── Content ── */}
      {isLoading ? (
        <div className="flex items-center justify-center py-24">
          <div className="text-center">
            <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3"/>
            <p className="text-sm text-gray-500">{tLoading ? 'Loading targets…' : 'Loading sales data…'}</p>
          </div>
        </div>
      ) : (
        <>
          {view === 'tracker' && (
            <TrackerView
              rawData={filteredByDays} fy={fy} month={month} targets={rbacTargets}
              grouped={grouped} cityGroups={cityGroups}
              filterProducts={filterProducts} filterCentres={filterCentres}
              availableProducts={availableProducts}
            />
          )}
          {view === 'matrix'  && <MatrixView  rawData={filteredByDays} fy={fy} selectedMonth={month} targets={rbacTargets} availableProducts={availableProducts}/>}
          {view === 'pacing'  && <PacingView  rawData={filteredByDays} fy={fy} selectedMonth={month} targets={rbacTargets} availableProducts={availableProducts}/>}
          {/* ── [MODIFIED] render call ── */}
          {view === 'overall' && <TargetPlannerView rawData={filteredByDays} fy={fy} month={month} targets={rbacTargets} availableProducts={availableProducts} filterProducts={filterProducts} filterCentres={filterCentres}/>}
        </>
      )}
    </div>
  )
}
