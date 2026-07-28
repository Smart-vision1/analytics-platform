import React, { useState } from 'react'
import {
  ComposedChart, Line, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer
} from 'recharts'

// ── Formatters (inline so file is self-contained) ─────────────────────────
const fmtRev = (v) => {
  if (!v && v !== 0) return '—'
  if (v >= 1e7) return `₹${(v / 1e7).toFixed(2)} Cr`
  if (v >= 1e5) return `₹${(v / 1e5).toFixed(1)} L`
  return `₹${v.toLocaleString('en-IN')}`
}
const fmtRevAxis = (v) => {
  if (v >= 1e7) return `${(v / 1e7).toFixed(1)}Cr`
  if (v >= 1e5) return `${(v / 1e5).toFixed(0)}L`
  return v
}
const fmtNum = (v) => (v ?? 0).toLocaleString('en-IN')
const growthColor = (g) => (g > 0 ? '#16a34a' : g < 0 ? '#dc2626' : '#6b7280')
const growthLabel = (g) => {
  if (g === null || g === undefined) return null
  return `${g >= 0 ? '↑' : '↓'}${Math.abs(g).toFixed(1)}%`
}

// ── Custom Tooltip ─────────────────────────────────────────────────────────
const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null

  const rev       = payload.find(p => p.dataKey === 'revenue')?.value ?? 0
  const prevRev   = payload.find(p => p.dataKey === 'prevRevenue')?.value ?? 0
  const prevPrevRev = payload.find(p => p.dataKey === 'prevPrevRevenue')?.value
  const adm       = payload.find(p => p.dataKey === 'admissions')?.value ?? 0
  const prevAdm   = payload.find(p => p.dataKey === 'prevAdmissions')?.value ?? 0

  const revGrowth = prevRev > 0 ? ((rev - prevRev) / prevRev) * 100 : null
  const admGrowth = prevAdm > 0 ? ((adm - prevAdm) / prevAdm) * 100 : null

  return (
    <div className="bg-white border border-gray-200 rounded-xl shadow-xl p-4 min-w-[220px]">
      <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-3">{label}</p>

      {/* Revenue row */}
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <div className="w-2.5 h-2.5 rounded-full bg-blue-600" />
          <span className="text-xs text-gray-600">Revenue</span>
        </div>
        <div className="text-right">
          <span className="text-sm font-bold text-gray-800">{fmtRev(rev)}</span>
          {revGrowth !== null && (
            <span className="ml-2 text-xs font-semibold" style={{ color: growthColor(revGrowth) }}>
              {growthLabel(revGrowth)}
            </span>
          )}
        </div>
      </div>

      {/* Prev year revenue */}
      {prevRev > 0 && (
        <div className="flex items-center justify-between mb-1 opacity-60">
          <span className="text-xs text-gray-500 ml-4">Prev year</span>
          <span className="text-xs text-gray-500">{fmtRev(prevRev)}</span>
        </div>
      )}
      {prevPrevRev > 0 && (
        <div className="flex items-center justify-between mb-3 opacity-40">
          <span className="text-xs text-gray-400 ml-4">2 years ago</span>
          <span className="text-xs text-gray-400">{fmtRev(prevPrevRev)}</span>
        </div>
      )}

      {/* Divider */}
      <div className="border-t border-gray-100 my-2" />

      {/* Admissions row */}
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <div className="w-2.5 h-2.5 rounded bg-emerald-500" />
          <span className="text-xs text-gray-600">Admissions</span>
        </div>
        <div className="text-right">
          <span className="text-sm font-bold text-gray-800">{fmtNum(adm)}</span>
          {admGrowth !== null && (
            <span className="ml-2 text-xs font-semibold" style={{ color: growthColor(admGrowth) }}>
              {growthLabel(admGrowth)}
            </span>
          )}
        </div>
      </div>
      {prevAdm > 0 && (
        <div className="flex items-center justify-between opacity-60">
          <span className="text-xs text-gray-500 ml-4">Prev year</span>
          <span className="text-xs text-gray-500">{fmtNum(prevAdm)}</span>
        </div>
      )}
    </div>
  )
}

// ── Custom Legend ──────────────────────────────────────────────────────────
const CustomLegend = ({ showAdmissions, onToggleAdmissions, showThirdYear }) => (
  <div className="flex items-center justify-center gap-6 mt-1 flex-wrap">
    <div className="flex items-center gap-2">
      <div className="w-6 h-0.5 bg-blue-600 rounded" />
      <span className="text-xs text-gray-600">Revenue (this year)</span>
    </div>
    <div className="flex items-center gap-2">
      <div className="w-6 h-0.5 bg-blue-300 rounded border-dashed" style={{ borderTop: '2px dashed #93c5fd', height: 0 }} />
      <span className="text-xs text-gray-400">Revenue (prev year)</span>
    </div>
    {showThirdYear && (
      <div className="flex items-center gap-2">
        <div className="w-6 h-0.5 rounded" style={{ borderTop: '2px dashed #d1d5db', height: 0 }} />
        <span className="text-xs text-gray-300">2 years ago</span>
      </div>
    )}
    <button
      onClick={onToggleAdmissions}
      className={`flex items-center gap-2 px-3 py-1 rounded-full text-xs font-medium border transition-all ${
        showAdmissions
          ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
          : 'bg-gray-50 border-gray-200 text-gray-400'
      }`}
    >
      <div className="w-3 h-3 rounded-sm bg-emerald-500 opacity-70" />
      Admissions
    </button>
  </div>
)

// ── YoY Growth Labels on line dots ────────────────────────────────────────
const CustomDot = ({ cx, cy, payload, dataKey }) => {
  if (dataKey !== 'revenue' || !payload.prevRevenue || !payload.revenue) return null
  const g = ((payload.revenue - payload.prevRevenue) / payload.prevRevenue) * 100
  const color = growthColor(g)
  const label = growthLabel(g)
  return (
    <g>
      <circle cx={cx} cy={cy} r={4} fill="#2563eb" stroke="#fff" strokeWidth={2} />
      <text
        x={cx}
        y={cy - 12}
        textAnchor="middle"
        fontSize={9}
        fontWeight="600"
        fill={color}
      >
        {label}
      </text>
    </g>
  )
}

// ── Main Component ─────────────────────────────────────────────────────────
/**
 * Props:
 *   data: Array<{
 *     month: string,          // e.g. "Apr", "May"
 *     revenue: number,
 *     prevRevenue: number,
 *     admissions: number,     // classroom count for current year
 *     prevAdmissions: number  // classroom count for prev year
 *   }>
 */
export default function RevenueChart({ data = [], prevPrevFY = null }) {
  // prevPrevFY: optional array with same shape as data but for 2 years ago
  const [showAdmissions, setShowAdmissions] = useState(true)

  // Merge prevPrevFY into main data array as prevPrevRevenue field
  const chartData = React.useMemo(() => {
    if (!prevPrevFY?.length) return data
    return data.map((d, i) => ({ ...d, prevPrevRevenue: prevPrevFY[i]?.revenue || 0 }))
  }, [data, prevPrevFY])

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-sm font-bold text-gray-800">Monthly Revenue Trend</h3>
          <p className="text-xs text-gray-400 mt-0.5">Revenue vs previous year · Admissions count</p>
        </div>
      </div>

      {/* Chart */}
      <ResponsiveContainer width="100%" height={280}>
        <ComposedChart data={chartData} margin={{ top: 20, right: 20, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" vertical={false} />

          <XAxis
            dataKey="month"
            tick={{ fontSize: 11, fill: '#9ca3af' }}
            axisLine={false}
            tickLine={false}
          />

          {/* Left Y — Revenue */}
          <YAxis
            yAxisId="rev"
            orientation="left"
            tickFormatter={fmtRevAxis}
            tick={{ fontSize: 10, fill: '#9ca3af' }}
            axisLine={false}
            tickLine={false}
            width={52}
          />

          {/* Right Y — Admissions (only when visible) */}
          {showAdmissions && (
            <YAxis
              yAxisId="adm"
              orientation="right"
              tickFormatter={(v) => v.toLocaleString('en-IN')}
              tick={{ fontSize: 10, fill: '#10b981' }}
              axisLine={false}
              tickLine={false}
              width={40}
            />
          )}

          <Tooltip content={<CustomTooltip />} cursor={{ stroke: '#e5e7eb', strokeWidth: 1 }} />

          {/* 2 years ago — very faint, optional */}
          {prevPrevFY?.length > 0 && (
            <Line
              yAxisId="rev"
              type="monotone"
              dataKey="prevPrevRevenue"
              stroke="#e5e7eb"
              strokeWidth={1}
              strokeDasharray="3 5"
              dot={false}
              activeDot={false}
              name="2 Years Ago"
            />
          )}

          {/* Prev year revenue — dashed, behind */}
          <Line
            yAxisId="rev"
            type="monotone"
            dataKey="prevRevenue"
            stroke="#bfdbfe"
            strokeWidth={1.5}
            strokeDasharray="4 4"
            dot={false}
            activeDot={false}
            name="Prev Year Revenue"
          />

          {/* Current year revenue — bold line with growth dots */}
          <Line
            yAxisId="rev"
            type="monotone"
            dataKey="revenue"
            stroke="#2563eb"
            strokeWidth={2.5}
            dot={<CustomDot />}
            activeDot={{ r: 6, fill: '#2563eb', stroke: '#fff', strokeWidth: 2 }}
            name="Revenue"
          />

          {/* Admissions bars */}
          {showAdmissions && (
            <Bar
              yAxisId="adm"
              dataKey="admissions"
              fill="#10b981"
              opacity={0.25}
              radius={[3, 3, 0, 0]}
              name="Admissions"
              barSize={18}
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>

      {/* Legend */}
      <CustomLegend
        showAdmissions={showAdmissions}
        onToggleAdmissions={() => setShowAdmissions(s => !s)}
        showThirdYear={prevPrevFY?.length > 0}
      />
    </div>
  )
}
