import React, { useState, useEffect, useCallback, useRef } from 'react'
import { supabase, invokeEdgeFunction } from '../../services/supabaseClient'
import { logAction } from '../../utils/logger'
import { Toast, Label, Field, Err, SectionCard, inputCls, selectCls, MultiCheckList } from './AdminFormUI'

/**
 * Generic CRUD management component for reference data tables.
 *
 * Props:
 * @param {string} tableName - Supabase table name to query/update.
 * @param {string} idField - Name of primary key field (default 'id').
 * @param {string} title - Section card title.
 * @param {string} subtitle - Section card subtitle.
 * @param {Array} columns - Column configuration list.
 * @param {string} orderBy - Column to order fetched records by (default to idField).
 * @param {boolean} searchable - Show search bar and filter records client-side.
 * @param {function} onBeforeSave - Validation callback before Supabase insert/update.
 * @param {function} afterSaveExtra - Side-effect callback after successful save.
 * @param {string} userEmail - User performing the operations (for system log).
 * @param {boolean} lazyLoad - Do not load on mount; filter POS then fetch.
 * @param {string} filterColumn - Column to filter on in lazy-load mode.
 * @param {Array<string>} filterOptions - Dropdown options to display in lazy filter.
 * @param {string} filterLabel - Title for lazy filter section.
 */
export default function ReferenceDataCrud({
  tableName,
  idField = 'id',
  title,
  subtitle,
  columns,
  orderBy,
  searchable = false,
  onBeforeSave,
  afterSaveExtra,
  userEmail,
  lazyLoad = false,
  filterColumn,
  filterOptions = [],
  filterLabel
}) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [editId, setEditId] = useState(null) // ID of row being edited, or 'new'
  const [form, setForm] = useState({})
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [filterText, setFilterText] = useState('')
  const [toast, setToast] = useState({ msg: '', type: 'success' })
  const editFormRef = useRef(null)

  // Lazy load states
  const [selectedFilterValues, setSelectedFilterValues] = useState([])
  const [hasFetched, setHasFetched] = useState(false)
  const [filterSearchText, setFilterSearchText] = useState('')
  const [showDropdown, setShowDropdown] = useState(false)
  const dropdownRef = useRef(null)

  const activeOrderBy = orderBy || idField

  const flash = (msg, type = 'success') => {
    setToast({ msg, type })
    setTimeout(() => setToast({ msg: '', type: 'success' }), 3500)
  }

  const loadData = useCallback(async () => {
    setLoading(true)
    const { data, error } = await supabase
      .from(tableName)
      .select('*')
      .order(activeOrderBy, { ascending: tableName !== 'financial_years' }) // descending for FY to show recent first
    
    if (error) {
      flash(`Failed to load ${tableName}: ${error.message}`, 'error')
    } else {
      setRows(data || [])
    }
    setLoading(false)
  }, [tableName, activeOrderBy])

  const refresh = useCallback(async () => {
    if (lazyLoad) {
      if (hasFetched) {
        setLoading(true)
        const { data, error } = await supabase
          .from(tableName)
          .select('*')
          .in(filterColumn, selectedFilterValues)
          .order(activeOrderBy)
        
        if (error) {
          flash(`Failed to refresh data: ${error.message}`, 'error')
        } else {
          setRows(data || [])
        }
        setLoading(false)
      }
    } else {
      await loadData()
    }
  }, [lazyLoad, hasFetched, tableName, filterColumn, selectedFilterValues, activeOrderBy, loadData])

  useEffect(() => {
    if (!lazyLoad) {
      loadData()
    } else {
      setLoading(false)
    }
  }, [loadData, lazyLoad])

  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setShowDropdown(false)
      }
    }
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setShowDropdown(false)
      }
    }
    if (showDropdown) {
      document.addEventListener('mousedown', handleClickOutside)
      document.addEventListener('keydown', handleKeyDown)
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [showDropdown])

  const handleLazyFetch = async () => {
    setLoading(true)
    const { data, error } = await supabase
      .from(tableName)
      .select('*')
      .in(filterColumn, selectedFilterValues)
      .order(activeOrderBy)
    
    if (error) {
      flash(`Failed to fetch records: ${error.message}`, 'error')
    } else {
      setRows(data || [])
      setHasFetched(true)
    }
    setLoading(false)
  }

  const openNew = () => {
    const initial = {}
    columns.forEach(col => {
      if (col.type === 'checkbox') {
        initial[col.key] = false
      } else if (col.key === 'created_via') {
        initial[col.key] = 'manual'
      } else if (col.key === 'created_by') {
        initial[col.key] = userEmail || ''
      } else {
        initial[col.key] = ''
      }
    })
    initial.is_active = true
    setForm(initial)
    setErrors({})
    setEditId('new')
  }

  const openEdit = (row) => {
    const initial = { ...row }
    columns.forEach(col => {
      if (col.type === 'checkbox') {
        initial[col.key] = !!row[col.key]
      }
    })
    setForm(initial)
    setErrors({})
    setEditId(row[idField])
    setTimeout(() => editFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }

  const cancel = () => {
    setEditId(null)
    setErrors({})
  }

  const sf = (key, val) => setForm(f => ({ ...f, [key]: val }))

  const validate = () => {
    const e = {}
    columns.forEach(col => {
      if (col.required) {
        const val = form[col.key]
        if (val === undefined || val === null || (typeof val === 'string' && !val.trim())) {
          e[col.key] = `${col.label} is required`
        }
      }
      
      // Enforce stored format only on financial_years 'fy' column
      if (tableName === 'financial_years' && col.key === 'fy') {
        const val = (form[col.key] || '').trim()
        const fyRegex = /^\d{2}-\d{2}$/
        if (val && !fyRegex.test(val)) {
          e[col.key] = "Format must be stored style only, e.g. 26-27 (not 'FY 26 - 27')"
        }
      }
    })
    return e
  }

  const save = async () => {
    const e = validate()
    if (Object.keys(e).length) {
      setErrors(e)
      return
    }
    setSaving(true)

    // Build payload dynamically
    const payload = {}
    columns.forEach(col => {
      if (col.type !== 'readonly') {
        payload[col.key] = form[col.key]
      } else {
        if (editId === 'new') {
          if (col.key === 'created_via') payload[col.key] = 'manual'
          if (col.key === 'created_by') payload[col.key] = userEmail || 'unknown'
        }
      }
    })
    payload.is_active = form.is_active !== false

    // onBeforeSave validation
    if (onBeforeSave) {
      const originalRow = editId === 'new' ? null : rows.find(r => r[idField] === editId)
      const beforeErr = onBeforeSave(form, editId === 'new', originalRow)
      if (beforeErr) {
        flash(beforeErr, 'error')
        setSaving(false)
        return
      }
    }

    try {
      let savedRow
      if (editId === 'new') {
        const data = await invokeEdgeFunction(`admin-reference-data?table=${tableName}`, {
          method: 'POST',
          body: payload
        })
        savedRow = data?.data
      } else {
        const data = await invokeEdgeFunction(`admin-reference-data?table=${tableName}`, {
          method: 'PUT',
          body: {
            [idField]: editId,
            ...payload
          }
        })
        savedRow = data?.data
      }

      // afterSaveExtra side effects
      if (afterSaveExtra) {
        try {
          await afterSaveExtra(form, editId === 'new')
        } catch (extraErr) {
          console.error('afterSaveExtra hook error:', extraErr)
        }
      }

      flash(editId === 'new' ? 'Successfully added record' : 'Successfully updated record')
      cancel()
      refresh()
    } catch (err) {
      flash(err.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = async (row) => {
    const current = !!row.is_active
    const targetId = row[idField]
    try {
      await invokeEdgeFunction(`admin-reference-data?table=${tableName}`, {
        method: 'PATCH',
        body: {
          [idField]: targetId,
          is_active: !current
        }
      })
      flash(`Status updated for ${row.name || row.product_name || row.fy || targetId}`)
      refresh()
    } catch (err) {
      flash(err.message, 'error')
    }
  }

  const visibleFilterOptions = filterOptions.filter(opt =>
    opt.toLowerCase().includes(filterSearchText.toLowerCase())
  )

  const filteredRows = rows.filter(row => {
    if (!searchable || !filterText.trim()) return true
    const term = filterText.toLowerCase().trim()
    return columns.some(col => {
      if (col.type === 'readonly') return false
      const val = row[col.key]
      if (val === null || val === undefined) return false
      return String(val).toLowerCase().includes(term)
    })
  })

  return (
    <SectionCard
      title={title}
      subtitle={subtitle}
      action={
        <button
          onClick={openNew}
          className="text-xs bg-blue-600 hover:bg-blue-700 text-white px-4 py-1.5 rounded-lg font-semibold transition-colors"
        >
          + Add
        </button>
      }
    >
      {/* Add / Edit Form */}
      {editId && (
        <div ref={editFormRef} className="mb-6 bg-blue-50 border border-blue-200 rounded-xl p-5">
          <p className="text-sm font-bold text-blue-800 mb-4">
            {editId === 'new' ? `Add New Entry` : `Edit Entry`}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
            {columns.map(col => {
              if (col.type === 'readonly') {
                if (editId === 'new' && col.key === 'created_via') {
                  return null // set automatically, don't show
                }
                return (
                  <Field key={col.key}>
                    <Label>{col.label}</Label>
                    <div className="text-xs text-gray-500 font-semibold py-2">
                      {form[col.key] || '—'}
                    </div>
                  </Field>
                )
              }

              if (col.type === 'select') {
                const opts = typeof col.optionsSource === 'function' ? col.optionsSource() : (col.options || [])
                return (
                  <Field key={col.key}>
                    <Label required={col.required}>{col.label}</Label>
                    <select
                      value={form[col.key] || ''}
                      onChange={e => sf(col.key, e.target.value)}
                      className={selectCls}
                    >
                      <option value="">Select option…</option>
                      {opts.map(o => <option key={o} value={o}>{o}</option>)}
                    </select>
                    {col.helperText && <p className="text-[10px] text-gray-400 mt-0.5">{col.helperText}</p>}
                    <Err msg={errors[col.key]} />
                  </Field>
                )
              }

              if (col.type === 'checkbox') {
                return (
                  <Field key={col.key} className="flex items-center gap-3 pt-4">
                    <button
                      type="button"
                      onClick={() => sf(col.key, !form[col.key])}
                      className={`relative w-10 h-5 rounded-full transition-colors ${form[col.key] ? 'bg-emerald-500' : 'bg-gray-300'}`}
                    >
                      <span className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${form[col.key] ? 'translate-x-5' : ''}`} />
                    </button>
                    <Label className="mb-0 cursor-pointer" onClick={() => sf(col.key, !form[col.key])}>
                      {col.label}
                    </Label>
                    {col.helperText && <p className="text-[10px] text-gray-400 mt-0.5">{col.helperText}</p>}
                  </Field>
                )
              }

              if (col.type === 'date') {
                return (
                  <Field key={col.key}>
                    <Label required={col.required}>{col.label}</Label>
                    <input
                      type="date"
                      value={form[col.key] || ''}
                      onChange={e => sf(col.key, e.target.value)}
                      className={inputCls(errors[col.key])}
                    />
                    {col.helperText && <p className="text-[10px] text-gray-400 mt-0.5">{col.helperText}</p>}
                    <Err msg={errors[col.key]} />
                  </Field>
                )
              }

              return (
                <Field key={col.key}>
                  <Label required={col.required}>{col.label}</Label>
                  <input
                    type="text"
                    value={form[col.key] || ''}
                    onChange={e => sf(col.key, e.target.value)}
                    placeholder={col.label}
                    className={inputCls(errors[col.key])}
                  />
                  {col.helperText && <p className="text-[10px] text-gray-400 mt-0.5">{col.helperText}</p>}
                  <Err msg={errors[col.key]} />
                </Field>
              )
            })}

            <Field>
              <Label>Active Status</Label>
              <div className="flex items-center gap-3 mt-1">
                <button
                  type="button"
                  onClick={() => sf('is_active', !form.is_active)}
                  className={`relative w-10 h-5 rounded-full transition-colors ${form.is_active ? 'bg-emerald-500' : 'bg-gray-300'}`}
                >
                  <span className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${form.is_active ? 'translate-x-5' : ''}`} />
                </button>
                <span className="text-xs text-gray-600">{form.is_active ? 'Active' : 'Inactive'}</span>
              </div>
            </Field>
          </div>

          <div className="flex gap-2">
            <button
              onClick={save}
              disabled={saving}
              className="text-xs bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-5 py-2 rounded-lg font-semibold transition-colors"
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button
              onClick={cancel}
              className="text-xs text-gray-600 hover:bg-gray-100 px-4 py-2 rounded-lg font-medium border border-gray-200 transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Lazy Load Filter UI */}
      {lazyLoad && (
        <div className="mb-6">
          <div ref={dropdownRef} className="relative inline-block text-left">
            <button
              type="button"
              onClick={() => setShowDropdown(prev => !prev)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-blue-500
                ${selectedFilterValues.length > 0
                  ? 'bg-blue-50 border-blue-400 text-blue-700'
                  : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300'}`}
            >
              {selectedFilterValues.length === 0 ? filterLabel : `${filterLabel} (${selectedFilterValues.length})`}
              <span className="text-gray-400 font-bold ml-0.5">{showDropdown ? '▲' : '▼'}</span>
            </button>

            {showDropdown && (
              <div className="absolute left-0 mt-1.5 w-72 bg-white border border-gray-200 rounded-xl p-4 shadow-xl z-40">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wide">Filter Options</span>
                  <div className="flex gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        const union = Array.from(new Set([...selectedFilterValues, ...visibleFilterOptions]))
                        setSelectedFilterValues(union)
                      }}
                      className="text-xs text-blue-600 hover:underline font-semibold"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedFilterValues([])}
                      className="text-xs text-blue-600 hover:underline font-semibold"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                {/* Search Input for options */}
                <div className="mb-3">
                  <input
                    type="text"
                    value={filterSearchText}
                    onChange={e => setFilterSearchText(e.target.value)}
                    placeholder="Type to filter list (e.g. Ashford)"
                    className="w-full text-xs border border-gray-200 bg-white rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-500 hover:border-gray-300 transition-colors"
                  />
                </div>

                {/* Checklist with max-height dropped to max-h-32 */}
                <div className="[&>div]:!max-h-32">
                  <MultiCheckList
                    options={visibleFilterOptions}
                    selected={selectedFilterValues}
                    onChange={setSelectedFilterValues}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Selected pills list */}
          {selectedFilterValues.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-3 max-h-24 overflow-y-auto">
              {selectedFilterValues.map(val => (
                <span
                  key={val}
                  className="flex items-center gap-1 text-[10px] font-semibold bg-blue-50 text-blue-700 px-2.5 py-0.5 rounded-full border border-blue-100"
                >
                  {val}
                  <button
                    type="button"
                    onClick={() => setSelectedFilterValues(prev => prev.filter(x => x !== val))}
                    className="hover:text-blue-900 font-bold ml-0.5 text-[11px] focus:outline-none"
                  >
                    &times;
                  </button>
                </span>
              ))}
            </div>
          )}

          {/* Fetch Action Block */}
          <div className="flex items-center gap-3 mt-4">
            <button
              type="button"
              onClick={handleLazyFetch}
              disabled={selectedFilterValues.length === 0 || loading}
              className="text-xs bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-4 py-2 rounded-lg font-semibold transition-colors"
            >
              {loading ? 'Fetching…' : 'Fetch Records'}
            </button>
            {selectedFilterValues.length === 0 && (
              <span className="text-[10px] text-amber-600 font-medium">Select at least one POS to fetch records</span>
            )}
          </div>
        </div>
      )}

      {/* Search Input */}
      {(!lazyLoad || hasFetched) && searchable && (
        <div className="mb-4">
          <input
            type="text"
            value={filterText}
            onChange={e => setFilterText(e.target.value)}
            placeholder="Search records..."
            className="w-full max-w-xs text-xs border border-gray-200 bg-white rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      )}

      {loading ? (
        <div className="py-10 text-center text-sm text-gray-400">Loading data…</div>
      ) : lazyLoad && !hasFetched ? (
        <div className="py-10 text-center text-sm text-gray-400 bg-slate-50 rounded-xl border border-dashed border-gray-200">
          Select POS values above and click Fetch Records to load matching rules.
        </div>
      ) : filteredRows.length === 0 ? (
        <div className="py-10 text-center text-sm text-gray-400">No records found</div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-100">
          <table className="w-full text-xs">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                {columns.map(col => (
                  <th key={col.key} className="text-left px-4 py-3 text-gray-500 font-semibold">{col.label}</th>
                ))}
                <th className="text-center px-4 py-3 text-gray-500 font-semibold">Active</th>
                <th className="text-center px-4 py-3 text-gray-500 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {filteredRows.map(row => (
                <tr key={row[idField]} className="hover:bg-gray-50/50 transition-colors">
                  {columns.map(col => {
                    let cellVal = row[col.key]
                    if (col.type === 'checkbox') {
                      cellVal = cellVal ? 'Yes' : 'No'
                    }
                    return (
                      <td key={col.key} className="px-4 py-3 text-gray-600">
                        {cellVal !== null && cellVal !== undefined ? String(cellVal) : '—'}
                      </td>
                    )
                  })}
                  <td className="px-4 py-3 text-center">
                    <button
                      onClick={() => toggleActive(row)}
                      className={`text-[10px] font-bold px-2.5 py-1 rounded-full transition-colors ${row.is_active ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'}`}
                    >
                      {row.is_active ? 'Active' : 'Inactive'}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <button
                      onClick={() => openEdit(row)}
                      className="text-[10px] text-blue-600 hover:text-blue-800 font-semibold border border-blue-100 hover:border-blue-300 px-2.5 py-1 rounded-lg transition-colors"
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Toast msg={toast.msg} type={toast.type} />
    </SectionCard>
  )
}
