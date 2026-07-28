import React from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts'
import { formatRevenue, axisRevenue } from '../../utils/formatters'

const COLORS = { 'Product A': '#2563eb', 'Product B': '#7c3aed', 'Product C': '#0891b2', 'Product D': '#d97706' }

const CustomTooltip = ({ active, payload }) => {
  if (!active || !payload?.length) return null
  const d = payload[0].payload
  return (
    <div className="bg-white border border-gray-100 rounded-xl p-3 text-sm" style={{ boxShadow: "0 8px 24px 0 rgb(0 0 0 / 0.1)" }}>
      <p className="font-semibold text-gray-700 mb-1">{d.product}</p>
      <p className="text-gray-500">Revenue: <span className="font-medium text-gray-800">{formatRevenue(d.revenue, true)}</span></p>
      <p className="text-gray-500">Admissions: <span className="font-medium text-gray-800">{d.count}</span></p>
      <p className="text-gray-500">Share: <span className="font-medium text-gray-800">{d.share}%</span></p>
    </div>
  )
}

export default function ProductMixChart({ data }) {
  return (
    <div className="card p-5" style={{ boxShadow: "0 1px 4px 0 rgb(0 0 0 / 0.06)" }}>
      <h3 className="font-semibold text-gray-800 mb-1">Product Mix</h3>
      <p className="text-xs text-gray-400 mb-5">Revenue by product</p>
      <ResponsiveContainer width="100%" height={200}>
        <BarChart data={data} margin={{ top: 5, right: 10, left: 10, bottom: 5 }} barSize={36}>
          <XAxis dataKey="product" tick={{ fontSize: 11, fill: '#9ca3af' }} axisLine={false} tickLine={false} />
          <YAxis tickFormatter={axisRevenue} tick={{ fontSize: 11, fill: '#9ca3af' }} axisLine={false} tickLine={false} width={48} />
          <Tooltip content={<CustomTooltip />} cursor={{ fill: '#f8fafc' }} />
          <Bar dataKey="revenue" radius={[6, 6, 0, 0]}>
            {data.map((entry) => (
              <Cell key={entry.product} fill={COLORS[entry.product] || '#64748b'} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>

      {/* Legend */}
      <div className="flex flex-wrap gap-3 mt-3">
        {data.map(d => (
          <div key={d.product} className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ background: COLORS[d.product] || '#64748b' }} />
            <span className="text-xs text-gray-500">{d.product}</span>
            <span className="text-xs font-semibold text-gray-700">{d.share}%</span>
          </div>
        ))}
      </div>
    </div>
  )
}
