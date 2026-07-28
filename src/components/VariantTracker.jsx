import React, { useState, useMemo, useEffect, useRef } from 'react'
import { useConfig } from '../context/ConfigContext'

const MONTHS_ORDER = ['Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec','Jan','Feb','Mar']
const MONTH_NAMES  = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']

// ── Helpers ───────────────────────────────────────────────────────────
function deriveFY(date) {
  const y = date.getFullYear()
  const m = date.getMonth() // 0 = Jan
  if (m >= 3) return `FY ${String(y).slice(-2)} - ${String(y + 1).slice(-2)}`
  return `FY ${String(y - 1).slice(-2)} - ${String(y).slice(-2)}`
}

function isSameDay(a, b) {
  if (!a || !b) return false
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

function isInRange(d, s, e) {
  if (!s || !e) return false
  const dt = d.getTime()
  const lo = Math.min(s.getTime(), e.getTime())
  const hi = Math.max(s.getTime(), e.getTime())
  return dt > lo && dt < hi
}

// ── Single-month day grid ─────────────────────────────────────────────
function MonthGrid({ year, month, startDate, endDate, hoverDate, selecting, onDayClick, onDayHover }) {
  const firstWeekday = new Date(year, month, 1).getDay()
  const daysInMonth  = new Date(year, month + 1, 0).getDate()

  const cells = []
  for (let i = 0; i < firstWeekday; i++) cells.push(null)
  for (let d = 1; d <= daysInMonth; d++) cells.push(d)

  const rangeEnd = selecting && hoverDate ? hoverDate : endDate

  return (
    <div className="w-full">
      <p className="text-center text-[11px] font-semibold text-gray-700 mb-2 tracking-wide uppercase">
        {MONTH_NAMES[month]} {year}
      </p>
      <div className="grid grid-cols-7 text-center">
        {['Su','Mo','Tu','We','Th','Fr','Sa'].map(d => (
          <div key={d} className="text-[10px] text-gray-400 pb-1.5 font-medium">{d}</div>
        ))}
        {cells.map((day, i) => {
          if (day === null) return <div key={`e-${i}`} />
          const thisDate = new Date(year, month, day)
          const isStart  = isSameDay(thisDate, startDate)
          const isEnd    = isSameDay(thisDate, rangeEnd)
          const inRange  = isInRange(thisDate, startDate, rangeEnd)
          return (
            <div
              key={day}
              onClick={() => onDayClick(thisDate)}
              onMouseEnter={() => onDayHover(thisDate)}
              className={[
                'py-1.5 text-xs cursor-pointer select-none leading-none transition-colors',
                isStart || isEnd
                  ? 'bg-blue-600 text-white rounded-full font-semibold'
                  : inRange
                    ? 'bg-blue-100 text-blue-800'
                    : 'text-gray-700 hover:bg-gray-100 rounded-full',
              ].join(' ')}>
              {day}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function formatShortDate(d) {
  if (!d) return ''
  return `${d.getDate()} ${MONTH_NAMES[d.getMonth()]} '${d.getFullYear().toString().slice(-2)}`
}

function formatDateRangeLabel(start, end) {
  if (!start || !end) return 'Select date range'
  const startDay = start.getDate()
  const startMonth = MONTH_NAMES[start.getMonth()]
  const endDay = end.getDate()
  const endMonth = MONTH_NAMES[end.getMonth()]
  const startYear = start.getFullYear()
  const endYear = end.getFullYear()
  if (startYear === endYear) {
    if (startMonth === endMonth) {
      return `${startDay}–${endDay} ${startMonth} ${startYear}`
    }
    return `${startDay} ${startMonth} – ${endDay} ${endMonth} ${startYear}`
  }
  return `${startDay} ${startMonth} ${startYear} – ${endDay} ${endMonth} ${endYear}`
}

// ── Date-range calendar popover ───────────────────────────────────────
function PeriodCalendar({ period, onConfirm }) {
  const [open, setOpen]           = useState(false)
  const ref                       = useRef(null)
  const [viewYear, setViewYear]   = useState(() => new Date().getFullYear())
  const [viewMonth, setViewMonth] = useState(() => new Date().getMonth())
  const [startDate, setStartDate] = useState(null)
  const [endDate,   setEndDate]   = useState(null)
  const [hoverDate, setHoverDate] = useState(null)
  const [selecting, setSelecting] = useState(false)

  useEffect(() => {
    if (!open) return
    const handler = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  const handleOpen = () => {
    if (period.startDate && period.endDate) {
      setStartDate(period.startDate)
      setEndDate(period.endDate)
      setViewYear(period.startDate.getFullYear())
      setViewMonth(period.startDate.getMonth())
    } else {
      setStartDate(null)
      setEndDate(null)
      setViewYear(new Date().getFullYear())
      setViewMonth(new Date().getMonth())
    }
    setSelecting(false)
    setHoverDate(null)
    setOpen(true)
  }

  const handleDayClick = (date) => {
    if (!selecting) {
      setStartDate(date)
      setEndDate(null)
      setSelecting(true)
      setHoverDate(null)
    } else {
      const s = date < startDate ? date : startDate
      const e = date < startDate ? startDate : date
      setStartDate(s)
      setEndDate(e)
      setSelecting(false)
    }
  }

  const handleDone = () => {
    if (!startDate || !endDate) return
    onConfirm({ startDate, endDate })
    setOpen(false)
  }

  const handleReset = () => {
    setStartDate(null)
    setEndDate(null)
    setSelecting(false)
    setHoverDate(null)
  }

  const prevMonth = () => {
    if (viewMonth === 0) { setViewMonth(11); setViewYear(y => y - 1) }
    else setViewMonth(m => m - 1)
  }
  const nextMonth = () => {
    if (viewMonth === 11) { setViewMonth(0); setViewYear(y => y + 1) }
    else setViewMonth(m => m + 1)
  }

  const rightMonth = (viewMonth + 1) % 12
  const rightYear  = viewMonth === 11 ? viewYear + 1 : viewYear

  const triggerLabel = () => {
    return formatDateRangeLabel(period.startDate, period.endDate)
  }

  const selectionSummary = () => {
    if (!startDate) return ''
    if (!endDate) return `${startDate.getDate()} ${MONTH_NAMES[startDate.getMonth()]} → …`
    return formatDateRangeLabel(startDate, endDate)
  }
  return (
    <div ref={ref} className="relative">
      <button
        onClick={handleOpen}
        className="w-full bg-white border border-slate-200 rounded-lg px-4 py-2.5 text-left shadow-sm hover:border-slate-400 transition-colors flex items-center justify-between">
        <span className="font-medium text-gray-700 text-sm">{triggerLabel()}</span>
        <span className="text-gray-400 text-xs ml-2">▾</span>
      </button>

      {open && (
        <div
          className="absolute top-full mt-2 left-0 z-50 bg-white border border-gray-200 rounded-xl shadow-xl p-4"
          style={{ width: '440px' }}>

          <p className="text-sm font-medium text-gray-700 mb-3">Select date range</p>

          <div className="flex items-center justify-between mb-3">
            <button onClick={prevMonth}
              className="w-7 h-7 flex items-center justify-center hover:bg-gray-100 rounded text-gray-500 text-base font-medium">
              ‹
            </button>
            <span className="text-[11px] text-blue-500 font-medium">
              {selecting ? 'Select end date' : 'Select start date'}
            </span>
            <button onClick={nextMonth}
              className="w-7 h-7 flex items-center justify-center hover:bg-gray-100 rounded text-gray-500 text-base font-medium">
              ›
            </button>
          </div>

          <div className="grid grid-cols-2 gap-5">
            <MonthGrid
              year={viewYear} month={viewMonth}
              startDate={startDate} endDate={endDate}
              hoverDate={hoverDate} selecting={selecting}
              onDayClick={handleDayClick}
              onDayHover={d => selecting && setHoverDate(d)}
            />
            <MonthGrid
              year={rightYear} month={rightMonth}
              startDate={startDate} endDate={endDate}
              hoverDate={hoverDate} selecting={selecting}
              onDayClick={handleDayClick}
              onDayHover={d => selecting && setHoverDate(d)}
            />
          </div>

          <div className="flex items-center justify-between mt-4 pt-3 border-t border-gray-100">
            <button onClick={handleReset}
              className="text-xs text-gray-400 hover:text-gray-700 px-2 py-1 rounded hover:bg-gray-100">
              Reset
            </button>
            <span className="text-xs text-blue-600 font-medium">{selectionSummary()}</span>
            <button
              onClick={handleDone}
              disabled={!startDate || !endDate}
              className="text-xs bg-blue-600 hover:bg-blue-700 text-white rounded-lg px-5 py-1.5 font-medium disabled:opacity-40">
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function filterPeriod(rows, period) {
  if (!period.startDate || !period.endDate) return []
  const sMs = period.startDate.getTime()
  const eMs = period.endDate.getTime()
  return rows.filter(r => {
    if (!r.month) return false
    const dMs = r.month.getTime()
    return dMs >= sMs && dMs <= eMs
  })
}


export default function VariantTracker({ rawData }) {
  const { classroomCats } = useConfig()

  const availableFYs = useMemo(
    () => [...new Set(rawData.map(r => r.financialYear))].filter(Boolean).sort(),
    [rawData],
  )

  const [periodA, setPeriodA] = useState({ startDate: null, endDate: null })
  const [periodB, setPeriodB] = useState({ startDate: null, endDate: null })

  useEffect(() => {
    const getStartYear = (fyStr) => {
      const match = fyStr.match(/(\d+)/)
      if (!match) return 2026
      return parseInt('20' + match[1])
    }
    if (availableFYs.length >= 2) {
      const fyA = availableFYs[availableFYs.length - 2]
      const fyB = availableFYs[availableFYs.length - 1]
      const yearA = getStartYear(fyA)
      const yearB = getStartYear(fyB)
      setPeriodA({ startDate: new Date(yearA, 3, 1), endDate: new Date(yearA, 3, 22) })
      setPeriodB({ startDate: new Date(yearB, 3, 1), endDate: new Date(yearB, 3, 22) })
    } else if (availableFYs.length === 1) {
      const fy = availableFYs[0]
      const year = getStartYear(fy)
      setPeriodA({ startDate: new Date(year, 3, 1), endDate: new Date(year, 3, 22) })
      setPeriodB({ startDate: new Date(year, 3, 1), endDate: new Date(year, 3, 22) })
    }
  }, [availableFYs.join(',')])


  const [selCats, setSelCats] = useState([])
  useEffect(() => {
    if (classroomCats.length > 0 && selCats.length === 0) {
      setSelCats(classroomCats.slice(0, 3))
    }
  }, [classroomCats.join(',')])

  const [metric, setMetric] = useState('admissions')

  const tableData = useMemo(() => {
    if (!rawData.length || selCats.length === 0) return []

    const rowsA = filterPeriod(rawData, periodA)
    const rowsB = filterPeriod(rawData, periodB)

    const allPOS = [...new Set(rawData.map(r => r.centre).filter(Boolean))].sort()

    const rows = allPOS.map(pos => {
      const posRowsA = rowsA.filter(r => r.centre === pos)
      const posRowsB = rowsB.filter(r => r.centre === pos)

      const cats = {}
      selCats.forEach(cat => {
        const catRowsA = posRowsA.filter(r => r.category === cat)
        const catRowsB = posRowsB.filter(r => r.category === cat)
        cats[cat] = {
          a: metric === 'admissions'
            ? catRowsA.reduce((s, r) => s + (r.count || 0), 0)
            : catRowsA.reduce((s, r) => s + (r.revenue || 0), 0),
          b: metric === 'admissions'
            ? catRowsB.reduce((s, r) => s + (r.count || 0), 0)
            : catRowsB.reduce((s, r) => s + (r.revenue || 0), 0),
        }
      })

      const totalA = selCats.reduce((s, cat) => s + cats[cat].a, 0)
      const totalB = selCats.reduce((s, cat) => s + cats[cat].b, 0)
      return { pos, cats, totalA, totalB }
    })

    const active = rows.filter(r => r.totalA > 0 || r.totalB > 0)
    active.sort((a, b) => b.totalB - a.totalB)

    const grandTotalA = active.reduce((s, r) => s + r.totalA, 0)
    const grandTotalB = active.reduce((s, r) => s + r.totalB, 0)
    const grandCats = {}
    selCats.forEach(cat => {
      grandCats[cat] = {
        a: active.reduce((s, r) => s + r.cats[cat].a, 0),
        b: active.reduce((s, r) => s + r.cats[cat].b, 0),
      }
    })

    return [
      { pos: 'GRAND TOTAL', cats: grandCats, totalA: grandTotalA, totalB: grandTotalB, isTotal: true },
      ...active,
    ]
  }, [rawData, periodA, periodB, selCats, metric])

  const fmt = (val) => {
    if (metric === 'admissions') return val === 0 ? '0' : val.toLocaleString('en-IN')
    if (val === 0) return '0'
    if (val >= 1_00_00_000) return `₹${(val / 1_00_00_000).toFixed(2)} Cr`
    return `₹${(val / 1_00_000).toFixed(1)} L`
  }

  const cellColor = (a, b) => {
    if (a === 0 && b === 0) return ''
    if (b > a) return 'text-green-600 font-medium'
    if (b < a) return 'text-red-500 font-medium'
    return 'text-gray-500'
  }

  const calculateGrowthBadge = (a, b) => {
    if (a === 0 && b === 0) return <span className="text-gray-300 font-medium">—</span>
    if (a === 0 && b > 0) {
      return (
        <span className="inline-block bg-emerald-50 text-emerald-700 border border-emerald-100 rounded-full px-2 py-0.5 text-[10px] font-bold">
          NEW
        </span>
      )
    }
    const pct = ((b - a) / a) * 100
    if (pct > 0) {
      return (
        <span className="inline-block bg-emerald-50 text-emerald-700 border border-emerald-100 rounded-full px-2 py-0.5 text-[10px] font-bold">
          ▲ +{pct.toFixed(1)}%
        </span>
      )
    } else if (pct < 0) {
      return (
        <span className="inline-block bg-red-50 text-red-600 border border-red-100 rounded-full px-2 py-0.5 text-[10px] font-bold">
          ▼ {pct.toFixed(1)}%
        </span>
      )
    }
    return <span className="text-gray-400 font-medium">—</span>
  }

  return (
    <div className="space-y-6">

      {/* HEADER */}
      <div className="flex items-center justify-between mb-4 bg-white p-4 rounded-xl border border-gray-100 shadow-sm">
        <div>
          <h2 className="text-lg font-bold text-gray-900 tracking-tight">Variant Tracker</h2>
          <p className="text-xs text-gray-400 mt-0.5">
            Compare category performance across two custom time periods
          </p>
        </div>
        <div className="flex bg-gray-100 rounded-xl p-1 transition-all duration-150">
          {['admissions', 'revenue'].map(m => (
            <button key={m}
              onClick={() => setMetric(m)}
              className={`px-5 py-1.5 text-xs font-semibold capitalize transition-all duration-150 rounded-lg
                ${metric === m
                  ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md'
                  : 'text-gray-500 hover:text-gray-700'}`}>
              {m}
            </button>
          ))}
        </div>
      </div>

      {/* PERIOD CARDS — A | VS | B */}
      <div className="grid gap-4 items-stretch" style={{ gridTemplateColumns: '1fr auto 1fr' }}>

        <div className="rounded-xl p-5 border-l-[5px] border-l-slate-500 bg-gradient-to-br from-slate-50 to-slate-100 shadow-md transition-all duration-150 hover:shadow-lg">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className="bg-slate-200 text-slate-600 text-[10px] font-bold rounded-full px-2.5 py-0.5 uppercase tracking-wider">
                PERIOD A
              </span>
              <span className="text-xs text-gray-400 font-medium">Base Period</span>
            </div>
            <span className="text-lg text-slate-400">📅</span>
          </div>
          <PeriodCalendar period={periodA} onConfirm={setPeriodA} />
        </div>

        <div className="flex items-center justify-center px-1">
          <div className="w-10 h-10 rounded-full flex items-center justify-center font-bold text-xs shadow-md bg-white border border-indigo-100 text-indigo-600 ring-4 ring-indigo-50/50 animate-pulse">
            VS
          </div>
        </div>

        <div className="rounded-xl p-5 border-l-[5px] border-l-blue-600 bg-gradient-to-br from-blue-50 to-indigo-50 shadow-md transition-all duration-150 hover:shadow-lg">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className="bg-blue-100 text-blue-700 text-[10px] font-bold rounded-full px-2.5 py-0.5 uppercase tracking-wider">
                PERIOD B
              </span>
              <span className="text-xs text-gray-400 font-medium">Comparison Period</span>
            </div>
            <span className="text-lg text-blue-500">📅</span>
          </div>
          <PeriodCalendar period={periodB} onConfirm={setPeriodB} />
        </div>

      </div>

      {/* CATEGORY PILLS */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
        <div className="flex items-center justify-between mb-3">
          <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">
            Select categories to compare
          </p>
          <span className="px-2.5 py-0.5 bg-blue-50 text-blue-700 border border-blue-100 rounded-full text-xs font-semibold">
            {selCats.length}/5 selected
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {classroomCats.map(cat => {
            const active = selCats.includes(cat)
            const atMax  = selCats.length >= 5
            return (
              <button key={cat}
                disabled={!active && atMax}
                onClick={() => {
                  if (active) {
                    setSelCats(prev => prev.filter(c => c !== cat))
                  } else if (!atMax) {
                    setSelCats(prev => [...prev, cat])
                  }
                }}
                className={`px-3.5 py-2 rounded-lg text-xs border transition-all duration-150 flex items-center gap-1.5 font-medium
                  ${active
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : atMax
                      ? 'bg-gray-50 text-gray-300 border-gray-200 opacity-40 cursor-not-allowed'
                      : 'bg-white text-gray-600 border-gray-200 hover:border-blue-300 hover:text-blue-600'
                  }`}>
                <span>{active ? '✓' : '○'}</span>
                <span>{cat}</span>
              </button>
            )
          })}
        </div>
        {selCats.length === 0 && (
          <p className="text-xs text-red-500 mt-2 font-medium">
            ⚠️ Select at least one category to see data
          </p>
        )}
      </div>

      {/* TABLE */}
      {selCats.length === 0 ? null : tableData.length === 0 ? (
        <div className="text-center py-16 text-gray-400 text-sm bg-white rounded-xl border border-gray-150">
          No data found for the selected periods
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-200 shadow-lg bg-white">
          <div style={{ maxHeight: '65vh', overflowY: 'auto' }}>
            <table className="w-full text-sm border-collapse">

              <thead className="sticky top-0 z-10 bg-white">
                <tr className="bg-gradient-to-r from-gray-50 to-gray-100">
                  <th className="text-left px-4 py-3 text-xs font-bold text-gray-500 uppercase tracking-wide border-b border-gray-200 w-48">
                    POS Centre
                  </th>
                  {selCats.map(cat => (
                    <th key={cat} colSpan={3}
                      className="text-center px-2 py-3 text-xs font-bold text-gray-700 border-b border-l border-gray-200">
                      {cat}
                    </th>
                  ))}
                </tr>
                <tr className="bg-white">
                  <th className="border-b border-gray-200" />
                  {selCats.map(cat => (
                    <React.Fragment key={`${cat}-sub`}>
                      <th className="text-center px-2 py-2 text-[10px] text-gray-400 border-b border-l border-gray-200 font-semibold uppercase tracking-wider">
                        Period A
                      </th>
                      <th className="text-center px-2 py-2 text-[10px] text-blue-600 border-b border-l border-gray-200 font-semibold uppercase tracking-wider">
                        Period B
                      </th>
                      <th className="text-center px-2 py-2 text-[10px] text-indigo-600 border-b border-l border-gray-200 font-semibold uppercase tracking-wider">
                        Growth
                      </th>
                    </React.Fragment>
                  ))}
                </tr>
              </thead>

              <tbody>
                {tableData.map((row, idx) => (
                  <tr key={row.pos}
                    className={
                      row.isTotal
                        ? 'bg-gradient-to-r from-blue-50 to-indigo-50 font-bold border-y border-gray-200 sticky top-[72px] z-[5]'
                        : idx % 2 === 0
                          ? 'bg-white hover:bg-blue-50/30 transition-colors'
                          : 'bg-gray-50/30 hover:bg-blue-50/30 transition-colors'
                    }>
                    <td className={`px-4 py-3 border-b border-gray-100 truncate max-w-[180px] ${row.isTotal ? 'text-gray-900 font-extrabold text-xs' : 'font-semibold text-gray-800'}`}
                      title={row.pos}>
                      {row.pos}
                    </td>
                    {selCats.map(cat => (
                      <React.Fragment key={`${row.pos}-${cat}`}>
                        <td className={`text-center px-2 py-3 border-b border-l border-gray-100 font-mono tabular-nums
                          ${row.isTotal
                            ? 'font-bold text-gray-700'
                            : row.cats[cat].a === 0
                              ? 'text-gray-300'
                              : 'text-gray-500'}`}>
                          {fmt(row.cats[cat].a)}
                        </td>
                        <td className={`text-center px-2 py-3 border-b border-gray-100 font-mono tabular-nums
                          ${row.isTotal ? 'font-bold text-gray-800' : ''}${
                            row.cats[cat].a === 0 && row.cats[cat].b === 0
                              ? 'text-gray-300'
                              : cellColor(row.cats[cat].a, row.cats[cat].b)}`}>
                          {fmt(row.cats[cat].b)}
                        </td>
                        <td className="text-center px-2 py-3 border-b border-l border-gray-100 font-mono tabular-nums">
                          {calculateGrowthBadge(row.cats[cat].a, row.cats[cat].b)}
                        </td>
                      </React.Fragment>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {((periodA.endDate && periodA.endDate.getDate() < 28) || (periodB.endDate && periodB.endDate.getDate() < 28)) && (
        <p className="text-xs text-gray-400">
          * Day range filter applies only where sale_date data is available
        </p>
      )}
    </div>
  )
}
