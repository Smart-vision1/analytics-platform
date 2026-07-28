import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { useConfig } from '../../context/ConfigContext'
import { fetchPeriodSummary, fetchFilterOptions } from '../../services/comparisonService'

const MONTHS = ['Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec','Jan','Feb','Mar']
const DAYS = Array.from({ length: 31 }, (_, i) => String(i + 1))
const QUARTER_MONTHS = { Q1: ['Apr','May','Jun'], Q2: ['Jul','Aug','Sep'], Q3: ['Oct','Nov','Dec'], Q4: ['Jan','Feb','Mar'] }

const PERIOD_STYLES = [
  { pill: 'bg-blue-600 text-white', pillOff: 'text-blue-300/60 hover:text-blue-200', label: 'text-blue-400', tag: 'A' },
  { pill: 'bg-emerald-600 text-white', pillOff: 'text-emerald-300/60 hover:text-emerald-200', label: 'text-emerald-400', tag: 'B' },
  { pill: 'bg-amber-600 text-white', pillOff: 'text-amber-300/60 hover:text-amber-200', label: 'text-amber-400', tag: 'C' },
]

function MultiSelect({ label, options, selected, onChange, placeholder = 'Search...' }) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const btnRef = useRef(null)
  const dropRef = useRef(null)
  const [pos, setPos] = useState({ top: 0, left: 0 })

  const updatePos = useCallback(() => {
    if (btnRef.current) {
      const r = btnRef.current.getBoundingClientRect()
      setPos({ top: r.bottom + 4, left: r.left })
    }
  }, [])

  useEffect(() => {
    if (!open) return
    updatePos()
    const h = e => {
      if (btnRef.current?.contains(e.target) || dropRef.current?.contains(e.target)) return
      setOpen(false); setSearch('')
    }
    document.addEventListener('mousedown', h)
    window.addEventListener('scroll', updatePos, true)
    window.addEventListener('resize', updatePos)
    return () => {
      document.removeEventListener('mousedown', h)
      window.removeEventListener('scroll', updatePos, true)
      window.removeEventListener('resize', updatePos)
    }
  }, [open, updatePos])

  const filtered = options.filter(o => (o || '').toLowerCase().includes(search.toLowerCase()))

  const toggle = (opt) => {
    onChange(selected.includes(opt) ? selected.filter(s => s !== opt) : [...selected, opt])
  }

  const selectAll = () => {
    onChange(options.every(o => selected.includes(o)) ? [] : [...options])
  }

  const dropdown = open && createPortal(
    <div ref={dropRef} style={{
      position: 'fixed', top: pos.top, left: pos.left, width: 300,
      zIndex: 9999, borderRadius: 10,
      boxShadow: '0 8px 32px rgba(0,0,0,0.3)', overflow: 'hidden'
    }} className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700">
      <div style={{ padding: '8px 10px', borderBottom: '1px solid' }} className="border-gray-200 dark:border-slate-700">
        <input
          autoFocus type="text" value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder={placeholder}
          style={{ width: '100%', fontSize: 13, borderRadius: 6, padding: '7px 10px', outline: 'none', border: '1px solid' }}
          className="bg-white dark:bg-slate-800 border-gray-300 dark:border-slate-600 text-gray-900 dark:text-gray-100"
        />
      </div>
      <div style={{ padding: '6px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid' }}
        className="bg-gray-50 dark:bg-slate-800 border-gray-200 dark:border-slate-700">
        <span style={{ fontSize: 12, fontWeight: 600 }} className="text-gray-600 dark:text-gray-300">
          {selected.length} of {options.length} selected
        </span>
        <button onClick={selectAll} style={{ fontSize: 12, fontWeight: 600, cursor: 'pointer', background: 'none', border: 'none' }}
          className="text-blue-600 dark:text-blue-400 hover:underline">
          {options.every(o => selected.includes(o)) ? 'Clear all' : 'Select all'}
        </button>
      </div>
      <div style={{ maxHeight: 260, overflowY: 'auto' }}>
        {filtered.map(o => (
          <label key={o} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 12px', cursor: 'pointer' }}
            className="hover:bg-blue-50 dark:hover:bg-slate-800 text-gray-800 dark:text-gray-200">
            <input type="checkbox" checked={selected.includes(o)} onChange={() => toggle(o)}
              style={{ width: 16, height: 16, accentColor: '#2563eb' }} />
            <span style={{ fontSize: 13 }}>{o}</span>
          </label>
        ))}
        {filtered.length === 0 && (
          <p style={{ fontSize: 13, padding: 20, textAlign: 'center' }} className="text-gray-400">No matches</p>
        )}
      </div>
    </div>,
    document.body
  )

  const chipLabel = selected.length === 0 || selected.length === options.length
    ? `All ${label}` : `${selected.length} ${label.toLowerCase()}`
  const isFiltered = selected.length > 0 && selected.length < options.length

  return (
    <div>
      <button ref={btnRef} onClick={() => setOpen(o => !o)}
        style={{ fontSize: 13, padding: '6px 12px', borderRadius: 8, minWidth: 120, display: 'flex', alignItems: 'center', gap: 6, border: '1px solid', cursor: 'pointer', background: 'transparent' }}
        className={isFiltered
          ? 'border-blue-500 text-blue-600 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/30 font-semibold'
          : 'border-gray-300 dark:border-slate-600 text-gray-700 dark:text-gray-300 hover:border-gray-400'}>
        <span style={{ flex: 1, textAlign: 'left' }}>{chipLabel}</span>
        <svg width="10" height="6" viewBox="0 0 10 6" fill="none" style={{ flexShrink: 0 }}>
          <path d={open ? 'M9 5L5 1L1 5' : 'M1 1L5 5L9 1'} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </button>
      {dropdown}
    </div>
  )
}

function SortIcon({ dir }) {
  if (!dir) return (
    <svg width="8" height="12" viewBox="0 0 8 12" fill="none" style={{ opacity: 0.25, marginLeft: 4 }}>
      <path d="M4 0L7 4H1L4 0Z" fill="currentColor"/>
      <path d="M4 12L1 8H7L4 12Z" fill="currentColor"/>
    </svg>
  )
  return (
    <svg width="8" height="12" viewBox="0 0 8 12" fill="none" style={{ marginLeft: 4 }}>
      <path d="M4 0L7 4H1L4 0Z" fill={dir === 'asc' ? '#3b82f6' : 'none'} stroke={dir === 'asc' ? 'none' : 'currentColor'} strokeWidth="0.5"/>
      <path d="M4 12L1 8H7L4 12Z" fill={dir === 'desc' ? '#3b82f6' : 'none'} stroke={dir === 'desc' ? 'none' : 'currentColor'} strokeWidth="0.5"/>
    </svg>
  )
}

function PeriodRow({ period, index, years, style, onChange }) {
  const s = style
  const { fy, quarters, months } = period
  const availableMonths = quarters.length > 0
    ? quarters.flatMap(q => QUARTER_MONTHS[q] || [])
    : MONTHS

  const toggleQ = (q) => {
    const next = quarters.includes(q) ? quarters.filter(x => x !== q) : [...quarters, q]
    const newAvail = next.length > 0 ? next.flatMap(qx => QUARTER_MONTHS[qx] || []) : MONTHS
    onChange({ ...period, quarters: next, months: months.filter(m => newAvail.includes(m)) })
  }

  const toggleM = (m) => {
    onChange({ ...period, months: months.includes(m) ? months.filter(x => x !== m) : [...months, m] })
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', width: 70, flexShrink: 0 }} className={s.label}>
        PERIOD {s.tag}
      </span>
      <select value={fy} onChange={e => onChange({ ...period, fy: e.target.value })}
        style={{ fontSize: 13, padding: '5px 8px', borderRadius: 6, border: '1px solid', cursor: 'pointer', background: 'transparent' }}
        className="border-slate-600 text-gray-100 bg-slate-900">
        {years.map(y => <option key={y} value={y}>{y}</option>)}
      </select>

      <div style={{ width: 1, height: 20, background: '#334155' }} />

      <div style={{ display: 'flex', gap: 2 }}>
        {['Q1','Q2','Q3','Q4'].map(q => (
          <button key={q} onClick={() => toggleQ(q)}
            style={{ fontSize: 11, fontWeight: 600, padding: '4px 8px', borderRadius: 5, border: 'none', cursor: 'pointer', transition: 'all 0.15s' }}
            className={quarters.includes(q) ? s.pill : `bg-transparent ${s.pillOff}`}>
            {q}
          </button>
        ))}
      </div>

      <div style={{ width: 1, height: 20, background: '#334155' }} />

      <div style={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
        {availableMonths.map(m => (
          <button key={m} onClick={() => toggleM(m)}
            style={{ fontSize: 11, fontWeight: 500, padding: '4px 7px', borderRadius: 5, border: 'none', cursor: 'pointer', transition: 'all 0.15s' }}
            className={months.includes(m) ? s.pill : `bg-transparent ${s.pillOff}`}>
            {m}
          </button>
        ))}
      </div>
    </div>
  )
}

function getPeriodLabel(period) {
  const fyShort = period.fy.replace('FY ', '')
  if (period.months.length > 0 && period.months.length <= 4) {
    return { main: fyShort, sub: period.months.join(', ') }
  }
  if (period.quarters.length > 0) {
    return { main: fyShort, sub: period.quarters.join(', ') }
  }
  return { main: fyShort, sub: 'Full Year' }
}

function mergePeriods(periodResults) {
  const map = {}
  periodResults.forEach((rows, idx) => {
    rows.forEach(r => {
      const key = `${r.centre_name || ''}||${r.product || ''}||${r.category || ''}`
      if (!map[key]) map[key] = { centre_name: r.centre_name, product: r.product, category: r.category }
      map[key][`rev_${idx}`] = Number(r.revenue) || 0
      map[key][`adm_${idx}`] = Number(r.admissions) || 0
    })
  })
  return Object.values(map).map(row => {
    periodResults.forEach((_, idx) => {
      if (!row[`rev_${idx}`]) row[`rev_${idx}`] = 0
      if (!row[`adm_${idx}`]) row[`adm_${idx}`] = 0
      const adm = row[`adm_${idx}`]
      row[`arpu_${idx}`] = adm > 0 ? row[`rev_${idx}`] / adm : 0
    })
    return row
  })
}

export default function ComparisonTab() {
  const config = useConfig()
  const years = config?.financialYears?.length ? config.financialYears : ['FY 25 - 26', 'FY 26 - 27', 'FY 24 - 25']

  const [periods, setPeriods] = useState([
    { fy: years[1] || 'FY 25 - 26', quarters: [], months: [] },
    { fy: years[0] || 'FY 26 - 27', quarters: [], months: [] },
  ])
  const [showThird, setShowThird] = useState(false)

  const [selectedCentres, setSelectedCentres] = useState([])
  const [selectedProducts, setSelectedProducts] = useState([])
  const [selectedCategories, setSelectedCategories] = useState([])
  const [selectedDays, setSelectedDays] = useState([])
  const [selectedMode, setSelectedMode] = useState('All')
  const [filterOpts, setFilterOpts] = useState({ centres: [], products: [], categories: [] })

  const [data, setData] = useState([])
  const [loading, setLoading] = useState(false)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [metric, setMetric] = useState('Revenue')
  const [isFullPage, setIsFullPage] = useState(false)
  const [sortCol, setSortCol] = useState(null)
  const [sortDir, setSortDir] = useState(null)

  useEffect(() => {
    fetchFilterOptions().then(opts => {
      setFilterOpts({
        centres: opts.centres.length ? opts.centres : (config.centres || []),
        products: opts.products.length ? opts.products : (config.products || []),
        categories: opts.categories.length ? opts.categories : (config.categories || []),
      })
    }).catch(() => {
      setFilterOpts({ centres: config.centres || [], products: config.products || [], categories: config.categories || [] })
    })
  }, [config])

  useEffect(() => {
    const esc = e => { if (e.key === 'Escape' && isFullPage) setIsFullPage(false) }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [isFullPage])

  const updatePeriod = (idx, val) => setPeriods(prev => prev.map((p, i) => i === idx ? val : p))

  const toggleThird = () => {
    if (showThird) {
      setPeriods(prev => prev.slice(0, 2))
    } else {
      setPeriods(prev => [...prev, { fy: years[2] || 'FY 24 - 25', quarters: [], months: [] }])
    }
    setShowThird(!showThird)
    setData([])
    setHasLoaded(false)
  }

  const getEffectiveMonths = (period) => {
    if (period.months.length > 0) return period.months
    if (period.quarters.length > 0) return period.quarters.flatMap(q => QUARTER_MONTHS[q] || [])
    return []
  }

  const loadData = async () => {
    setLoading(true)
    try {
      const shared = {
        centres: selectedCentres,
        products: selectedProducts,
        categories: selectedCategories,
        days: selectedDays,
        modes: selectedMode !== 'All' ? [selectedMode] : [],
      }
      const results = await Promise.all(
        periods.map(p => fetchPeriodSummary({ fy: p.fy, months: getEffectiveMonths(p), ...shared }))
      )
      setData(mergePeriods(results))
      setHasLoaded(true)
    } catch (err) {
      console.error('[ComparisonTab] load error:', err.message)
    } finally {
      setLoading(false)
    }
  }

  const periodCount = periods.length

  const getVal = useCallback((row, idx) => {
    if (metric === 'Revenue') return row[`rev_${idx}`] || 0
    if (metric === 'Admissions') return row[`adm_${idx}`] || 0
    return row[`arpu_${idx}`] || 0
  }, [metric])

  const getGrowthPct = (left, right) => {
    if (left === 0 && right > 0) return -9999
    if (left === 0) return -99999
    return ((right - left) / left) * 100
  }

  const sortedData = useMemo(() => {
    if (!sortCol || !sortDir) return data
    const sorted = [...data]
    sorted.sort((a, b) => {
      let va, vb
      if (sortCol === 'centre') { va = a.centre_name || ''; vb = b.centre_name || '' }
      else if (sortCol === 'product') { va = a.product || ''; vb = b.product || '' }
      else if (sortCol === 'category') { va = a.category || ''; vb = b.category || '' }
      else if (sortCol.startsWith('val_')) {
        const idx = parseInt(sortCol.split('_')[1])
        va = getVal(a, idx); vb = getVal(b, idx)
      } else if (sortCol.startsWith('growth_')) {
        const [, from, to] = sortCol.split('_').map(Number)
        va = getGrowthPct(getVal(a, from), getVal(a, to))
        vb = getGrowthPct(getVal(b, from), getVal(b, to))
      }
      if (typeof va === 'string') return sortDir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va)
      return sortDir === 'asc' ? (va || 0) - (vb || 0) : (vb || 0) - (va || 0)
    })
    return sorted
  }, [data, sortCol, sortDir, getVal])

  const toggleSort = (col) => {
    if (sortCol === col) {
      if (sortDir === 'asc') setSortDir('desc')
      else { setSortCol(null); setSortDir(null) }
    } else { setSortCol(col); setSortDir('asc') }
  }

  const totals = useMemo(() => {
    const t = {}
    periods.forEach((_, idx) => {
      t[`rev_${idx}`] = 0; t[`adm_${idx}`] = 0
      data.forEach(r => {
        t[`rev_${idx}`] += r[`rev_${idx}`] || 0
        t[`adm_${idx}`] += r[`adm_${idx}`] || 0
      })
      t[`arpu_${idx}`] = t[`adm_${idx}`] > 0 ? t[`rev_${idx}`] / t[`adm_${idx}`] : 0
    })
    return t
  }, [data, periods])

  const getTotalVal = (idx) => {
    if (metric === 'Revenue') return totals[`rev_${idx}`] || 0
    if (metric === 'Admissions') return totals[`adm_${idx}`] || 0
    return totals[`arpu_${idx}`] || 0
  }

  const fmtInt = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })
  const fmtDec = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 })
  const fmtNum = (v, decimals) => v === 0 ? '0' : (decimals ? fmtDec : fmtInt).format(v)

  const renderVal = (v, useDecimals) => (
    <span style={{ fontWeight: 600 }} className={v === 0 ? 'text-gray-500 dark:text-gray-600' : 'text-white'}>
      {fmtNum(v, useDecimals)}
    </span>
  )

  const renderGrowth = (left, right) => {
    if (left === 0 && right > 0) return <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 4 }} className="bg-emerald-500/20 text-emerald-400">NEW</span>
    if (left === 0 && right === 0) return <span className="text-gray-600">—</span>
    const pct = ((right - left) / left) * 100
    if (pct > 0) return <span style={{ fontWeight: 700 }} className="text-emerald-400">▲ {pct.toFixed(1)}%</span>
    if (pct < 0) return <span style={{ fontWeight: 700 }} className="text-red-400">▼ {Math.abs(pct).toFixed(1)}%</span>
    return <span className="text-gray-600">—</span>
  }

  const periodLabels = periods.map(getPeriodLabel)

  const cols = useMemo(() => {
    const base = [
      { key: 'centre', label: 'POS Centre', align: 'left' },
      { key: 'product', label: 'Product', align: 'left' },
      { key: 'category', label: 'Category', align: 'left' },
    ]
    periods.forEach((_, idx) => {
      const pl = periodLabels[idx]
      base.push({ key: `val_${idx}`, label: pl.main, sub: pl.sub, align: 'center' })
      if (idx > 0) {
        base.push({ key: `growth_${idx-1}_${idx}`, label: 'Δ%', sub: `${PERIOD_STYLES[idx-1].tag}→${PERIOD_STYLES[idx].tag}`, align: 'center' })
      }
    })
    return base
  }, [periods, periodLabels])

  const tableMaxH = isFullPage ? 'calc(100vh - 190px)' : '70vh'

  const tableContent = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Filter bar */}
      <div style={{ padding: '14px 16px', borderRadius: 12, border: '1px solid' }}
        className="bg-slate-900 border-slate-700">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {/* Period rows */}
          {periods.map((p, idx) => (
            <PeriodRow key={idx} period={p} index={idx} years={years}
              style={PERIOD_STYLES[idx]}
              onChange={val => updatePeriod(idx, val)} />
          ))}

          {/* Add/remove 3rd period */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button onClick={toggleThird}
              style={{ fontSize: 12, fontWeight: 600, padding: '4px 14px', borderRadius: 6, border: '1px dashed', cursor: 'pointer', background: 'transparent', transition: 'all 0.15s' }}
              className={showThird ? 'border-red-500/50 text-red-400 hover:bg-red-950/30' : 'border-slate-600 text-gray-400 hover:text-white hover:border-slate-400'}>
              {showThird ? '− Remove Period C' : '+ Add Period C'}
            </button>
          </div>

          <div style={{ height: 1 }} className="bg-slate-700" />

          {/* Shared filters */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }} className="text-gray-500">Centres</div>
              <MultiSelect label="Centres" options={filterOpts.centres} selected={selectedCentres} onChange={setSelectedCentres} placeholder="Search centres..." />
            </div>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }} className="text-gray-500">Products</div>
              <MultiSelect label="Products" options={filterOpts.products} selected={selectedProducts} onChange={setSelectedProducts} placeholder="Search products..." />
            </div>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }} className="text-gray-500">Categories</div>
              <MultiSelect label="Categories" options={filterOpts.categories} selected={selectedCategories} onChange={setSelectedCategories} placeholder="Search categories..." />
            </div>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }} className="text-gray-500">Days</div>
              <MultiSelect label="Days" options={DAYS} selected={selectedDays} onChange={setSelectedDays} placeholder="Select days..." />
            </div>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }} className="text-gray-500">Mode</div>
              <div style={{ display: 'flex', borderRadius: 8, overflow: 'hidden', border: '1px solid' }} className="border-slate-600">
                {['All', ...(config?.modes || ['Hybrid','Online','Offline'])].map(m => (
                  <button key={m} onClick={() => setSelectedMode(m)}
                    style={{ fontSize: 12, fontWeight: 500, padding: '6px 10px', border: 'none', cursor: 'pointer', transition: 'all 0.15s' }}
                    className={selectedMode === m ? 'bg-purple-600 text-white' : 'bg-transparent text-gray-400 hover:text-white'}>
                    {m}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'flex-end' }}>
              {hasLoaded && data.length > 0 && (
                <button onClick={() => setIsFullPage(f => !f)}
                  style={{ fontSize: 13, padding: '6px 14px', borderRadius: 8, border: '1px solid', cursor: 'pointer', background: 'transparent' }}
                  className="border-slate-600 text-gray-300 hover:bg-slate-800 hover:text-white">
                  {isFullPage ? '↙ Exit' : '↗ Full Page'}
                </button>
              )}
              <button onClick={loadData} disabled={loading}
                style={{ fontSize: 13, fontWeight: 600, padding: '6px 20px', borderRadius: 8, border: 'none', cursor: 'pointer' }}
                className="bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40">
                {loading ? 'Loading…' : 'Load Comparison'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Metric pills + row count */}
      {hasLoaded && data.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 2, padding: 3, borderRadius: 8 }} className="bg-slate-800">
            {['Revenue', 'Admissions', 'ARPU'].map(m => (
              <button key={m} onClick={() => setMetric(m)}
                style={{ fontSize: 13, fontWeight: 600, padding: '5px 16px', borderRadius: 6, border: 'none', cursor: 'pointer', transition: 'all 0.15s' }}
                className={metric === m ? 'bg-blue-600 text-white shadow-sm' : 'bg-transparent text-gray-400 hover:text-white'}>
                {m}
              </button>
            ))}
          </div>
          <span style={{ fontSize: 12, fontWeight: 500 }} className="text-gray-500">
            {data.length} rows
          </span>
        </div>
      )}

      {/* Loading */}
      {loading && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '80px 0' }}>
          <div style={{ textAlign: 'center' }}>
            <div style={{ width: 32, height: 32, border: '2px solid #3b82f6', borderTopColor: 'transparent', borderRadius: '50%', margin: '0 auto 12px' }} className="animate-spin" />
            <p style={{ fontSize: 13 }} className="text-gray-400">Loading comparison data…</p>
          </div>
        </div>
      )}

      {/* Empty */}
      {!loading && hasLoaded && data.length === 0 && (
        <div style={{ padding: '60px 0', textAlign: 'center', borderRadius: 12, border: '1px solid' }}
          className="bg-slate-900 border-slate-700">
          <p style={{ fontSize: 28, marginBottom: 8 }}>📊</p>
          <p style={{ fontSize: 13 }} className="text-gray-500">No data matches the current filters.</p>
        </div>
      )}

      {/* Table */}
      {!loading && hasLoaded && data.length > 0 && (
        <div style={{ borderRadius: 12, overflow: 'hidden', border: '1px solid' }}
          className="bg-slate-900 border-slate-700">
          <div style={{ maxHeight: tableMaxH, overflowY: 'auto', overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: periodCount === 3 ? 900 : 700 }}>
              <thead>
                <tr style={{ position: 'sticky', top: 0, zIndex: 10 }} className="bg-slate-800">
                  {cols.map(col => (
                    <th key={col.key}
                      onClick={() => toggleSort(col.key)}
                      style={{
                        textAlign: col.align, padding: '12px 14px',
                        fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em',
                        cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap',
                        borderBottom: '1px solid'
                      }}
                      className="text-gray-400 border-slate-700">
                      <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: col.align === 'center' ? 'center' : 'flex-start', width: '100%' }}>
                        <span>
                          {col.label}
                          {col.sub && <span style={{ display: 'block', fontSize: 10, fontWeight: 400, textTransform: 'none', marginTop: 1 }} className="text-gray-500">{col.sub}</span>}
                        </span>
                        <SortIcon dir={sortCol === col.key ? sortDir : null} />
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sortedData.map((row, idx) => (
                  <tr key={idx}
                    style={{ borderBottom: '1px solid' }}
                    className={`${idx % 2 === 0 ? 'bg-slate-900' : 'bg-slate-800/20'} hover:bg-slate-800/60 border-slate-800 transition-colors`}>
                    <td style={{ padding: '9px 14px', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      title={row.centre_name || 'Online'} className={row.centre_name ? 'text-blue-300' : 'text-violet-300 italic'}>
                      {row.centre_name || 'Online'}
                    </td>
                    <td style={{ padding: '9px 14px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      title={row.product || '—'} className="text-purple-300">
                      {row.product || '—'}
                    </td>
                    <td style={{ padding: '9px 14px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      title={row.category || '—'} className="text-amber-300">
                      {row.category || '—'}
                    </td>
                    {periods.map((_, pIdx) => (
                      <React.Fragment key={pIdx}>
                        <td style={{ padding: '9px 14px', textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>
                          {renderVal(getVal(row, pIdx), metric === 'ARPU')}
                        </td>
                        {pIdx > 0 && (
                          <td style={{ padding: '9px 14px', textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>
                            {renderGrowth(getVal(row, pIdx - 1), getVal(row, pIdx))}
                          </td>
                        )}
                      </React.Fragment>
                    ))}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr style={{ position: 'sticky', bottom: 0, zIndex: 10, borderTop: '2px solid' }}
                  className="bg-slate-800 border-slate-600">
                  <td style={{ padding: '11px 14px', fontWeight: 800, fontSize: 13, letterSpacing: '0.02em' }} colSpan={3} className="text-white">
                    Grand Total
                  </td>
                  {periods.map((_, pIdx) => (
                    <React.Fragment key={pIdx}>
                      <td style={{ padding: '11px 14px', textAlign: 'center', fontVariantNumeric: 'tabular-nums', fontWeight: 800 }} className="text-white">
                        {fmtNum(getTotalVal(pIdx), metric === 'ARPU')}
                      </td>
                      {pIdx > 0 && (
                        <td style={{ padding: '11px 14px', textAlign: 'center', fontVariantNumeric: 'tabular-nums', fontWeight: 800 }}>
                          {renderGrowth(getTotalVal(pIdx - 1), getTotalVal(pIdx))}
                        </td>
                      )}
                    </React.Fragment>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </div>
  )

  if (isFullPage) {
    return createPortal(
      <div style={{ position: 'fixed', inset: 0, zIndex: 50, overflow: 'auto', padding: '16px 24px' }}
        className="bg-slate-950 text-gray-100">
        {tableContent}
      </div>,
      document.body
    )
  }

  return <div className="text-gray-100">{tableContent}</div>
}
