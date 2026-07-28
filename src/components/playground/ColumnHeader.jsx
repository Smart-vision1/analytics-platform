import React, { useState, useRef, useEffect } from 'react'
import { Filter } from 'lucide-react'
import { getColLetter } from './FormulaBar'

const AUTOCOMPLETE_OPTIONS = [
  // Dimensions
  { label: 'centre', type: 'dimension', desc: 'Attribution centre name' },
  { label: 'product', type: 'dimension', desc: 'Course product stream' },
  { label: 'month', type: 'dimension', desc: 'Month (Apr, May...)' },
  { label: 'fy', type: 'dimension', desc: 'Financial Year (FY 26 - 27)' },
  { label: 'category', type: 'dimension', desc: 'Category (Intelligent, Achieve...)' },
  { label: 'coco/fofo', type: 'dimension', desc: 'Attribution Type (COCO/FOFO)' },
  { label: 'mode', type: 'dimension', desc: 'Delivery mode (Online/Hybrid)' },
  { label: 'exam year', type: 'dimension', desc: 'Exam Year' },
  // Metrics
  { label: 'revenue', type: 'metric', desc: 'Sum of sales revenue' },
  { label: 'admissions', type: 'metric', desc: 'Classroom admission count' },
  { label: 'arpu', type: 'metric', desc: 'Average revenue per user' },
  { label: 'target', type: 'metric', desc: 'Target revenue' },
]

export default function ColumnHeader({
  colId,
  header,
  colIndex,
  type,
  hasActiveFilter,
  onHeaderChange,
  onFilterClick,
  onAddColumn,
  isLast,
  filters,
  onFilterSidebarOpen
}) {
  const [val, setVal] = useState(header)
  const [showDropdown, setShowDropdown] = useState(false)
  const [filteredOptions, setFilteredOptions] = useState([])
  const [selectedIndex, setSelectedIndex] = useState(0)
  
  const containerRef = useRef(null)
  const inputRef = useRef(null)

  useEffect(() => {
    setVal(header)
  }, [header])

  const confirmHeader = () => {
    if (val.trim() !== header) {
      onHeaderChange(colId, val.trim())
    }
  }

  // Handle click outside to commit and close dropdown
  useEffect(() => {
    function handleClickOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setShowDropdown(false)
        confirmHeader()
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [val, header, colId, onHeaderChange])

  const handleInputChange = (e) => {
    const v = e.target.value
    setVal(v)
    
    if (v.includes('@')) {
      const atIndex = v.lastIndexOf('@')
      const query = v.slice(atIndex + 1)
      const filtered = AUTOCOMPLETE_OPTIONS.filter(o => 
        o.label.toLowerCase().includes(query.toLowerCase())
      )
      setFilteredOptions(filtered)
      setSelectedIndex(0)
      setShowDropdown(true)
    } else {
      setShowDropdown(false)
    }
  }

  const handleFocus = (e) => {
    const v = e.target.value
    if (v.includes('@')) {
      const atIndex = v.lastIndexOf('@')
      const query = v.slice(atIndex + 1)
      const filtered = AUTOCOMPLETE_OPTIONS.filter(o => 
        o.label.toLowerCase().includes(query.toLowerCase())
      )
      setFilteredOptions(filtered)
      setSelectedIndex(0)
      setShowDropdown(true)
    }
  }

  const handleOptionSelect = (option) => {
    setVal(option.label)
    setShowDropdown(false)
    onHeaderChange(colId, option.label, option.type)
    if (option.type === 'metric' && onFilterSidebarOpen) {
      onFilterSidebarOpen(colId)
    }
  }

  const handleKeyDown = (e) => {
    if (showDropdown && filteredOptions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setSelectedIndex(prev => (prev + 1) % filteredOptions.length)
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setSelectedIndex(prev => (prev - 1 + filteredOptions.length) % filteredOptions.length)
      } else if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault()
        handleOptionSelect(filteredOptions[selectedIndex])
      } else if (e.key === 'Escape') {
        e.preventDefault()
        setShowDropdown(false)
      }
    } else {
      if (e.key === 'Enter') {
        e.preventDefault()
        confirmHeader()
        inputRef.current?.blur()
      } else if (e.key === 'Escape') {
        e.preventDefault()
        setVal(header)
        inputRef.current?.blur()
      }
    }
  }

  const badgeCls = {
    dimension: 'bg-blue-100 text-blue-700 border border-blue-200',
    metric: 'bg-emerald-100 text-emerald-700 border border-emerald-200',
    formula: 'bg-purple-100 text-purple-700 border border-purple-200',
    manual: 'bg-gray-100 text-gray-600 border border-gray-200',
  }[type] || 'bg-gray-100 text-gray-600 border border-gray-200'

  const dims = filteredOptions.filter(o => o.type === 'dimension')
  const mets = filteredOptions.filter(o => o.type === 'metric')

  const getFilterSummary = () => {
    if (!filters) return null
    let monthsPart = ''
    if (filters.months && filters.months.length > 0) {
      if (filters.months.length === 12) {
        monthsPart = 'All'
      } else {
        monthsPart = filters.months.join(', ')
      }
    }
    let fyPart = ''
    if (filters.fy && filters.fy !== 'All') {
      fyPart = filters.fy.replace(/\s+/g, '')
    }
    if (monthsPart && fyPart) {
      return `${monthsPart} · ${fyPart}`
    } else if (monthsPart) {
      return monthsPart
    } else if (fyPart) {
      return fyPart
    }
    return null
  }

  const summaryText = getFilterSummary()

  return (
    <div
      ref={containerRef}
      className={`relative flex flex-col justify-between h-full w-full select-none ${showDropdown ? 'z-50' : ''}`}
    >
      {/* 1. Column Letter (small gray text) */}
      <div className="px-2 pt-1.5 pb-0.5">
        <span className="text-[10px] font-mono text-gray-400 font-semibold uppercase tracking-wider">
          {getColLetter(colIndex)}
        </span>
      </div>

      {/* 2. Field name input (editable, shows @ dropdown) */}
      <div className="flex items-center gap-1 px-2 pb-1 flex-1">
        <div className="flex-1 min-w-0 relative">
          <input
            ref={inputRef}
            type="text"
            value={val}
            onChange={handleInputChange}
            onFocus={handleFocus}
            onKeyDown={handleKeyDown}
            placeholder={getColLetter(colIndex)}
            className="w-full text-xs font-bold text-gray-800 bg-transparent border-0 focus:bg-white focus:ring-1 focus:ring-blue-500 rounded pl-1.5 pr-6 py-0.5 focus:outline-none placeholder-gray-300 font-sans truncate cursor-text"
          />
        </div>
      </div>

      {/* 3. Filter summary text (if filter override active) — gray, small */}
      {summaryText && (
        <div className="px-2 pb-1 text-[10px] text-gray-400 font-sans truncate leading-none" title={summaryText}>
          {summaryText}
        </div>
      )}

      {/* 4. Type badge (dimension/metric) */}
      <div className="flex items-center px-2 pb-2 mt-auto">
        {header && (
          <span className={`text-[8px] font-bold px-1.5 py-0.5 rounded-full select-none ${badgeCls}`}>
            {type}
          </span>
        )}
      </div>

      {/* Autocomplete Dropdown */}
      {showDropdown && filteredOptions.length > 0 && (
        <div 
          className="absolute left-0 w-64 bg-white border border-gray-200 rounded-lg shadow-xl max-h-60 overflow-y-auto text-xs z-[9999]"
          style={{ top: '100%' }}
        >
          {dims.length > 0 && (
            <div>
              <div className="px-2 py-1 bg-blue-50 text-[10px] font-bold text-blue-700 uppercase tracking-wide border-b border-gray-100">
                Dimensions
              </div>
              {dims.map((opt) => {
                const globalIdx = filteredOptions.indexOf(opt)
                const isActive = globalIdx === selectedIndex
                return (
                  <div
                    key={opt.label}
                    onMouseDown={() => handleOptionSelect(opt)}
                    className={`px-3 py-1.5 cursor-pointer flex items-center justify-between border-b border-gray-50 last:border-b-0 ${
                      isActive ? 'bg-blue-50 text-blue-900 font-semibold' : 'text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    <div>
                      <span className="font-semibold">{opt.label}</span>
                      <span className="block text-[10px] text-gray-400 font-normal">{opt.desc}</span>
                    </div>
                    <span className="text-[8px] font-bold uppercase px-1 rounded bg-blue-100 text-blue-600">
                      {opt.type}
                    </span>
                  </div>
                )
              })}
            </div>
          )}
          {mets.length > 0 && (
            <div className={dims.length > 0 ? 'border-t border-gray-150' : ''}>
              <div className="px-2 py-1 bg-emerald-50 text-[10px] font-bold text-emerald-700 uppercase tracking-wide border-b border-gray-100">
                Metrics
              </div>
              {mets.map((opt) => {
                const globalIdx = filteredOptions.indexOf(opt)
                const isActive = globalIdx === selectedIndex
                return (
                  <div
                    key={opt.label}
                    onMouseDown={() => handleOptionSelect(opt)}
                    className={`px-3 py-1.5 cursor-pointer flex items-center justify-between border-b border-gray-50 last:border-b-0 ${
                      isActive ? 'bg-blue-50 text-blue-900 font-semibold' : 'text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    <div>
                      <span className="font-semibold">{opt.label}</span>
                      <span className="block text-[10px] text-gray-400 font-normal">{opt.desc}</span>
                    </div>
                    <span className="text-[8px] font-bold uppercase px-1 rounded bg-emerald-100 text-emerald-600">
                      {opt.type}
                    </span>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* Filter funnel icon - absolute positioned at right */}
      {onFilterClick && (
        <button
          onClick={(e) => {
            e.stopPropagation()
            onFilterClick(colId)
          }}
          className={`absolute right-2 bottom-1.5 p-1 rounded hover:bg-gray-200 transition-colors z-20 ${
            hasActiveFilter ? 'text-orange-500' : 'text-gray-400'
          }`}
          title="Column filters"
        >
          <Filter className="w-3.5 h-3.5" />
        </button>
      )}

      {/* Right-border drag handle for resize */}
      <div className="absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize hover:bg-blue-400 group-hover:bg-gray-200 active:bg-blue-600 z-10" />

      {/* Add column + button (rendered if isLast is true) */}
      {isLast && onAddColumn && (
        <button
          onClick={(e) => {
            e.stopPropagation()
            onAddColumn()
          }}
          className="absolute -right-7 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-sm shadow-md hover:bg-blue-700 active:scale-95 transition-all z-20 cursor-pointer"
          title="Add Column"
        >
          +
        </button>
      )}
    </div>
  )
}
