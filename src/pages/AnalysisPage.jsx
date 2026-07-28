import React, { useState, useMemo, useEffect, useRef } from 'react'
import {
  LineChart, Line, BarChart, Bar, ComposedChart,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  Cell, ReferenceLine, Legend, ScatterChart, Scatter, ZAxis
} from 'recharts'
import { useSalesData as useSheetData } from '../hooks/useSalesData'
import { formatRevenue, formatARPU, FY_MONTHS } from '../utils/formatters'
import { useConfig } from '../context/ConfigContext'
import { getCohortInfo } from '../utils/cohortUtils'
import VariantTracker from '../components/VariantTracker'
const ComparisonTab = React.lazy(() => import('./admin/ComparisonTab'))

// ── Constants ─────────────────────────────────────────────────────────────

// ── Error boundary — catches any render crash and shows message instead of blank ──
class ErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null } }
  static getDerivedStateFromError(e) { return { error: e } }
  componentDidCatch(e, info) { console.error('[AnalysisPage crash]', e, info) }
  render() {
    if (this.state.error) return (
      <div className="p-8 flex items-center justify-center min-h-96">
        <div className="text-center max-w-md">
          <p className="text-4xl mb-3">⚠️</p>
          <p className="text-sm font-semibold text-gray-700 mb-2">Analysis page encountered an error</p>
          <p className="text-xs text-red-500 bg-red-50 rounded-lg px-3 py-2 mb-4 text-left font-mono">{this.state.error.message}</p>
          <button onClick={() => this.setState({ error: null })}
            className="text-xs bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700">
            Try Again
          </button>
        </div>
      </div>
    )
    return this.props.children
  }
}

const PROD_COLOR  = {
  'Product A':'#2563eb','Product B':'#7c3aed','Product C':'#0891b2','Product D':'#d97706',
  'Product A Online':'#1d4ed8','Product B Online':'#6d28d9','Product C Online':'#0e7490',
  'PA-AT':'#059669','Product E':'#ea580c','Product F':'#dc2626','Product G':'#0284c7',
}
const PROD_BG     = {
  'Product A':'bg-blue-50 text-blue-700','Product B':'bg-purple-50 text-purple-700',
  'Product C':'bg-cyan-50 text-cyan-700','Product D':'bg-amber-50 text-amber-700',
}
const PROD_DOT    = {
  'Product A':'bg-blue-500','Product B':'bg-purple-500','Product C':'bg-cyan-500','Product D':'bg-amber-500',
}
// Fallback colors for dynamic products
const FALLBACK_COLORS = ['#6366f1','#ec4899','#14b8a6','#f59e0b','#10b981','#ef4444','#8b5cf6']
function getProdColor(p, idx=0) { return PROD_COLOR[p] || FALLBACK_COLORS[idx % FALLBACK_COLORS.length] }
const TYPE_BADGE  = { COCO:'bg-indigo-50 text-indigo-600 border border-indigo-100', FOFO:'bg-orange-50 text-orange-600 border border-orange-100' }

const QUARTER_MONTHS = {
  Q1: ['Apr','May','Jun'],
  Q2: ['Jul','Aug','Sep'],
  Q3: ['Oct','Nov','Dec'],
  Q4: ['Jan','Feb','Mar']
}
const FY_ALL_MONTHS = ['Apr','May','Jun','Jul',
  'Aug','Sep','Oct','Nov','Dec','Jan','Feb','Mar']
const PRODUCT_SHORT = {
  'Product A':'A', 'Product B':'B',
  'Product C':'C', 'Product D':'D',
  'Product E':'E',
  'Product F':'F',
  'Product A — Alumni Track':'PA-AT',
  'Product G':'G'
}

const FY_COLORS = {
  '24-25': '#e2e8f0',
  '25-26': '#93c5fd',
  '26-27': '#2563eb',
}
const getFYColor = (fy) =>
  FY_COLORS[fy.replace('FY ', '').replace(' - ', '-')] || '#6b7280'

const fmtR   = v => formatRevenue(v, true)
const fmtPct = (v, d = 1) => v != null ? `${v >= 0 ? '+' : ''}${v.toFixed(d)}%` : '—'
const fmtN   = v => v ? v.toLocaleString('en-IN') : '—'

function pctGrowth(curr, prev) {
  if (!prev || prev === 0) return null
  return ((curr - prev) / prev) * 100
}

function GrowthBadge({ curr, prev, size = 'sm' }) {
  const g = pctGrowth(curr, prev)
  if (g === null) return <span className="text-gray-300 text-xs">—</span>
  const cls = g >= 0 ? 'text-emerald-600' : 'text-red-500'
  return <span className={`${size === 'lg' ? 'text-sm' : 'text-xs'} font-bold ${cls}`}>{fmtPct(g)}</span>
}

function SectionHeader({ title, subtitle, children }) {
  return (
    <div className="flex items-start justify-between mb-4">
      <div>
        <h2 className="text-sm font-bold text-gray-800">{title}</h2>
        {subtitle && <p className="text-xs text-gray-400 mt-0.5">{subtitle}</p>}
      </div>
      {children}
    </div>
  )
}

// ── Shared filter pill ────────────────────────────────────────────────────
function Pill({ label, active, onClick }) {
  return (
    <button onClick={onClick}
      className={`px-3 py-1 rounded-full text-xs font-semibold transition-all ${active ? 'bg-blue-600 text-white shadow-sm' : 'bg-gray-100 text-gray-500 hover:bg-gray-200 hover:text-gray-700'}`}>
      {label}
    </button>
  )
}

function PerformanceAnalyzer({ rawData, fy, globalFiltered, selProducts, selType, selQuarters, selMonths, selCentres, selCategories }) {
  const config = useConfig()
  const { classroomCats } = useConfig()
  const classroomCatsSet = useMemo(() => new Set((classroomCats || []).map(c => c.trim().toLowerCase())), [classroomCats])

  const prevFY = useMemo(() => {
    const m = fy?.match(/FY (\d{2}) - (\d{2})/)
    if (!m) return null
    return `FY ${parseInt(m[1])-1} - ${parseInt(m[2])-1}`
  }, [fy])

  // Helper to apply current filters to arbitrary FY data
  const filterDataByFY = (rows, targetFY) => {
    if (!rows) return []
    let res = rows.filter(r => r.financialYear === targetFY)
    if (selProducts.length > 0) res = res.filter(r => selProducts.includes(r.product))
    if (selType !== 'All') res = res.filter(r => r.cocoFofo === selType)
    if (selQuarters.length > 0) {
      const qMonths = selQuarters.flatMap(q => QUARTER_MONTHS[q] || [])
      res = res.filter(r => qMonths.includes(r.monthLabel))
    }
    if (selMonths.length > 0) res = res.filter(r => selMonths.includes(r.monthLabel))
    if (selCentres.length > 0) res = res.filter(r => selCentres.includes(r.centre))
    if (selCategories.length > 0) res = res.filter(r => selCategories.includes(r.category))
    return res
  }

  const cyRows = useMemo(() => filterDataByFY(rawData, fy), [rawData, fy, selProducts, selType, selQuarters, selMonths, selCentres, selCategories])
  const pyRows = useMemo(() => filterDataByFY(rawData, prevFY), [rawData, prevFY, selProducts, selType, selQuarters, selMonths, selCentres, selCategories])

  const totalCYRevenue = useMemo(() => cyRows.reduce((sum, r) => sum + (r.revenue || 0), 0), [cyRows])
  const totalPYRevenue = useMemo(() => pyRows.reduce((sum, r) => sum + (r.revenue || 0), 0), [pyRows])
  const netYoYChange = totalCYRevenue - totalPYRevenue

  // 1. Chart A: Revenue Growth Waterfall (attribution analysis)
  const waterfallData = useMemo(() => {
    if (!rawData) return []
    const currOfflineCentres = new Set(rawData.filter(r => r.financialYear === fy && r.cocoFofo !== 'Online').map(r => r.centre).filter(Boolean))
    const prevOfflineCentres = new Set(rawData.filter(r => r.financialYear === prevFY && r.cocoFofo !== 'Online').map(r => r.centre).filter(Boolean))

    const sameStoreSet = new Set([...currOfflineCentres].filter(c => prevOfflineCentres.has(c)))
    const newCentresSet = new Set([...currOfflineCentres].filter(c => !prevOfflineCentres.has(c)))
    const lostCentresSet = new Set([...prevOfflineCentres].filter(c => !currOfflineCentres.has(c)))

    const ssCY = cyRows.filter(r => r.cocoFofo !== 'Online' && sameStoreSet.has(r.centre)).reduce((sum, r) => sum + (r.revenue || 0), 0)
    const ssPY = pyRows.filter(r => r.cocoFofo !== 'Online' && sameStoreSet.has(r.centre)).reduce((sum, r) => sum + (r.revenue || 0), 0)
    const sameStoreChange = ssCY - ssPY

    const newCentresChange = cyRows.filter(r => r.cocoFofo !== 'Online' && newCentresSet.has(r.centre)).reduce((sum, r) => sum + (r.revenue || 0), 0)
    const lostCentresChange = -pyRows.filter(r => r.cocoFofo !== 'Online' && lostCentresSet.has(r.centre)).reduce((sum, r) => sum + (r.revenue || 0), 0)

    const onlineCY = cyRows.filter(r => r.cocoFofo === 'Online').reduce((sum, r) => sum + (r.revenue || 0), 0)
    const onlinePY = pyRows.filter(r => r.cocoFofo === 'Online').reduce((sum, r) => sum + (r.revenue || 0), 0)
    const onlineChange = onlineCY - onlinePY

    return [
      { name: 'Same-Store Growth', value: sameStoreChange, color: '#2563eb' },
      { name: 'New Centres', value: newCentresChange, color: '#10b981' },
      { name: 'Lost Centres', value: lostCentresChange, color: '#ef4444' },
      { name: 'Online Growth', value: onlineChange, color: '#8b5cf6' }
    ]
  }, [rawData, fy, prevFY, cyRows, pyRows])

  // 2. Chart B: Centre Classification Matrix (Scatter Plot)
  const centrePoints = useMemo(() => {
    const offlineRows = cyRows.filter(r => r.cocoFofo !== 'Online')
    const grouped = {}
    offlineRows.forEach(r => {
      const c = r.centre
      if (!c) return
      if (!grouped[c]) grouped[c] = { centre: c, revenue: 0, admissions: 0 }
      grouped[c].revenue += Number(r.revenue) || 0
      if (classroomCatsSet.has((r.category || '').trim().toLowerCase())) {
        grouped[c].admissions += Number(r.count) || 0
      }
    })

    return Object.values(grouped)
      .filter(c => c.admissions > 0)
      .map(c => ({
        ...c,
        arpu: Math.round(c.revenue / c.admissions)
      }))
  }, [cyRows, classroomCatsSet])

  const medians = useMemo(() => {
    if (centrePoints.length === 0) return { adms: 0, arpu: 0 }
    const sortedAdms = [...centrePoints].map(c => c.admissions).sort((a, b) => a - b)
    const sortedArpus = [...centrePoints].map(c => c.arpu).sort((a, b) => a - b)
    return {
      adms: sortedAdms[Math.floor(sortedAdms.length / 2)] || 0,
      arpu: sortedArpus[Math.floor(sortedArpus.length / 2)] || 0
    }
  }, [centrePoints])

  const categorizedCentres = useMemo(() => {
    return centrePoints.map(c => {
      let quad = 'Watch 👀'
      if (c.admissions >= medians.adms && c.arpu >= medians.arpu) quad = 'Stars ⭐'
      else if (c.admissions >= medians.adms && c.arpu < medians.arpu) quad = 'Pricing Opportunity 💰'
      else if (c.admissions < medians.adms && c.arpu >= medians.arpu) quad = 'Marketing Boost 📢'
      return { ...c, quadrant: quad }
    })
  }, [centrePoints, medians])

  // 3. Chart C: Product Growth-Share Matrix Table
  const productMatrix = useMemo(() => {
    if (!rawData) return []
    const prods = config?.products || []
    return prods.map(prod => {
      const prodCYRows = cyRows.filter(r => r.product === prod)
      const prodPYRows = pyRows.filter(r => r.product === prod)
      const revCY = prodCYRows.reduce((sum, r) => sum + (r.revenue || 0), 0)
      const revPY = prodPYRows.reduce((sum, r) => sum + (r.revenue || 0), 0)
      
      const share = totalCYRevenue > 0 ? (revCY / totalCYRevenue * 100) : 0
      const growth = revPY > 0 ? ((revCY - revPY) / revPY * 100) : 0

      let cls = 'Dogs 🐕'
      if (growth > 15 && share > 20) cls = 'Stars ⭐'
      else if (growth <= 15 && share > 20) cls = 'Cash Cows 🐄'
      else if (growth > 15 && share <= 20) cls = 'Question Marks ❓'

      return {
        product: prod,
        revCY,
        revPY,
        growth,
        share,
        classification: cls
      }
    }).sort((a, b) => b.revCY - a.revCY)
  }, [rawData, cyRows, pyRows, totalCYRevenue, config?.products])

  const fmtR = v => formatRevenue(v, true)
  const fmtN = v => v ? v.toLocaleString('en-IN') : '—'

  return (
    <div className="space-y-6">
      
      {/* Upper Grid: Waterfall + Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        
        {/* Waterfall Chart Card */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
          <SectionHeader
            title="YoY Growth Drivers"
            subtitle={`Attribution of revenue change: ${prevFY?.replace('FY ','')} → ${fy.replace('FY ','')}`}
          />
          
          <div className="mb-4 flex items-center justify-between text-xs border-b border-gray-50 pb-2">
            <span className="text-gray-400">Net Revenue Change</span>
            <span className={`font-bold ${netYoYChange >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
              {netYoYChange >= 0 ? '▲ +' : '▼ '}{fmtR(Math.abs(netYoYChange))} ({totalPYRevenue > 0 ? ((netYoYChange / totalPYRevenue)*100).toFixed(1) : 0}%)
            </span>
          </div>

          <ResponsiveContainer width="100%" height={220}>
            <BarChart
              data={waterfallData}
              layout="vertical"
              margin={{ top: 5, right: 15, left: 10, bottom: 5 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#f8fafc" horizontal={false} />
              <XAxis type="number" tick={{ fontSize:10, fill:'#94a3b8' }} tickFormatter={v => v>=1e7?`${(v/1e7).toFixed(0)}Cr`:v>=1e5?`${(v/1e5).toFixed(0)}L`:v} axisLine={false} tickLine={false} />
              <YAxis dataKey="name" type="category" tick={{ fontSize:11, fill:'#64748b', fontWeight:500 }} axisLine={false} tickLine={false} width={120} />
              <Tooltip
                formatter={(value) => [fmtR(value), 'YoY Change']}
                contentStyle={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '8px', fontSize: '12px' }}
              />
              <Bar dataKey="value" maxBarSize={20} radius={[0, 4, 4, 0]}>
                {waterfallData.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2 pt-3 border-t border-gray-50 text-center">
            {waterfallData.map(d => (
              <div key={d.name} className="text-[10px]">
                <div className="font-semibold text-gray-500 truncate">{d.name}</div>
                <div className="font-bold text-gray-800 mt-0.5" style={{ color: d.color }}>{fmtR(d.value)}</div>
                <div className="text-[9px] text-gray-400">
                  {totalPYRevenue > 0 ? (d.value >= 0 ? '+' : '') + (d.value / totalPYRevenue * 100).toFixed(1) + ' pts' : '—'}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Scatter Plot Card */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
          <SectionHeader
            title="Centre Performance Classification"
            subtitle={`Offline Centres plotted by Admissions volume and ARPU (Median lines: ${medians.adms} adms, ${formatARPU(medians.arpu)})`}
          />

          {centrePoints.length === 0 ? (
            <div className="flex items-center justify-center h-52 text-xs text-gray-400">No offline data available for the current selection</div>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <ScatterChart margin={{ top: 10, right: 15, bottom: 5, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis type="number" dataKey="admissions" name="Admissions" tick={{ fontSize:10, fill:'#94a3b8' }} axisLine={false} tickLine={false} label={{ value: 'Admissions Volume', position: 'bottom', offset: -5, fontSize: 10, fill: '#94a3b8' }} />
                <YAxis type="number" dataKey="arpu" name="ARPU" tickFormatter={v => v>=1e5?`${(v/1e5).toFixed(1)}L`:v} tick={{ fontSize:10, fill:'#94a3b8' }} axisLine={false} tickLine={false} width={45} label={{ value: 'ARPU (₹)', angle: -90, position: 'insideLeft', offset: 10, fontSize: 10, fill: '#94a3b8' }} />
                <ZAxis range={[60, 60]} />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3' }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null
                    const p = payload[0].payload
                    return (
                      <div className="bg-white border border-gray-200 rounded-xl shadow-xl p-3 text-xs">
                        <p className="font-bold text-gray-800 mb-1">{p.centre}</p>
                        <p className="text-gray-500">Admissions: <span className="font-semibold text-gray-800">{fmtN(p.admissions)}</span></p>
                        <p className="text-gray-500">ARPU: <span className="font-semibold text-gray-800">{formatARPU(p.arpu)}</span></p>
                        <p className="text-gray-500">Revenue: <span className="font-semibold text-gray-800">{fmtR(p.revenue)}</span></p>
                        <span className="inline-block mt-1.5 px-2 py-0.5 bg-blue-50 text-blue-700 font-bold rounded text-[9px]">{p.quadrant}</span>
                      </div>
                    )
                  }}
                />
                <ReferenceLine x={medians.adms} stroke="#cbd5e1" strokeWidth={1.5} strokeDasharray="3 3" />
                <ReferenceLine y={medians.arpu} stroke="#cbd5e1" strokeWidth={1.5} strokeDasharray="3 3" />
                <Scatter name="Centres" data={categorizedCentres} fill="#2563eb">
                  {categorizedCentres.map((entry, index) => {
                    let color = '#6b7280' // default Watch
                    if (entry.quadrant === 'Stars ⭐') color = '#2563eb'
                    else if (entry.quadrant === 'Pricing Opportunity 💰') color = '#d97706'
                    else if (entry.quadrant === 'Marketing Boost 📢') color = '#10b981'
                    return <Cell key={`cell-${index}`} fill={color} />
                  })}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          )}

          <div className="flex justify-center gap-4 mt-2 pt-2 border-t border-gray-50 text-[9px] font-bold text-gray-500">
            <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-blue-600 inline-block"/>Stars</span>
            <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block"/>Marketing Boost</span>
            <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-amber-600 inline-block"/>Pricing Opportunity</span>
            <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-gray-500 inline-block"/>Watch</span>
          </div>
        </div>

      </div>

      {/* Product Growth-Share Matrix Table */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100">
          <p className="text-xs font-bold text-gray-700 uppercase tracking-wide">Product Portfolio Analysis</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-gray-50 border-b border-gray-100 text-gray-500 font-semibold">
              <tr>
                <th className="text-left px-5 py-3">Product</th>
                <th className="text-right px-4 py-3">Revenue (CY)</th>
                <th className="text-right px-4 py-3">Revenue (PY)</th>
                <th className="text-right px-4 py-3">Growth %</th>
                <th className="text-right px-4 py-3">Revenue Share %</th>
                <th className="text-center px-4 py-3">Classification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {productMatrix.map(p => {
                let badgeColor = 'bg-gray-100 text-gray-600'
                if (p.classification === 'Stars ⭐') badgeColor = 'bg-blue-50 text-blue-700 border border-blue-100'
                else if (p.classification === 'Cash Cows 🐄') badgeColor = 'bg-emerald-50 text-emerald-700 border border-emerald-100'
                else if (p.classification === 'Question Marks ❓') badgeColor = 'bg-amber-50 text-amber-700 border border-amber-100'
                else if (p.classification === 'Dogs 🐕') badgeColor = 'bg-red-50 text-red-600 border border-red-100'

                return (
                  <tr key={p.product} className="hover:bg-gray-50/50">
                    <td className="px-5 py-3 font-semibold text-gray-800">{p.product}</td>
                    <td className="px-4 py-3 text-right font-bold text-gray-800">{fmtR(p.revCY)}</td>
                    <td className="px-4 py-3 text-right text-gray-400">{p.revPY > 0 ? fmtR(p.revPY) : '—'}</td>
                    <td className="px-4 py-3 text-right">
                      {p.revPY > 0 ? (
                        <span className={`font-bold ${p.growth >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                          {p.growth >= 0 ? '+' : ''}{p.growth.toFixed(1)}%
                        </span>
                      ) : (
                        <span className="font-bold text-blue-600">New</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <div className="w-16 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                          <div className="h-full rounded-full bg-blue-500" style={{ width: `${Math.min(p.share, 100)}%` }} />
                        </div>
                        <span className="font-semibold text-gray-600">{p.share.toFixed(1)}%</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold ${badgeColor}`}>
                        {p.classification}
                      </span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

function CohortAnalysis({ rawData, fy, globalFiltered }) {
  const { classroomCats } = useConfig()
  const classroomCatsSet = useMemo(() => new Set((classroomCats || []).map(c => c.trim().toLowerCase())), [classroomCats])
  const [view, setView]   = useState('revenue')  // revenue | admissions
  const [group, setGroup] = useState('All')      // All | LE | IPM | CAT | CUET

  const prevFY = useMemo(() => {
    const m = fy?.match(/FY (\d{2}) - (\d{2})/)
    if (!m) return null
    return `FY ${parseInt(m[1])-1} - ${parseInt(m[2])-1}`
  }, [fy])

  const normCat = v => (v || '').trim().toLowerCase()
  const isClass = r => classroomCatsSet.has(normCat(r.category))

  // Build cohort map for current FY
  const cohortData = useMemo(() => {
    if (!globalFiltered) return []
    const fyRows  = globalFiltered
    const pvRows  = prevFY ? rawData.filter(r => r.financialYear === prevFY) : []

    const aggregate = (rows) => {
      const map = {}
      rows.forEach(r => {
        const info = getCohortInfo(r)
        if (group !== 'All' && info.group !== group) return
        const key = info.label
        if (!map[key]) map[key] = { ...info, revenue:0, admissions:0, count:0 }
        map[key].revenue    += Number(r.revenue) || 0
        map[key].count      += Number(r.count)   || 0
        if (isClass(r)) map[key].admissions += Number(r.count) || 0
      })
      return map
    }

    const curr = aggregate(fyRows)
    const prev = aggregate(pvRows)
    const groupOrder = { LE:0, IPM:1, CAT:2, CUET:3, Other:4 }

    return Object.entries(curr).map(([key, d]) => ({
      ...d,
      prevRevenue:    prev[key]?.revenue    || 0,
      prevAdmissions: prev[key]?.admissions || 0,
      prevCount:      prev[key]?.count      || 0,
    })).sort((a,b) => {
      const gd = ((groupOrder[a.group]??9) - (groupOrder[b.group]??9))
      if (gd !== 0) return gd
      return b.revenue - a.revenue
    })
  }, [globalFiltered, rawData, prevFY, group, classroomCats])

  // Programme-type KPI split
  const typeSplit = useMemo(() => {
    const s = { '2-Year':{ revenue:0, admissions:0 }, '1-Year':{ revenue:0, admissions:0 }, 'Crash Course':{ revenue:0, admissions:0 }, 'Other':{ revenue:0, admissions:0 } }
    cohortData.forEach(d => {
      const key = ['2-Year','1-Year','Crash Course'].includes(d.type) ? d.type : 'Other'
      s[key].revenue    += d.revenue
      s[key].admissions += d.admissions
    })
    return s
  }, [cohortData])

  const fmtR = v => formatRevenue(v, true)
  const fmtN = v => v ? v.toLocaleString('en-IN') : '—'
  const pctGrowth = (c,p) => p > 0 ? (((c-p)/p)*100).toFixed(1) : null

  const totalRev = cohortData.reduce((s,d) => s + d.revenue, 0)
  const totalPrevRev = cohortData.reduce((s,d) => s + d.prevRevenue, 0)
  const totalAdm = cohortData.reduce((s,d) => s + d.admissions, 0)
  const totalPrevAdm = cohortData.reduce((s, d) => s + d.prevAdmissions, 0)
  const totalPrevArpu = totalPrevAdm > 0 ? Math.round(totalPrevRev / totalPrevAdm) : 0
  const totalArpu = totalAdm > 0 ? Math.round(totalRev / totalAdm) : 0
  const totalArpuGrowth = pctGrowth(totalArpu, totalPrevArpu)
  const totalGrowth = totalRev - totalPrevRev

  const GROUPS = ['All','LE','IPM','CAT','CUET']
  const TYPE_COLORS = { '2-Year':'#2563eb', '1-Year':'#7c3aed', 'Crash Course':'#d97706', 'Other':'#6b7280' }

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Cohort Analysis"
        subtitle="Programme-type breakdown — 2-Year, 1-Year, Crash Course with IPM definition engine"
      >
        <div className="flex gap-2 flex-wrap items-center">
          <div className="flex gap-1 bg-gray-100 rounded-lg p-0.5">
            {GROUPS.map(g => (
              <button key={g} onClick={() => setGroup(g)}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-all ${group===g?'bg-white text-gray-800 shadow-sm':'text-gray-500'}`}>
                {g}
              </button>
            ))}
          </div>
          <div className="flex gap-1 bg-gray-100 rounded-lg p-0.5">
            {[['revenue','Revenue'],['admissions','Admissions']].map(([v,l]) => (
              <button key={v} onClick={() => setView(v)}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition-all ${view===v?'bg-white text-gray-800 shadow-sm':'text-gray-500'}`}>
                {l}
              </button>
            ))}
          </div>
        </div>
      </SectionHeader>

      {/* Programme-type KPI strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[['2-Year','🎓'],['1-Year','📚'],['Crash Course','⚡'],['Other','📋']].map(([type, icon]) => {
          const d = typeSplit[type]
          const val = view === 'revenue' ? d.revenue : d.admissions
          const share = view === 'revenue'
            ? (totalRev > 0 ? (d.revenue/totalRev*100).toFixed(1) : 0)
            : (totalAdm > 0 ? (d.admissions/totalAdm*100).toFixed(1) : 0)
          return (
            <div key={type} className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
              <div className="flex items-center gap-2 mb-2">
                <span className="text-lg">{icon}</span>
                <span className="text-xs font-bold text-gray-600">{type}</span>
              </div>
              <p className="text-lg font-bold text-gray-800">{view==='revenue' ? fmtR(val) : fmtN(val)}</p>
              <div className="flex items-center gap-1.5 mt-1">
                <div className="flex-1 h-1 bg-gray-100 rounded-full overflow-hidden">
                  <div className="h-full rounded-full" style={{ width:`${Math.min(parseFloat(share)||0,100)}%`, background:TYPE_COLORS[type] }} />
                </div>
                <span className="text-[10px] text-gray-400 font-medium">{share}%</span>
              </div>
            </div>
          )
        })}
      </div>

      {/* Cohort table */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-5 py-3 border-b border-gray-100">
          <p className="text-xs font-bold text-gray-700 uppercase tracking-wide">
            Cohort Breakdown — {fy} {prevFY ? `vs ${prevFY}` : ''}
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-gray-50 border-b border-gray-100 text-gray-500 font-semibold">
              <tr>
                <th className="text-left px-5 py-3">Cohort</th>
                <th className="text-left px-4 py-3">Group</th>
                <th className="text-left px-4 py-3">Type</th>
                <th className="text-right px-4 py-3">Revenue</th>
                <th className="text-right px-4 py-3">vs LY</th>
                <th className="text-right px-4 py-3">Growth</th>
                <th className="text-right px-4 py-3">Admissions</th>
                <th className="text-right px-4 py-3">ARPU</th>
                <th className="text-right px-4 py-3">LY ARPU</th>
                <th className="text-right px-4 py-3">ARPU Δ</th>
                <th className="text-right px-4 py-3">Share</th>
                <th className="text-right px-4 py-3">Contrib.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {cohortData.map(c => {
                const g = pctGrowth(c.revenue, c.prevRevenue)
                const arpu = c.admissions > 0 ? Math.round(c.revenue / c.admissions) : 0
                const prevArpu = c.prevAdmissions > 0 ? Math.round(c.prevRevenue / c.prevAdmissions) : 0
                const arpuGrowthPct = pctGrowth(arpu, prevArpu)
                const share = totalRev > 0 ? (c.revenue/totalRev*100).toFixed(1) : 0
                const contrib = totalGrowth > 0 ? ((c.revenue - c.prevRevenue) / totalGrowth * 100).toFixed(1) : '0.0'

                return (
                  <tr key={c.label} className="hover:bg-gray-50/50">
                    <td className="px-5 py-2.5">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${c.bg}`}>
                        {c.label}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-gray-500">{c.group}</td>
                    <td className="px-4 py-2.5">
                      <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold"
                        style={{ background: TYPE_COLORS[c.type]+'18', color: TYPE_COLORS[c.type] }}>
                        {c.type}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold text-gray-800">{fmtR(c.revenue)}</td>
                    <td className="px-4 py-2.5 text-right text-gray-400">{c.prevRevenue > 0 ? fmtR(c.prevRevenue) : '—'}</td>
                    <td className="px-4 py-2.5 text-right">
                      {g !== null
                        ? <span className={`font-bold ${parseFloat(g)>=0?'text-emerald-600':'text-red-500'}`}>{parseFloat(g)>=0?'+':''}{g}%</span>
                        : c.prevRevenue === 0 && c.revenue > 0
                          ? <span className="text-xs font-bold text-indigo-500">New</span>
                          : <span className="text-gray-300">—</span>}
                    </td>
                    <td className="px-4 py-2.5 text-right text-gray-700">{fmtN(c.admissions)}</td>
                    <td className="px-4 py-2.5 text-right font-semibold text-gray-700">{arpu > 0 ? formatARPU(arpu) : '—'}</td>
                    <td className="px-4 py-2.5 text-right font-semibold text-gray-500">{prevArpu > 0 ? formatARPU(prevArpu) : '—'}</td>
                    <td className="px-4 py-2.5 text-right">
                      {arpuGrowthPct !== null
                        ? <span className={`font-bold ${parseFloat(arpuGrowthPct)>=0?'text-emerald-600':'text-red-500'}`}>{parseFloat(arpuGrowthPct)>=0?'+':''}{arpuGrowthPct}%</span>
                        : prevArpu === 0 && arpu > 0
                          ? <span className="text-xs font-bold text-indigo-500">New</span>
                          : <span className="text-gray-300">—</span>}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <div className="w-12 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                          <div className="h-full rounded-full animate-pulse" style={{ width:`${Math.min(parseFloat(share)||0,100)}%`, background:c.color }} />
                        </div>
                        <span className="text-gray-500">{share}%</span>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <div className="w-12 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                          <div className="h-full rounded-full bg-indigo-400" style={{ width:`${Math.max(0, Math.min(parseFloat(contrib)||0,100))}%` }} />
                        </div>
                        <span className="text-gray-500">{contrib}%</span>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot className="border-t-2 border-gray-200 bg-gray-50 font-bold">
              <tr>
                <td colSpan={3} className="px-5 py-3 text-xs font-bold text-gray-600">TOTAL</td>
                <td className="px-4 py-3 text-right text-sm text-gray-800">{fmtR(totalRev)}</td>
                <td className="px-4 py-3 text-right text-gray-600">{totalPrevRev > 0 ? fmtR(totalPrevRev) : '—'}</td>
                <td className="px-4 py-3 text-right text-gray-600">
                  {totalPrevRev > 0 ? (
                    <span className={totalRev >= totalPrevRev ? 'text-emerald-600' : 'text-red-500'}>
                      {totalRev >= totalPrevRev ? '+' : ''}{((totalRev - totalPrevRev)/totalPrevRev*100).toFixed(1)}%
                    </span>
                  ) : '—'}
                </td>
                <td className="px-4 py-3 text-right text-gray-800">{fmtN(totalAdm)}</td>
                <td className="px-4 py-3 text-right text-gray-700">
                  {totalAdm > 0 ? formatARPU(Math.round(totalRev/totalAdm)) : '—'}
                </td>
                <td className="px-4 py-3 text-right text-gray-700">
                  {totalPrevArpu > 0 ? formatARPU(totalPrevArpu) : '—'}
                </td>
                <td className="px-4 py-3 text-right text-gray-700">
                  {totalArpuGrowth !== null ? (
                    <span className={parseFloat(totalArpuGrowth) >= 0 ? 'text-emerald-600' : 'text-red-500'}>
                      {parseFloat(totalArpuGrowth) >= 0 ? '+' : ''}{totalArpuGrowth}%
                    </span>
                  ) : '—'}
                </td>
                <td className="px-4 py-3 text-right text-xs text-gray-400">100%</td>
                <td className="px-4 py-3 text-right text-xs text-gray-400">100%</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  )
}

// ════════════════════════════════════════════════════════════════
// MAIN PAGE
// ════════════════════════════════════════════════════════════════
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

export default function AnalysisPage() {
  const [section, setSection] = useState('analyzer')
  const config = useConfig()
  const [fy, setFY] = useState(config?.currentFY || 'FY 26 - 27')
  // Sync to config.currentFY once ConfigContext finishes loading from Supabase
  useEffect(() => { if (config?.currentFY) setFY(config.currentFY) }, [config?.currentFY])
  const { rawData, loading, error } = useSheetData({ fy, classroomType: 'All' })
  const classroomCatsSet = useMemo(() => new Set((config?.classroomCats || []).map(c => c.trim().toLowerCase())), [config?.classroomCats])

  const [selFYs, setSelFYs] = useState([])
  const [selProducts, setSelProducts] = useState([])
  const [selType, setSelType] = useState('All')
  const [selMode, setSelMode] = useState('All')
  const [selMetric, setSelMetric] = useState('revenue')
  const [selMonths, setSelMonths] = useState([])
  const [selQuarters, setSelQuarters] = useState([])
  const [selCentres, setSelCentres] = useState([])
  const [selCategories, setSelCategories] = useState([])
  const [filtersOpen, setFiltersOpen] = useState(false)

  const availableCentres = useMemo(() => {
    const fromData = rawData?.length
      ? [...new Set(rawData.filter(r => r.cocoFofo !== 'Online').map(r => r.centre).filter(Boolean))]
      : []
    const fromConfig = config?.centres || []
    return [...new Set([...fromConfig, ...fromData])].sort()
  }, [rawData, config?.centres])

  const availableCategories = useMemo(() => {
    if (!rawData?.length) return []
    return [...new Set(rawData.map(r => r.category).filter(Boolean))].sort()
  }, [rawData])

  useEffect(() => {
    if (config?.financialYears?.length && selFYs.length === 0) {
      setSelFYs(config.financialYears.slice(0, 3))
    }
  }, [config?.financialYears])

  const toggleFY = (fy) => {
    setSelFYs(prev => {
      if (prev.includes(fy) && prev.length === 1) return prev
      return prev.includes(fy)
        ? prev.filter(f => f !== fy)
        : [...prev, fy]
    })
  }

  const clearAnalysisFilters = () => {
    setSelFYs(config?.financialYears?.slice(0,3) || [])
    setSelProducts([])
    setSelType('All')
    setSelMode('All')
    setSelMetric('revenue')
    setSelMonths([])
    setSelQuarters([])
    setSelCentres([])
    setSelCategories([])
  }

  const globalFiltered = useMemo(() => {
    if (!rawData?.length) return []
    let rows = rawData
    if (selFYs.length > 0) {
      rows = rows.filter(r => selFYs.includes(r.financialYear))
    }
    if (selProducts.length > 0) {
      rows = rows.filter(r => selProducts.includes(r.product))
    }
    if (selType !== 'All') {
      rows = rows.filter(r => r.cocoFofo === selType)
    }
    if (selMode !== 'All') {
      rows = rows.filter(r => r.mode === selMode)
    }
    if (selQuarters.length > 0) {
      const qMonths = selQuarters.flatMap(q => QUARTER_MONTHS[q] || [])
      rows = rows.filter(r => qMonths.includes(r.monthLabel))
    }
    if (selMonths.length > 0) {
      rows = rows.filter(r => selMonths.includes(r.monthLabel))
    }
    if (selCentres.length > 0) {
      rows = rows.filter(r => selCentres.includes(r.centre))
    }
    if (selCategories.length > 0) {
      rows = rows.filter(r => selCategories.includes(r.category))
    }
    return rows
  }, [rawData, selFYs, selProducts, selType, selMode, selQuarters, selMonths, selCentres, selCategories])

  const fyData = useMemo(() => {
    const result = {}
    selFYs.forEach(fy => {
      result[fy] = globalFiltered.filter(r => r.financialYear === fy)
    })
    return result
  }, [globalFiltered, selFYs])

  const aggKPIs = (rows) => {
    const revenue = rows.reduce((s, r) => s + (Number(r.revenue) || 0), 0)
    const classRows = rows.filter(r =>
      classroomCatsSet.has((r.category || '').trim().toLowerCase()))
    const admissions = classRows.reduce((s, r) => s + r.count, 0)
    const arpu = admissions > 0 ? Math.round(revenue / admissions) : 0
    return { revenue, admissions, arpu }
  }

  const SECTIONS = [
    { id: 'analyzer',   icon: '🔍', label: 'Performance Analyzer' },
    { id: 'cohort',     icon: '🎓', label: 'Cohort Analysis' },
    { id: 'variant',    icon: '📈', label: 'Variant Tracker' },
    { id: 'comparison', icon: '⚖️', label: 'YoY Comparison' },
  ]

  if (error) return (
    <div className="p-8 flex items-center justify-center min-h-96">
      <div className="text-center"><p className="text-4xl mb-3">⚠️</p><p className="text-gray-500">{error}</p></div>
    </div>
  )

  return (
    <div className="p-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <div>
          <h2 className="text-base font-bold text-gray-800">Deep Analysis</h2>
          <p className="text-xs text-gray-400 mt-0.5">Drill into year-on-year trends, product performance, and centre insights</p>
        </div>
        <select value={fy} onChange={e => setFY(e.target.value)}
          className="text-xs border border-gray-200 rounded-lg px-3 py-1.5 bg-white text-gray-700 font-semibold">
          {(config?.financialYears || ['FY 24 - 25','FY 25 - 26']).map(f => <option key={f} value={f}>{f}</option>)}
        </select>
      </div>

      {/* Mode-only filter for Variant Tracker */}
      {section === 'variant' && (
        <div className="bg-white border border-gray-100 rounded-xl px-4 py-2.5 shadow-sm mb-3 flex items-center gap-3">
          <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide">Mode</span>
          <div className="flex border border-gray-200 rounded-lg overflow-hidden">
            {['All', ...(config?.modes || ['Hybrid','Online','Offline'])].map(m => (
              <button key={m} onClick={() => setSelMode(m)}
                className={`px-2.5 py-1 text-xs font-medium transition-colors
                  ${selMode === m
                    ? 'bg-purple-600 text-white'
                    : 'text-gray-500 hover:bg-gray-50'}`}>
                {m}
              </button>
            ))}
          </div>
          {selMode !== 'All' && (
            <button onClick={() => setSelMode('All')} className="text-[10px] text-gray-400 hover:text-gray-600 font-medium">Clear</button>
          )}
        </div>
      )}

      {/* Global filter bar */}
      {!['variant', 'comparison'].includes(section) && (
        <div className="bg-white border border-gray-100 rounded-xl px-4 py-2.5 shadow-sm mb-3">
          {/* Summary row — always visible */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide flex-shrink-0">Filters</span>
            <div className="flex gap-1 flex-wrap flex-1 min-w-0">
              {selFYs.map(f => (
                <span key={f} className="px-2 py-0.5 bg-blue-100 text-blue-700 rounded-full text-[10px] font-semibold">{f.replace('FY ','')}</span>
              ))}
              {selQuarters.map(q => <span key={q} className="px-2 py-0.5 bg-gray-100 text-gray-600 rounded-full text-[10px] font-semibold">{q}</span>)}
              {selMonths.map(m => <span key={m} className="px-2 py-0.5 bg-gray-100 text-gray-600 rounded-full text-[10px] font-semibold">{m}</span>)}
              {selProducts.map(p => (
                <span key={p} className="px-2 py-0.5 bg-blue-100 text-blue-700 rounded-full text-[10px] font-semibold">{PRODUCT_SHORT[p] || p}</span>
              ))}
              {selType !== 'All' && <span className="px-2 py-0.5 bg-gray-100 text-gray-600 rounded-full text-[10px] font-semibold">{selType}</span>}
              {selMode !== 'All' && <span className="px-2 py-0.5 bg-purple-100 text-purple-700 rounded-full text-[10px] font-semibold">{selMode}</span>}
              {selCentres.map(c => (
                <span key={c} className="px-2 py-0.5 bg-blue-100 text-blue-700 rounded-full text-[10px] font-semibold">{c}</span>
              ))}
              {selCategories.map(cat => (
                <span key={cat} className="px-2 py-0.5 bg-blue-100 text-blue-700 rounded-full text-[10px] font-semibold">{cat}</span>
              ))}
              <span className="px-2 py-0.5 bg-gray-100 text-gray-600 rounded-full text-[10px] font-semibold capitalize">{selMetric}</span>
            </div>
            <button onClick={clearAnalysisFilters}
              className="text-[10px] text-gray-400 hover:text-gray-600 font-medium flex-shrink-0">
              Clear
            </button>
            <button
              onClick={() => setFiltersOpen(o => !o)}
              className={`flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold border transition-all flex-shrink-0
                ${filtersOpen ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-600 border-gray-200 hover:border-gray-400'}`}>
              {filtersOpen ? 'Hide' : 'Edit'} ▾
            </button>
          </div>

          {/* Expandable controls */}
          {filtersOpen && (
            <div className="mt-3 pt-3 border-t border-gray-100 space-y-3.5">
              
              {/* Row 1: Time */}
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wide w-12">Time</span>
                <div className="flex gap-1">
                  {(config?.financialYears || []).map(fy => (
                    <button key={fy} onClick={() => toggleFY(fy)}
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-all
                        ${selFYs.includes(fy)
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'text-gray-500 border-gray-200 hover:border-gray-400'}`}>
                      {fy.replace('FY ','')}
                    </button>
                  ))}
                </div>

                <div className="w-px h-4 bg-gray-200"/>

                <div className="flex gap-1">
                  {['Q1','Q2','Q3','Q4'].map(q => (
                    <button key={q}
                      onClick={() => setSelQuarters(prev =>
                        prev.includes(q) ? prev.filter(x => x !== q) : [...prev, q]
                      )}
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-all
                        ${selQuarters.includes(q)
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'text-gray-500 border-gray-200 hover:border-gray-400'}`}>
                      {q}
                    </button>
                  ))}
                </div>

                <div className="w-px h-4 bg-gray-200"/>

                <div className="flex gap-1 flex-wrap">
                  {(selQuarters.length > 0
                    ? selQuarters.flatMap(q => QUARTER_MONTHS[q] || [])
                    : FY_ALL_MONTHS
                  ).map(m => (
                    <button key={m}
                      onClick={() => setSelMonths(prev =>
                        prev.includes(m) ? prev.filter(x => x !== m) : [...prev, m]
                      )}
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-all
                        ${selMonths.includes(m)
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'text-gray-500 border-gray-200 hover:border-gray-400'}`}>
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              {/* Row 2: Data */}
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wide w-12">Data</span>
                <div className="flex gap-1 flex-wrap font-medium">
                  <button
                    onClick={() => setSelProducts([])}
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-all
                      ${selProducts.length === 0
                        ? 'bg-gray-800 text-white border-gray-800'
                        : 'text-gray-500 border-gray-200 hover:border-gray-400'}`}>
                    All
                  </button>
                  {(config?.products || []).map(p => (
                    <button key={p}
                      onClick={() => setSelProducts(prev =>
                        prev.includes(p)
                          ? prev.filter(x => x !== p)
                          : [...prev, p]
                      )}
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-all
                        ${selProducts.includes(p)
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'text-gray-500 border-gray-200 hover:border-gray-400'}`}>
                      {PRODUCT_SHORT[p] || p}
                    </button>
                  ))}
                </div>

                <div className="w-px h-4 bg-gray-200"/>

                <div className="flex border border-gray-200 rounded-lg overflow-hidden">
                  {['All','COCO','FOFO','Online'].map(t => (
                    <button key={t} onClick={() => setSelType(t)}
                      className={`px-2.5 py-1 text-xs font-medium transition-colors
                        ${selType === t
                          ? 'bg-gray-800 text-white'
                          : 'text-gray-500 hover:bg-gray-50'}`}>
                      {t}
                    </button>
                  ))}
                </div>

                <div className="w-px h-4 bg-gray-200"/>

                <div className="flex border border-gray-200 rounded-lg overflow-hidden">
                  {['All', ...(config?.modes || ['Hybrid','Online','Offline'])].map(m => (
                    <button key={m} onClick={() => setSelMode(m)}
                      className={`px-2.5 py-1 text-xs font-medium transition-colors
                        ${selMode === m
                          ? 'bg-purple-600 text-white'
                          : 'text-gray-500 hover:bg-gray-50'}`}>
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              {/* Row 3: Drill */}
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wide w-12">Drill</span>
                <MultiSelect
                  options={availableCentres}
                  selected={selCentres}
                  onChange={setSelCentres}
                  placeholder="Centres"
                />
                <MultiSelect
                  options={availableCategories}
                  selected={selCategories}
                  onChange={setSelCategories}
                  placeholder="Categories"
                />

                <div className="w-px h-4 bg-gray-200"/>

                <div className="flex border border-gray-200 rounded-lg overflow-hidden">
                  {['revenue','admissions','arpu'].map(m => (
                    <button key={m} onClick={() => setSelMetric(m)}
                      className={`px-2.5 py-1 text-xs font-medium capitalize transition-colors
                        ${selMetric === m
                          ? 'bg-blue-600 text-white'
                          : 'text-gray-500 hover:bg-gray-50'}`}>
                      {m}
                    </button>
                  ))}
                </div>
              </div>

            </div>
          )}
        </div>
      )}

      {/* Section tabs */}
      <div className="flex gap-2 mb-5">
        {SECTIONS.map(s => (
          <button key={s.id} onClick={() => setSection(s.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border transition-all ${section===s.id?'bg-blue-600 text-white border-blue-600 shadow-sm':'bg-white text-gray-500 border-gray-200 hover:border-gray-300'}`}>
            {s.icon} {s.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-24">
          <div className="text-center">
            <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-sm text-gray-500">Loading analysis data…</p>
          </div>
        </div>
      ) : (
        <>
          <ErrorBoundary key={section}>
            {section === 'analyzer' && (
              <PerformanceAnalyzer
                rawData={rawData}
                fy={fy}
                globalFiltered={globalFiltered}
                selProducts={selProducts}
                selType={selType}
                selQuarters={selQuarters}
                selMonths={selMonths}
                selCentres={selCentres}
                selCategories={selCategories}
              />
            )}
            {section === 'cohort'     && <CohortAnalysis     rawData={rawData} fy={fy} globalFiltered={globalFiltered} />}
            {section === 'variant'    && <VariantTracker     rawData={selMode !== 'All' ? rawData.filter(r => r.mode === selMode) : rawData} />}
            {section === 'comparison' && (
              <React.Suspense fallback={<div className="flex items-center justify-center py-24"><div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" /></div>}>
                <ComparisonTab />
              </React.Suspense>
            )}
          </ErrorBoundary>
        </>
      )}
    </div>
  )
}
