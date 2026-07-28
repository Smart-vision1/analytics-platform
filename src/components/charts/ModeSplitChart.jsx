import React from 'react'
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts'
import { formatRevenue } from '../../utils/formatters'

const COLORS = {
  'Offline Centres': '#2563eb',
  'Online Team':     '#7c3aed',
  'Offline Product': '#0891b2',
  'Online Product':  '#7c3aed',
}

const CustomTooltip = ({ active, payload }) => {
  if (!active || !payload?.length) return null
  const d = payload[0].payload
  return (
    <div className="bg-white border border-gray-100 rounded-xl p-3 text-sm" style={{ boxShadow: "0 8px 24px 0 rgb(0 0 0 / 0.1)" }}>
      <p className="font-semibold text-gray-700">{d.label}</p>
      <p className="text-gray-500 mt-1">Revenue: <span className="font-medium">{formatRevenue(d.revenue, true)}</span></p>
      <p className="text-gray-500">Count: <span className="font-medium">{d.count}</span></p>
      <p className="text-gray-500">Share: <span className="font-medium">{d.share}%</span></p>
    </div>
  )
}

export default function ModeSplitChart({ data = [], subtitle }) {
  return (
    <div className="card p-5" style={{ boxShadow: "0 1px 4px 0 rgb(0 0 0 / 0.06)" }}>
      <h3 className="font-semibold text-gray-800 mb-1">Revenue Split</h3>
      <p className="text-xs text-gray-400 mb-3">
        {subtitle || 'Offline Centres vs Online Team'}
      </p>

      <div className="flex items-center gap-4">
        <ResponsiveContainer width={120} height={120}>
          <PieChart>
            <Pie data={data} dataKey="revenue" nameKey="label" cx="50%" cy="50%" innerRadius={35} outerRadius={55} paddingAngle={3}>
              {data.map(d => <Cell key={d.label} fill={COLORS[d.label] || '#94a3b8'} />)}
            </Pie>
            <Tooltip content={<CustomTooltip />} />
          </PieChart>
        </ResponsiveContainer>

        <div className="flex-1 space-y-3">
          {data.map(d => (
            <div key={d.label}>
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: COLORS[d.label] || '#94a3b8' }} />
                  <span className="text-xs text-gray-600">{d.label}</span>
                </div>
                <span className="text-xs font-bold text-gray-800">{d.share}%</span>
              </div>
              <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                <div className="h-full rounded-full" style={{ width: `${d.share}%`, background: COLORS[d.label] || '#94a3b8' }} />
              </div>
              <p className="text-xs text-gray-400 mt-0.5">{formatRevenue(d.revenue, true)} · {d.count} students</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
