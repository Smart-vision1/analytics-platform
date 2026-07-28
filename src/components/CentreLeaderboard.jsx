import React, { useState, useMemo } from 'react'
import { formatRevenue, formatNumber, formatARPU, absoluteTitle } from '../utils/formatters'
import { useConfig } from '../context/ConfigContext'

const PRODUCT_STYLE = {
  'Product A': { dot: 'bg-blue-500',   badge: 'bg-blue-50 text-blue-700 border-blue-100'       },
  'Product B':     { dot: 'bg-purple-500', badge: 'bg-purple-50 text-purple-700 border-purple-100'  },
  'Product C':    { dot: 'bg-cyan-500',   badge: 'bg-cyan-50 text-cyan-700 border-cyan-100'        },
  'Product D':     { dot: 'bg-amber-500',  badge: 'bg-amber-50 text-amber-700 border-amber-100'     },
}
const DEFAULT_STYLE = { dot: 'bg-gray-400', badge: 'bg-gray-50 text-gray-600 border-gray-200' }
const TYPE_BADGE = {
  COCO: 'bg-indigo-50 text-indigo-600 border border-indigo-100',
  FOFO: 'bg-orange-50 text-orange-600 border border-orange-100',
}

function GrowthPill({ value }) {
  if (value === null || value === undefined) return <span className="text-gray-300 text-xs">—</span>
  const n = parseFloat(value)
  return (
    <span className={`text-xs font-semibold ${n >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
      {n >= 0 ? '↑' : '↓'}{Math.abs(n).toFixed(1)}%
    </span>
  )
}

function SortIcon({ active, dir }) {
  if (!active) return <span className="text-gray-300 text-xs ml-1">↕</span>
  return <span className="text-blue-600 text-xs ml-1">{dir === 'asc' ? '↑' : '↓'}</span>
}

// ── Level 3: Category rows ────────────────────────────────────────────────
function CategoryRows({ categories, productRevenue, classroomCats, modeFilter }) {
  const getCatRevenue = (cat) => {
    if (modeFilter === 'Offline') return cat.hybridRevenue || 0
    if (modeFilter === 'Online')  return cat.onlineRevenue || 0
    return cat.revenue
  }
  const getCatCount = (cat) => {
    if (modeFilter === 'Offline') return cat.hybridCount || 0
    if (modeFilter === 'Online')  return cat.onlineCount  || 0
    return cat.count
  }

  return (
    <div className="mt-1 rounded-lg border border-gray-100 overflow-hidden">
      <table className="w-full text-xs">
        <thead>
          <tr className="bg-gray-50">
            <th className="text-left px-4 py-1.5 text-gray-400 font-semibold">Category</th>
            <th className="text-right px-4 py-1.5 text-gray-400 font-semibold">Revenue</th>
            <th className="text-right px-4 py-1.5 text-gray-400 font-semibold">vs LY</th>
            <th className="text-right px-4 py-1.5 text-gray-400 font-semibold">Count</th>
            <th className="text-right px-4 py-1.5 text-gray-400 font-semibold">ARPU</th>
            <th className="text-right px-4 py-1.5 text-gray-400 font-semibold">Share</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-50">
          {categories.map(cat => {
            const catRev      = getCatRevenue(cat)
            const catCnt      = getCatCount(cat)
            const share       = productRevenue > 0 ? ((catRev / productRevenue) * 100).toFixed(1) : 0
            const isClassroom = classroomCats?.includes(cat.category?.trim())
            const arpu        = isClassroom && catCnt > 0 ? catRev / catCnt : null

            const prevRev = cat.prevRevenue || 0
            let lyPct = null
            if (prevRev > 0) {
              const pct = (catRev - prevRev) / prevRev * 100
              if (Math.abs(pct) <= 999.9) lyPct = pct
            }

            return (
              <tr key={cat.category} className="hover:bg-gray-50/60">
                <td className="px-4 py-1.5 text-gray-600">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="text-gray-300">└</span>
                    {cat.category}
                    <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${
                      isClassroom ? 'bg-blue-50 text-blue-600' : 'bg-gray-100 text-gray-500'
                    }`}>{isClassroom ? 'Classroom' : 'Non Classroom'}</span>
                  </span>
                </td>
                <td className="px-4 py-1.5 text-right text-gray-700 font-medium"><span title={absoluteTitle(catRev)}>{formatRevenue(catRev, true)}</span></td>
                <td className="px-4 py-1.5 text-right">
                  {lyPct !== null
                    ? <span className={`text-xs font-semibold ${lyPct >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                        {lyPct >= 0 ? '↑' : '↓'}{Math.abs(lyPct).toFixed(1)}%
                      </span>
                    : <span className="text-gray-300">—</span>}
                </td>
                <td className="px-4 py-1.5 text-right text-gray-500">
                  {isClassroom ? formatNumber(catCnt) : <span className="text-gray-300">—</span>}
                </td>
                <td className="px-4 py-1.5 text-right text-gray-500">
                  {arpu !== null ? <span title={absoluteTitle(arpu)}>{formatARPU(arpu)}</span> : <span className="text-gray-300">—</span>}
                </td>
                <td className="px-4 py-1.5 text-right text-gray-400">{share}%</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

// ── Level 2: Product rows ─────────────────────────────────────────────────
function ProductRows({ products, totalRevenue, modeFilter, classroomCats, centre }) {
  const [expandedProduct, setExpandedProduct] = useState(null)

  const getProductRevenue = (p) => {
    if (modeFilter === 'Offline') return p.hybridRevenue || 0
    if (modeFilter === 'Online') return p.onlineRevenue || 0
    return p.revenue
  }

  return (
    <tr>
      <td colSpan={8} className="px-4 pb-3 pt-0 bg-gray-50/50">
        <div className="rounded-xl border border-gray-100 overflow-hidden">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-gray-100/80">
                <th className="text-left px-4 py-2 text-gray-500 font-semibold w-48">Product</th>
                <th className="text-right px-4 py-2 text-gray-500 font-semibold">Revenue</th>
                <th className="text-right px-4 py-2 text-gray-500 font-semibold">vs LY</th>
                <th className="text-right px-4 py-2 text-gray-500 font-semibold">Admissions</th>
                <th className="text-right px-4 py-2 text-gray-500 font-semibold">vs LY</th>
                <th className="text-right px-4 py-2 text-gray-500 font-semibold">ARPU</th>
                <th className="text-right px-4 py-2 text-gray-500 font-semibold">Share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {products.map(p => {
                const style    = PRODUCT_STYLE[p.product] || DEFAULT_STYLE
                const dispRev  = getProductRevenue(p)
                const share    = totalRevenue > 0 ? ((dispRev / totalRevenue) * 100).toFixed(1) : 0
                const hasCats  = p.categories?.length > 0
                const isExpPrd = expandedProduct === p.product
                if (dispRev === 0 && p.count === 0) return null
                const ytdRevGrowth = p.prevRevenue > 0 ? ((dispRev - p.prevRevenue) / p.prevRevenue * 100).toFixed(1) : null
                const ytdCntGrowth = p.prevCount > 0 ? ((p.count - p.prevCount) / p.prevCount * 100).toFixed(1) : null

                return (
                  <React.Fragment key={p.product}>
                    <tr
                      className={`transition-colors ${hasCats ? 'cursor-pointer' : ''} ${isExpPrd ? 'bg-blue-50/30' : 'hover:bg-blue-50/20'}`}
                      onClick={() => hasCats && setExpandedProduct(ep => ep === p.product ? null : p.product)}
                    >
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${style.badge}`}>
                            <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${style.dot}`} />
                            {p.product}
                          </span>
                          {hasCats && (
                            <span className={`text-gray-300 text-xs transition-transform duration-150 ${isExpPrd ? 'rotate-90' : ''}`}>›</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-gray-800"><span title={absoluteTitle(dispRev)}>{formatRevenue(dispRev, true)}</span></td>
                      <td className="px-4 py-2.5 text-right"><GrowthPill value={ytdRevGrowth} /></td>
                      <td className="px-4 py-2.5 text-right text-gray-700">{formatNumber(p.count)}</td>
                      <td className="px-4 py-2.5 text-right"><GrowthPill value={ytdCntGrowth} /></td>
                      <td className="px-4 py-2.5 text-right text-gray-600">{p.arpu > 0 ? <span title={absoluteTitle(p.arpu)}>{formatRevenue(p.arpu, true)}</span> : '—'}</td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <div className="w-14 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                            <div className="h-full rounded-full bg-blue-400" style={{ width: `${Math.min(share, 100)}%` }} />
                          </div>
                          <span className="text-gray-500 w-7">{share}%</span>
                        </div>
                      </td>
                    </tr>

                    {isExpPrd && p.categories?.length > 0 && (
                      <tr>
                        <td colSpan={7} className="px-6 pb-2 pt-0 bg-blue-50/10">
                          <CategoryRows
                            categories={p.categories}
                            productRevenue={dispRev}
                            classroomCats={classroomCats}
                            modeFilter={modeFilter}
                          />
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      </td>
    </tr>
  )
}

// ── Section header (collapsible) ──────────────────────────────────────────
function SectionHeader({ open, onToggle, label, count, purple = false }) {
  return (
    <div
      onClick={onToggle}
      className={`flex items-center gap-2 px-4 py-2 border-y border-gray-100 cursor-pointer select-none transition-colors ${
        purple ? 'bg-purple-50/40 hover:bg-purple-50/70' : 'bg-gray-50 hover:bg-gray-100'
      }`}>
      <span className={`text-xs ${purple ? 'text-purple-400' : 'text-gray-400'}`}>{open ? '▼' : '▶'}</span>
      <span className={`text-xs font-bold tracking-wider uppercase ${purple ? 'text-purple-700' : 'text-gray-500'}`}>
        {label} ({count})
      </span>
    </div>
  )
}

// ── Main Component ─────────────────────────────────────────────────────────
export default function CentreLeaderboard({ data = [], showClassroom = false }) {
  const { classroomCats, nonClassroomCats } = useConfig()
  const [expanded, setExpanded]       = useState(null)
  const [sortKey, setSortKey]         = useState('revenue')
  const [sortDir, setSortDir]         = useState('desc')
  const [modeFilter, setModeFilter]   = useState('All')
  const [offlineOpen, setOfflineOpen] = useState(true)
  const [onlineOpen, setOnlineOpen]   = useState(true)

  // Split offline vs online rows
  const offlineData = useMemo(() => data.filter(d => d.cocoFofo !== 'Online' && d.type !== 'Online'), [data])
  const onlineData  = useMemo(() => data.filter(d => d.cocoFofo === 'Online' || d.type === 'Online'),  [data])

  // Section-level totals — mode-aware denominators for Rev Share
  const offlineTotal   = useMemo(() => offlineData.reduce((s, d) => s + (modeFilter === 'Offline' ? (d.hybridRevenue || 0) : modeFilter === 'Online' ? (d.onlineRevenue || 0) : d.revenue), 0), [offlineData, modeFilter])
  const onlineTotalRev = useMemo(() => onlineData.reduce((s, d) => s + (modeFilter === 'Offline' ? (d.hybridRevenue || 0) : modeFilter === 'Online' ? (d.onlineRevenue || 0) : d.revenue), 0), [onlineData, modeFilter])

  const getRevenue = (row) => {
    if (modeFilter === 'Offline') return row.hybridRevenue || 0
    if (modeFilter === 'Online') return row.onlineRevenue || 0
    return row.revenue
  }
  const getCount = (row) => {
    if (modeFilter === 'Offline') return row.hybridCount || 0
    if (modeFilter === 'Online') return row.onlineCount || 0
    return showClassroom ? row.classroomCount : row.count
  }

  const sorted = useMemo(() => {
    const arr = [...offlineData]
    arr.sort((a, b) => {
      if (sortKey === 'centre') return sortDir === 'asc' ? a.centre.localeCompare(b.centre) : b.centre.localeCompare(a.centre)
      let av, bv
      if (sortKey === 'revenue')    { av = getRevenue(a); bv = getRevenue(b) }
      if (sortKey === 'admissions') { av = getCount(a);   bv = getCount(b)   }
      if (sortKey === 'arpu') {
        const ac = getCount(a), bc = getCount(b)
        av = ac > 0 ? getRevenue(a) / ac : 0
        bv = bc > 0 ? getRevenue(b) / bc : 0
      }
      if (sortKey === 'share') { av = getRevenue(a); bv = getRevenue(b) }
      return sortDir === 'asc' ? av - bv : bv - av
    })
    return arr.map((d, i) => ({ ...d, rank: i + 1 }))
  }, [offlineData, sortKey, sortDir, modeFilter, showClassroom])

  const sortedOnline = useMemo(() => {
    return [...onlineData]
      .sort((a, b) => b.revenue - a.revenue)
      .map((d, i) => ({ ...d, rank: i + 1 }))
  }, [onlineData])

  const toggleSort = key => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortKey(key); setSortDir('desc') }
  }

  const Th = ({ k, children, className = '' }) => (
    <th
      className={`px-4 py-3 text-xs font-semibold text-gray-500 cursor-pointer select-none hover:text-blue-600 transition-colors ${className}`}
      onClick={() => toggleSort(k)}>
      {children}<SortIcon active={sortKey === k} dir={sortDir} />
    </th>
  )

  const admLabel     = modeFilter !== 'All' ? `${modeFilter} Adm` : (showClassroom ? 'Classroom' : 'Admissions')
  const revenueLabel = modeFilter !== 'All' ? `${modeFilter} Revenue` : 'Revenue'
  const todayLabel   = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">

      {/* ── Header ── */}
      <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between flex-wrap gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-gray-800">POS Leaderboard</h3>
            <button
              onClick={() => { setOfflineOpen(false); setOnlineOpen(false) }}
              className="text-xs text-gray-400 hover:text-gray-600 font-medium transition-colors">
              collapse all
            </button>
          </div>
          <p className="text-xs text-gray-400 mt-0.5">
            Click centre → products · Click product → categories · YTD as of {todayLabel}
          </p>
        </div>
        <div className="flex bg-gray-100 rounded-lg p-0.5 gap-0.5">
          {['All', 'Offline', 'Online'].map(m => (
            <button key={m} onClick={() => setModeFilter(m)}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-all ${
                modeFilter === m ? 'bg-white text-gray-800 shadow-sm' : 'text-gray-500 hover:text-gray-700'
              }`}>
              {m}
            </button>
          ))}
        </div>
      </div>

      {/* ── Offline Centres section ── */}
      {(
        <>
          <SectionHeader
            open={offlineOpen}
            onToggle={() => setOfflineOpen(o => !o)}
            label="Offline Centres"
            count={sorted.filter(row => getRevenue(row) > 0).length}
          />

          {offlineOpen && (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50/80 border-b border-gray-100">
                  <tr>
                    <th className="px-4 py-3 text-xs font-semibold text-gray-500 text-left w-10">#</th>
                    <Th k="centre"     className="text-left">Centre</Th>
                    <Th k="revenue"    className="text-right">{revenueLabel}</Th>
                    <th className="px-4 py-3 text-xs font-semibold text-gray-400 text-right">vs LY</th>
                    <Th k="admissions" className="text-right">{admLabel}</Th>
                    <th className="px-4 py-3 text-xs font-semibold text-gray-400 text-right">vs LY</th>
                    <Th k="arpu"  className="text-right">ARPU</Th>
                    <Th k="share" className="text-right">Rev Share</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {sorted.map(row => {
                    const isOpen   = expanded === row.centre
                    const dispRev  = getRevenue(row)
                    const dispCnt  = getCount(row)
                    const dispArpu = row.classroomCount > 0 ? Math.round(dispRev / row.classroomCount) : row.arpu
                    const share    = offlineTotal > 0 ? ((dispRev / offlineTotal) * 100).toFixed(1) : 0
                    const badge    = row.cocoFofo || row.type
                    const ytdRevGrowth = row.prevRevenue > 0 ? ((dispRev - row.prevRevenue) / row.prevRevenue * 100).toFixed(1) : null
                    const ytdCntGrowth = row.prevCount > 0 ? (((row.classroomCount || 0) - row.prevCount) / row.prevCount * 100).toFixed(1) : null

                    return (
                      <React.Fragment key={row.centre || `row-${row.rank}`}>
                        <tr
                          className={`cursor-pointer transition-colors ${isOpen ? 'bg-blue-50/40' : 'hover:bg-gray-50/60'}`}
                          onClick={() => setExpanded(e => e === row.centre ? null : row.centre)}>

                          <td className="px-4 py-3.5 text-center">
                            <span className={`text-xs font-bold w-6 h-6 inline-flex items-center justify-center rounded-full ${
                              row.rank === 1 ? 'bg-amber-100 text-amber-700' :
                              row.rank === 2 ? 'bg-gray-100 text-gray-600'  :
                              row.rank === 3 ? 'bg-orange-100 text-orange-600' : 'text-gray-400'}`}>
                              {row.rank}
                            </span>
                          </td>

                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-2.5">
                              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${TYPE_BADGE[badge] || 'bg-gray-100 text-gray-500 border border-gray-200'}`}>
                                {badge}
                              </span>
                              <span className="text-sm font-semibold text-gray-800">
                                {row.centre || '(unassigned)'}
                              </span>
                              <span className={`transition-transform duration-150 ${isOpen ? 'rotate-90' : ''} text-gray-300 text-xs`}>›</span>
                            </div>
                          </td>

                          <td className="px-4 py-3.5 text-right">
                            <span className="text-sm font-bold text-gray-800" title={absoluteTitle(dispRev)}>{formatRevenue(dispRev, true)}</span>
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            <GrowthPill value={ytdRevGrowth} />
                          </td>

                          <td className="px-4 py-3.5 text-right">
                            <div className="text-sm text-gray-700">{formatNumber(dispCnt)}</div>
                            {row.prevCount > 0 && (
                              <div className="text-[10px] text-gray-500">LY: {formatNumber(row.prevCount)}</div>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-right"><GrowthPill value={ytdCntGrowth} /></td>

                          <td className="px-4 py-3.5 text-right">
                            <div className="text-sm font-semibold text-gray-700"><span title={absoluteTitle(dispArpu)}>{formatRevenue(dispArpu, true)}</span></div>
                            {row.growthArpu && <GrowthPill value={row.growthArpu} />}
                          </td>

                          <td className="px-4 py-3.5 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <div className="w-16 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                                <div className="h-full rounded-full bg-blue-500" style={{ width: `${Math.min(parseFloat(share) || 0, 100)}%` }} />
                              </div>
                              <span className="text-xs text-gray-500 w-8">{share}%</span>
                            </div>
                          </td>
                        </tr>

                        {isOpen && row.products?.length > 0 && (
                          <ProductRows
                            products={row.products}
                            totalRevenue={dispRev}
                            modeFilter={modeFilter}
                            classroomCats={classroomCats}
                            centre={row.centre}
                          />
                        )}
                      </React.Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {/* ── Online Team section ── */}
      {sortedOnline.length > 0 && (
        <>
          <SectionHeader
            open={onlineOpen}
            onToggle={() => setOnlineOpen(o => !o)}
            label="Online Team"
            count={sortedOnline.filter(row => getRevenue(row) > 0).length}
            purple
          />

          {onlineOpen && (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-purple-50/30 border-b border-purple-100/50">
                  <tr>
                    <th className="px-4 py-3 text-xs font-semibold text-gray-500 text-left w-10">#</th>
                    <th className="px-4 py-3 text-xs font-semibold text-gray-500 text-left">Team</th>
                    <th className="px-4 py-3 text-xs font-semibold text-gray-500 text-right">Revenue</th>
                    <th className="px-4 py-3 text-xs font-semibold text-gray-400 text-right">vs LY</th>
                    <th className="px-4 py-3 text-xs font-semibold text-gray-500 text-right">
                      {showClassroom ? 'Classroom' : 'Admissions'}
                    </th>
                    <th className="px-4 py-3 text-xs font-semibold text-gray-400 text-right">vs LY</th>
                    <th className="px-4 py-3 text-xs font-semibold text-gray-500 text-right">ARPU</th>
                    <th className="px-4 py-3 text-xs font-semibold text-gray-500 text-right">Rev Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-purple-50/50">
                  {sortedOnline.map(row => {
                    const dispRev  = getRevenue(row)
                    const cnt      = showClassroom ? (row.classroomCount || 0) : (row.count || 0)
                    const arpu     = row.classroomCount > 0 ? Math.round(dispRev / row.classroomCount) : (row.arpu || 0)
                    const share    = onlineTotalRev > 0 ? ((dispRev / onlineTotalRev) * 100).toFixed(1) : 0
                    const ytdRevGrowth = row.prevRevenue > 0 ? ((dispRev - row.prevRevenue) / row.prevRevenue * 100).toFixed(1) : null
                    const ytdCntGrowth = row.prevCount > 0 ? (((row.classroomCount || 0) - row.prevCount) / row.prevCount * 100).toFixed(1) : null
                    return (
                      <tr key={row.centre || `online-${row.rank}`} className="hover:bg-purple-50/30 transition-colors">
                        <td className="px-4 py-3.5 text-center">
                          <span className={`text-xs font-bold w-6 h-6 inline-flex items-center justify-center rounded-full ${
                            row.rank === 1 ? 'bg-amber-100 text-amber-700' :
                            row.rank === 2 ? 'bg-gray-100 text-gray-600'  :
                            row.rank === 3 ? 'bg-orange-100 text-orange-600' : 'text-gray-400'}`}>
                            {row.rank}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2.5">
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-purple-50 text-purple-600 border border-purple-100">
                              Online
                            </span>
                            <span className="text-sm font-semibold text-gray-800">
                              {row.centre || '(unassigned)'}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <span className="text-sm font-bold text-gray-800" title={absoluteTitle(dispRev)}>{formatRevenue(dispRev, true)}</span>
                        </td>
                        <td className="px-4 py-3.5 text-right"><GrowthPill value={ytdRevGrowth} /></td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="text-sm text-gray-700">{formatNumber(cnt)}</div>
                          {row.prevCount > 0 && (
                            <div className="text-[10px] text-gray-500">LY: {formatNumber(row.prevCount)}</div>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right"><GrowthPill value={ytdCntGrowth} /></td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="text-sm font-semibold text-gray-700">{arpu > 0 ? <span title={absoluteTitle(arpu)}>{formatRevenue(arpu, true)}</span> : '—'}</div>
                          {row.growthArpu && <GrowthPill value={row.growthArpu} />}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <div className="w-16 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                              <div className="h-full rounded-full bg-purple-400" style={{ width: `${Math.min(parseFloat(share) || 0, 100)}%` }} />
                            </div>
                            <span className="text-xs text-gray-500 w-8">{share}%</span>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  )
}
