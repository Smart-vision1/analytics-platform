import React, { useState, useEffect } from 'react'

export default function FilterSidebar({
  isOpen,
  activeColumn,
  globalFilters,
  onGlobalFilterChange,
  onColumnFilterChange,
  onClose,
  availableOptions = {}
}) {
  const isColMode = !!activeColumn
  const colId = activeColumn?.id
  const colFilters = activeColumn?.filters // if null, inherits global

  // Local state for filters being edited in the sidebar
  const [localFilters, setLocalFilters] = useState({
    fy: '',
    months: [],
    products: [],
    cocoFofo: 'All',
    centres: []
  })

  // Whether column override is active
  const [overrideGlobal, setOverrideGlobal] = useState(false)

  // Accordion open state
  const [openSections, setOpenSections] = useState({
    fy: true,
    months: false,
    products: false,
    cocoFofo: false,
    centres: false
  })

  // Centre search query
  const [centreSearch, setCentreSearch] = useState('')

  // Sync state with props when sidebar opens or activeColumn changes
  useEffect(() => {
    if (isColMode) {
      if (colFilters) {
        setLocalFilters({
          fy: colFilters.fy || '',
          months: colFilters.months || [],
          products: colFilters.products || [],
          cocoFofo: colFilters.cocoFofo || 'All',
          centres: colFilters.centres || []
        })
        setOverrideGlobal(true)
      } else {
        // Inherits global, but copy global filters as starting point
        setLocalFilters({ ...globalFilters })
        setOverrideGlobal(false)
      }
    } else {
      setLocalFilters({ ...globalFilters })
      setOverrideGlobal(true) // Global filters are always active
    }
  }, [isOpen, activeColumn, globalFilters, colFilters, isColMode])

  if (!isOpen) return null

  // Accordion toggle
  const toggleSection = (sec) => {
    setOpenSections(prev => ({ ...prev, [sec]: !prev[sec] }))
  }

  // Handle radio change
  const handleRadioChange = (key, value) => {
    setLocalFilters(prev => ({ ...prev, [key]: value }))
  }

  // Handle checkbox change (multi-select)
  const handleCheckboxChange = (key, value) => {
    setLocalFilters(prev => {
      const current = prev[key] || []
      const updated = current.includes(value)
        ? current.filter(v => v !== value)
        : [...current, value]
      return { ...prev, [key]: updated }
    });
  }

  // Handle Apply button click
  const handleApply = () => {
    if (isColMode) {
      if (overrideGlobal) {
        onColumnFilterChange(colId, { ...localFilters })
      } else {
        onColumnFilterChange(colId, null) // remove override, inherit global
      }
    } else {
      onGlobalFilterChange({ ...localFilters })
    }
    onClose()
  }

  // Handle Clear / Reset button click
  const handleClear = () => {
    if (isColMode) {
      setOverrideGlobal(false)
      onColumnFilterChange(colId, null)
    } else {
      const resetFilters = {
        fy: availableOptions.currentFY || 'All',
        months: [],
        products: [],
        cocoFofo: 'All',
        centres: []
      }
      setLocalFilters(resetFilters)
      onGlobalFilterChange(resetFilters)
    }
    onClose()
  }

  // Options from config / context
  const fys = availableOptions.financialYears || []
  const months = availableOptions.fyMonths || ['Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec','Jan','Feb','Mar']
  const products = availableOptions.products || []
  const cocoFofos = ['All', 'COCO', 'FOFO', 'Online']
  const centres = availableOptions.centres || []

  // Filter centres by search
  const filteredCentres = centres.filter(c =>
    c.toLowerCase().includes(centreSearch.toLowerCase())
  )

  return (
    <div className="fixed inset-y-0 right-0 w-80 bg-white shadow-2xl border-l border-gray-200 z-50 flex flex-col select-none animate-slide-in">
      {/* Header */}
      <div className="px-4 py-3 bg-gray-900 text-white flex items-center justify-between">
        <div>
          <h2 className="text-sm font-bold">
            {isColMode ? `Filters: ${activeColumn.header || 'Column'}` : 'Global Filters'}
          </h2>
          <p className="text-[10px] text-gray-400 mt-0.5">
            {isColMode ? 'Overrides filters for this column' : 'Applies to entire worksheet'}
          </p>
        </div>
        <button
          onClick={onClose}
          className="text-gray-400 hover:text-white font-bold text-lg p-1"
        >
          ×
        </button>
      </div>

      {/* Override Toggle (Only in Column Mode) */}
      {isColMode && (
        <div className="px-4 py-3 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
          <span className="text-xs font-semibold text-gray-700">Override global filters</span>
          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={overrideGlobal}
              onChange={(e) => setOverrideGlobal(e.target.checked)}
              className="sr-only peer"
            />
            <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
          </label>
        </div>
      )}

      {/* Accordion List */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3" style={{ opacity: overrideGlobal || !isColMode ? 1 : 0.5, pointerEvents: overrideGlobal || !isColMode ? 'auto' : 'none' }}>
        
        {/* 1. Financial Year */}
        <div className="border border-gray-200 rounded-lg overflow-hidden">
          <button
            onClick={() => toggleSection('fy')}
            className="w-full px-3 py-2 bg-gray-50 flex items-center justify-between font-semibold text-xs text-gray-700 hover:bg-gray-100"
          >
            <span>Financial Year</span>
            <span>{openSections.fy ? '▲' : '▼'}</span>
          </button>
          {openSections.fy && (
            <div className="px-3 py-2 space-y-1.5 bg-white border-t border-gray-100">
              <label className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer">
                <input
                  type="radio"
                  name="sidebar-fy"
                  checked={localFilters.fy === 'All' || !localFilters.fy}
                  onChange={() => handleRadioChange('fy', 'All')}
                  className="text-blue-600 focus:ring-blue-500"
                />
                <span>All Years</span>
              </label>
              {fys.map(f => (
                <label key={f} className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer">
                  <input
                    type="radio"
                    name="sidebar-fy"
                    checked={localFilters.fy === f}
                    onChange={() => handleRadioChange('fy', f)}
                    className="text-blue-600 focus:ring-blue-500"
                  />
                  <span>{f}</span>
                </label>
              ))}
            </div>
          )}
        </div>

        {/* 2. Months */}
        <div className="border border-gray-200 rounded-lg overflow-hidden">
          <button
            onClick={() => toggleSection('months')}
            className="w-full px-3 py-2 bg-gray-50 flex items-center justify-between font-semibold text-xs text-gray-700 hover:bg-gray-100"
          >
            <span>Months</span>
            <span>{openSections.months ? '▲' : '▼'}</span>
          </button>
          {openSections.months && (
            <div className="px-3 py-2 grid grid-cols-3 gap-2 bg-white border-t border-gray-100">
              {months.map(m => {
                const checked = localFilters.months?.includes(m)
                return (
                  <button
                    key={m}
                    onClick={() => handleCheckboxChange('months', m)}
                    className={`px-2 py-1 rounded text-center border text-[10px] font-semibold transition-all ${
                      checked
                        ? 'bg-blue-50 border-blue-500 text-blue-700 font-bold'
                        : 'bg-white border-gray-200 text-gray-500 hover:border-gray-300'
                    }`}
                  >
                    {m}
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {/* 3. Products */}
        <div className="border border-gray-200 rounded-lg overflow-hidden">
          <button
            onClick={() => toggleSection('products')}
            className="w-full px-3 py-2 bg-gray-50 flex items-center justify-between font-semibold text-xs text-gray-700 hover:bg-gray-100"
          >
            <span>Products</span>
            <span>{openSections.products ? '▲' : '▼'}</span>
          </button>
          {openSections.products && (
            <div className="px-3 py-2 max-h-48 overflow-y-auto space-y-1.5 bg-white border-t border-gray-100">
              {products.map(p => {
                const checked = localFilters.products?.includes(p)
                return (
                  <label key={p} className="flex items-start gap-2 text-xs text-gray-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => handleCheckboxChange('products', p)}
                      className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 mt-0.5"
                    />
                    <span>{p}</span>
                  </label>
                )
              })}
            </div>
          )}
        </div>

        {/* 4. COCO/FOFO */}
        <div className="border border-gray-200 rounded-lg overflow-hidden">
          <button
            onClick={() => toggleSection('cocoFofo')}
            className="w-full px-3 py-2 bg-gray-50 flex items-center justify-between font-semibold text-xs text-gray-700 hover:bg-gray-100"
          >
            <span>COCO / FOFO</span>
            <span>{openSections.cocoFofo ? '▲' : '▼'}</span>
          </button>
          {openSections.cocoFofo && (
            <div className="px-3 py-2 space-y-1.5 bg-white border-t border-gray-100">
              {cocoFofos.map(cf => (
                <label key={cf} className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer">
                  <input
                    type="radio"
                    name="sidebar-cocofofo"
                    checked={localFilters.cocoFofo === cf}
                    onChange={() => handleRadioChange('cocoFofo', cf)}
                    className="text-blue-600 focus:ring-blue-500"
                  />
                  <span>{cf}</span>
                </label>
              ))}
            </div>
          )}
        </div>

        {/* 5. Centres */}
        <div className="border border-gray-200 rounded-lg overflow-hidden">
          <button
            onClick={() => toggleSection('centres')}
            className="w-full px-3 py-2 bg-gray-50 flex items-center justify-between font-semibold text-xs text-gray-700 hover:bg-gray-100"
          >
            <span>Centres</span>
            <span>{openSections.centres ? '▲' : '▼'}</span>
          </button>
          {openSections.centres && (
            <div className="bg-white border-t border-gray-100 flex flex-col max-h-64">
              {/* Search Box */}
              <div className="px-2 py-1.5 border-b border-gray-100">
                <input
                  type="text"
                  placeholder="Search centres..."
                  value={centreSearch}
                  onChange={(e) => setCentreSearch(e.target.value)}
                  className="w-full px-2 py-1 border border-gray-200 rounded text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
              <div className="overflow-y-auto p-3 space-y-1.5 flex-1">
                {filteredCentres.map(c => {
                  const checked = localFilters.centres?.includes(c)
                  return (
                    <label key={c} className="flex items-start gap-2 text-xs text-gray-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleCheckboxChange('centres', c)}
                        className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 mt-0.5"
                      />
                      <span>{c}</span>
                    </label>
                  )
                })}
                {filteredCentres.length === 0 && (
                  <p className="text-[10px] text-gray-400 italic text-center py-2">No centres found</p>
                )}
              </div>
            </div>
          )}
        </div>

      </div>

      {/* Footer Actions */}
      <div className="p-4 border-t border-gray-200 bg-gray-50 flex gap-2">
        <button
          onClick={handleClear}
          className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg text-xs font-semibold hover:bg-gray-100 active:scale-95 transition-all"
        >
          {isColMode ? 'Reset to Global' : 'Clear Filters'}
        </button>
        <button
          onClick={handleApply}
          className="flex-1 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-sm active:scale-95 transition-all"
        >
          Apply Filters
        </button>
      </div>
    </div>
  )
}
