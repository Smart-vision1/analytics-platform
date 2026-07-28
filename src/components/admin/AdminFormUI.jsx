import React from 'react'

export function Toast({ msg, type = 'success' }) {
  if (!msg) return null
  return (
    <div className={`fixed bottom-6 right-6 z-50 text-white text-sm font-semibold px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2
      ${type === 'error' ? 'bg-red-600' : 'bg-slate-900'}`}>
      <span className={type === 'error' ? 'text-red-200' : 'text-emerald-400'}>{type === 'error' ? '✕' : '✓'}</span>
      {msg}
    </div>
  )
}

export function Label({ children, required }) {
  return (
    <label className="block text-xs font-semibold text-gray-600 mb-1">
      {children}{required && <span className="text-red-500 ml-0.5">*</span>}
    </label>
  )
}

export function Field({ children, className = '' }) {
  return <div className={`space-y-1 ${className}`}>{children}</div>
}

export function Err({ msg }) {
  if (!msg) return null
  return <p className="text-[10px] text-red-500 mt-0.5">{msg}</p>
}

export function SectionCard({ title, subtitle, children, action }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-bold text-gray-800">{title}</h3>
          {subtitle && <p className="text-xs text-gray-400 mt-0.5">{subtitle}</p>}
        </div>
        {action}
      </div>
      <div className="p-5">{children}</div>
    </div>
  )
}

export const inputCls = (err) =>
  `w-full text-xs border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors
  ${err ? 'border-red-300 bg-red-50' : 'border-gray-200 bg-white hover:border-gray-300'}`

export const selectCls = `w-full text-xs border border-gray-200 bg-white rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500`

export function MultiCheckList({ options, selected, onChange, maxOne = false }) {
  const toggle = (val) => {
    if (maxOne) { onChange([val]); return }
    onChange(
      selected.includes(val) ? selected.filter(x => x !== val) : [...selected, val]
    )
  }
  if (!options.length) return <p className="text-xs text-gray-400 py-2">No options available</p>
  return (
    <div className="border border-gray-200 rounded-lg max-h-40 overflow-y-auto divide-y divide-gray-50">
      {options.map(opt => (
        <label key={opt} className="flex items-center gap-2.5 px-3 py-2 cursor-pointer hover:bg-gray-50 transition-colors">
          <input type="checkbox" checked={selected.includes(opt)} onChange={() => toggle(opt)}
            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
          <span className="text-xs text-gray-700">{opt}</span>
        </label>
      ))}
    </div>
  )
}
