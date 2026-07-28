import React, { useState, useMemo } from 'react'
import { MONTHS } from '../constants/dbConstants'

// ── Formatters ─────────────────────────────────────────────────────────────
const fmtRev = (v) => {
  if (!v && v !== 0) return '—'
  if (v >= 1e7) return `₹${(v / 1e7).toFixed(2)} Cr`
  if (v >= 1e5) return `₹${(v / 1e5).toFixed(1)} L`
  return `₹${v.toLocaleString('en-IN')}`
}
const fmtNum  = (v) => (v != null ? v.toLocaleString('en-IN') : '—')
const fmtArpu = (rev, count) => count > 0 ? `₹${Math.round(rev / count).toLocaleString('en-IN')}` : '—'

const delta = (curr, base) => {
  if (!base || base === 0) return null
  return ((curr - base) / base) * 100
}
const DeltaBadge = ({ value }) => {
  if (value === null || value === undefined) return <span className="text-gray-300 text-xs">—</span>
  const up = value >= 0
  return (
    <span className={`text-xs font-bold ${up ? 'text-emerald-600' : 'text-red-500'}`}>
      {up ? '↑' : '↓'}{Math.abs(value).toFixed(1)}%
    </span>
  )
}

// ── Constants ──────────────────────────────────────────────────────────────
const PRODUCTS = ['Product A', 'Product B', 'Product C', 'Product D']
const PRODUCT_DOT = {
  'Product A': 'bg-blue-500',
  'Product B':     'bg-purple-500',
  'Product C':    'bg-cyan-500',
  'Product D':     'bg-amber-500',
}

const QUARTERS = ['Q1 (Apr–Jun)', 'Q2 (Jul–Sep)', 'Q3 (Oct–Dec)', 'Q4 (Jan–Mar)']
const QUARTER_MONTHS = {
  'Q1 (Apr–Jun)':  ['Apr', 'May', 'Jun'],
  'Q2 (Jul–Sep)':  ['Jul', 'Aug', 'Sep'],
  'Q3 (Oct–Dec)':  ['Oct', 'Nov', 'Dec'],
  'Q4 (Jan–Mar)':  ['Jan', 'Feb', 'Mar'],
}

// Palette for compare columns (up to 4)
const COL_COLORS = [
  { bg: 'bg-blue-600',   light: 'bg-blue-50',   border: 'border-blue-200',   text: 'text-blue-700',   pill: 'bg-blue-100 text-blue-700'   },
  { bg: 'bg-violet-600', light: 'bg-violet-50',  border: 'border-violet-200', text: 'text-violet-700', pill: 'bg-violet-100 text-violet-700' },
  { bg: 'bg-emerald-600',light: 'bg-emerald-50', border: 'border-emerald-200',text: 'text-emerald-700',pill: 'bg-emerald-100 text-emerald-700'},
  { bg: 'bg-orange-500', light: 'bg-orange-50',  border: 'border-orange-200', text: 'text-orange-700', pill: 'bg-orange-100 text-orange-700' },
]

// ── Metric Card ────────────────────────────────────────────────────────────
function MetricCard({ label, value, fmtValue, baseValue, color, isBase }) {
  const d = isBase ? null : delta(value, baseValue)
  return (
    <div className="flex items-center justify-between py-2.5">
      <span className="text-xs text-gray-500">{label}</span>
      <div className="flex items-center gap-2">
        <span className={`text-sm font-bold ${color.text}`}>{fmtValue}</span>
        {!isBase && <DeltaBadge value={d} />}
        {isBase && (
          <span className="text-[10px] text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded-full">base</span>
        )}
      </div>
    </div>
  )
}

// ── Single Compare Column ──────────────────────────────────────────────────
function CompareColumn({ subject, data, baseData, color, isBase }) {
  const rev  = data?.revenue    || 0
  const adm  = data?.admissions || 0
  const arpu = adm > 0 ? rev / adm : 0

  const bRev  = baseData?.revenue    || 0
  const bAdm  = baseData?.admissions || 0
  const bArpu = bAdm > 0 ? bRev / bAdm : 0

  return (
    <div className={`flex-1 min-w-0 rounded-2xl border-2 ${color.border} ${color.light} overflow-hidden`}>
      {/* Column header */}
      <div className={`${color.bg} px-4 py-3`}>
        <p className="text-xs text-white/70 font-medium truncate">{subject.type || ''}</p>
        <p className="text-sm font-bold text-white leading-tight">{subject.label}</p>
        {isBase && (
          <span className="inline-block mt-1 text-[10px] bg-white/20 text-white px-2 py-0.5 rounded-full">
            Base
          </span>
        )}
      </div>

      {/* Main KPIs */}
      <div className="px-4 py-1 divide-y divide-gray-100">
        <MetricCard
          label="Revenue"
          value={rev}
          fmtValue={fmtRev(rev)}
          baseValue={bRev}
          color={color}
          isBase={isBase}
        />
        <MetricCard
          label="Admissions"
          value={adm}
          fmtValue={fmtNum(adm)}
          baseValue={bAdm}
          color={color}
          isBase={isBase}
        />
        <MetricCard
          label="ARPU"
          value={arpu}
          fmtValue={fmtArpu(rev, adm)}
          baseValue={bArpu}
          color={color}
          isBase={isBase}
        />
      </div>

      {/* Product breakdown */}
      <div className="px-4 pb-3 pt-1 border-t border-gray-100 mt-1">
        <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide mb-2">By Product</p>
        <div className="space-y-2">
          {PRODUCTS.map((prod) => {
            const pRev  = data?.products?.[prod]?.revenue    || 0
            const pAdm  = data?.products?.[prod]?.admissions || 0
            const bpRev = baseData?.products?.[prod]?.revenue || 0
            if (pRev === 0 && pAdm === 0) return null
            const d = isBase ? null : delta(pRev, bpRev)
            return (
              <div key={prod} className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <div className={`w-1.5 h-1.5 rounded-full ${PRODUCT_DOT[prod]}`} />
                  <span className="text-[11px] text-gray-600 truncate max-w-[80px]">{prod.replace('SG-', '')}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-gray-700">{fmtRev(pRev)}</span>
                  <DeltaBadge value={d} />
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

// ── Mode Toggle ────────────────────────────────────────────────────────────
function ModeTab({ active, onClick, children }) {
  return (
    <button
      onClick={onClick}
      className={`px-4 py-2 text-xs font-semibold rounded-lg transition-all ${
        active
          ? 'bg-blue-600 text-white shadow-sm'
          : 'text-gray-500 hover:text-gray-700 hover:bg-gray-100'
      }`}
    >
      {children}
    </button>
  )
}

// ── Main Component ─────────────────────────────────────────────────────────
/**
 * Props:
 *   centres: string[]                 — list of all centre names
 *   getData: (centre, period) => {    — function to get aggregated data
 *     revenue: number,
 *     admissions: number,
 *     products: { [name]: { revenue, admissions } }
 *   }
 *   currentFY: string                 — e.g. "FY 25 - 26"
 */
export default function CompareMode({ centres = [], getData, currentFY = 'FY 25 - 26' }) {
  // ── Compare mode: 'centre' | 'period' ─────────────────────────────────
  const [mode, setMode] = useState('centre')

  // ── Period granularity: 'month' | 'quarter' ───────────────────────────
  const [periodGrain, setPeriodGrain] = useState('month')

  // ── Centre vs Centre state ─────────────────────────────────────────────
  const [selectedCentres, setSelectedCentres] = useState([])
  const [cvPeriod, setCvPeriod] = useState('Mar') // which month/quarter to view

  // ── Period vs Period state ─────────────────────────────────────────────
  const [pvpCentre, setPvpCentre] = useState('')
  const [selectedPeriods, setSelectedPeriods] = useState([])

  const periodOptions = periodGrain === 'month' ? MONTHS : QUARTERS

  // ── Helpers ───────────────────────────────────────────────────────────
  const toggleCentre = (c) => {
    setSelectedCentres(prev =>
      prev.includes(c)
        ? prev.filter(x => x !== c)
        : prev.length < 4 ? [...prev, c] : prev
    )
  }
  const togglePeriod = (p) => {
    setSelectedPeriods(prev =>
      prev.includes(p)
        ? prev.filter(x => x !== p)
        : prev.length < 4 ? [...prev, p] : prev
    )
  }

  // ── Build compare columns ──────────────────────────────────────────────
  const columns = useMemo(() => {
    if (mode === 'centre') {
      return selectedCentres.map((c, i) => ({
        key: c,
        subject: { label: c, type: '' },
        data: getData ? getData(c, cvPeriod) : null,
        isBase: i === 0,
        color: COL_COLORS[i],
      }))
    } else {
      // Period vs Period
      return selectedPeriods.map((p, i) => ({
        key: p,
        subject: { label: p, type: pvpCentre },
        data: getData ? getData(pvpCentre, p) : null,
        isBase: i === 0,
        color: COL_COLORS[i],
      }))
    }
  }, [mode, selectedCentres, selectedPeriods, cvPeriod, pvpCentre, getData])

  const baseData = columns[0]?.data || null

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-gray-100">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-gray-800">Compare Mode</h3>
            <p className="text-xs text-gray-400 mt-0.5">
              Revenue · Admissions · ARPU — all together with % delta
            </p>
          </div>
          {/* Mode tabs */}
          <div className="flex items-center gap-1 bg-gray-100 rounded-xl p-1">
            <ModeTab active={mode === 'centre'} onClick={() => setMode('centre')}>
              Centre vs Centre
            </ModeTab>
            <ModeTab active={mode === 'period'} onClick={() => setMode('period')}>
              Period vs Period
            </ModeTab>
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="px-5 py-3 bg-gray-50/60 border-b border-gray-100">
        {mode === 'centre' ? (
          <div className="flex flex-wrap items-center gap-4">
            {/* Period selector for centre mode */}
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-gray-500">Period:</span>
              <div className="flex items-center gap-1 bg-white border border-gray-200 rounded-lg p-1">
                <button
                  onClick={() => setPeriodGrain('month')}
                  className={`text-xs px-2.5 py-1 rounded-md font-medium transition-all ${periodGrain === 'month' ? 'bg-blue-600 text-white' : 'text-gray-500 hover:bg-gray-100'}`}
                >
                  Month
                </button>
                <button
                  onClick={() => setPeriodGrain('quarter')}
                  className={`text-xs px-2.5 py-1 rounded-md font-medium transition-all ${periodGrain === 'quarter' ? 'bg-blue-600 text-white' : 'text-gray-500 hover:bg-gray-100'}`}
                >
                  Quarter
                </button>
              </div>
              <select
                className="text-xs border border-gray-200 rounded-lg px-3 py-1.5 bg-white text-gray-700 font-medium"
                value={cvPeriod}
                onChange={e => setCvPeriod(e.target.value)}
              >
                {periodOptions.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>

            {/* Centre picker */}
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-semibold text-gray-500">Centres (max 4):</span>
              <div className="flex flex-wrap gap-1.5">
                {centres.map(c => (
                  <button
                    key={c}
                    onClick={() => toggleCentre(c)}
                    className={`text-xs px-2.5 py-1 rounded-full border font-medium transition-all ${
                      selectedCentres.includes(c)
                        ? `${COL_COLORS[selectedCentres.indexOf(c)]?.pill || 'bg-blue-100 text-blue-700'} border-transparent`
                        : 'bg-white border-gray-200 text-gray-500 hover:border-gray-400'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-4">
            {/* Centre picker for period mode */}
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-gray-500">Centre:</span>
              <select
                className="text-xs border border-gray-200 rounded-lg px-3 py-1.5 bg-white text-gray-700 font-medium"
                value={pvpCentre}
                onChange={e => setPvpCentre(e.target.value)}
              >
                <option value="">Select centre…</option>
                {centres.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>

            {/* Period granularity */}
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 bg-white border border-gray-200 rounded-lg p-1">
                <button
                  onClick={() => { setPeriodGrain('month'); setSelectedPeriods([]) }}
                  className={`text-xs px-2.5 py-1 rounded-md font-medium transition-all ${periodGrain === 'month' ? 'bg-blue-600 text-white' : 'text-gray-500 hover:bg-gray-100'}`}
                >
                  Month
                </button>
                <button
                  onClick={() => { setPeriodGrain('quarter'); setSelectedPeriods([]) }}
                  className={`text-xs px-2.5 py-1 rounded-md font-medium transition-all ${periodGrain === 'quarter' ? 'bg-blue-600 text-white' : 'text-gray-500 hover:bg-gray-100'}`}
                >
                  Quarter
                </button>
              </div>
            </div>

            {/* Period picker */}
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-semibold text-gray-500">Periods (max 4):</span>
              <div className="flex flex-wrap gap-1.5">
                {periodOptions.map(p => (
                  <button
                    key={p}
                    onClick={() => togglePeriod(p)}
                    className={`text-xs px-2.5 py-1 rounded-full border font-medium transition-all ${
                      selectedPeriods.includes(p)
                        ? `${COL_COLORS[selectedPeriods.indexOf(p)]?.pill || 'bg-blue-100 text-blue-700'} border-transparent`
                        : 'bg-white border-gray-200 text-gray-500 hover:border-gray-400'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Compare columns */}
      <div className="p-5">
        {columns.length === 0 ? (
          <div className="text-center py-12">
            <div className="text-3xl mb-3">
              {mode === 'centre' ? '🏢' : '📅'}
            </div>
            <p className="text-sm font-semibold text-gray-500">
              {mode === 'centre'
                ? 'Select 2–4 centres above to compare'
                : pvpCentre
                  ? 'Select 2–4 periods to compare'
                  : 'Select a centre, then pick periods to compare'
              }
            </p>
            <p className="text-xs text-gray-400 mt-1">
              Revenue · Admissions · ARPU will appear side by side with % delta
            </p>
          </div>
        ) : (
          <div className="flex gap-4 overflow-x-auto pb-1">
            {columns.map((col) => (
              <CompareColumn
                key={col.key}
                subject={col.subject}
                data={col.data}
                baseData={baseData}
                color={col.color}
                isBase={col.isBase}
              />
            ))}
          </div>
        )}

        {/* Delta note */}
        {columns.length >= 2 && (
          <p className="text-[10px] text-gray-400 text-center mt-4">
            % change calculated against <span className="font-semibold">{columns[0].subject.label}</span> (first selected = base)
          </p>
        )}
      </div>
    </div>
  )
}
