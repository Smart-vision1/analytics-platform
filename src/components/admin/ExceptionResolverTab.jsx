import React, { useState, useEffect, useCallback } from 'react'
import { supabase, invokeEdgeFunction } from '../../services/supabaseClient'
import { logAction } from '../../utils/logger'
import { SectionCard, Toast, selectCls } from './AdminFormUI'
import { useConfig } from '../../context/ConfigContext'
import { extractKeywordSuggestions } from '../../services/categoryRulesService'

export default function ExceptionResolverTab({ userEmail }) {
  const { categories, classroomCats } = useConfig()
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState(null)
  const [exceptions, setExceptions] = useState([])
  const [loadingExceptions, setLoadingExceptions] = useState(false)
  const [toast, setToast] = useState({ msg: '', type: 'success' })

  const [queue, setQueue] = useState([])
  const [loadingQueue, setLoadingQueue] = useState(false)
  const [resolving, setResolving] = useState({})
  const [resolvingInProgress, setResolvingInProgress] = useState(false)
  const [colWidths, setColWidths] = useState([90, 130, 100, 220, 60, 230, 130])

  // New state hooks for resolution details and control inputs
  const [expandedId, setExpandedId] = useState(null)
  const [allPosOptions, setAllPosOptions] = useState([])
  const [allCentres, setAllCentres] = useState([])
  const [resolveForm, setResolveForm] = useState({})
  const [resolveLoading, setResolveLoading] = useState(false)

  const COLS = ['Date', 'Student', 'Product', 'Course Name', 'Count', 'Map to Category', 'Action']

  const startResize = (colIdx, e) => {
    e.preventDefault()
    const startX = e.clientX
    const startW = colWidths[colIdx]
    const onMove = me => setColWidths(ws => ws.map((w, i) => i === colIdx ? Math.max(50, startW + me.clientX - startX) : w))
    const onUp   = () => { document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp) }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  }

  const flash = (msg, type = 'success') => {
    setToast({ msg, type })
    setTimeout(() => setToast({ msg: '', type: 'success' }), 3500)
  }

  const fetchExceptions = async () => {
    setLoadingExceptions(true)
    const { data, error } = await supabase
      .from('raw_sales_import')
      .select('*')
      .eq('process_status', 'exception')
      .order('id', { ascending: false })

    if (error) {
      flash(`Failed to load exceptions: ${error.message}`, 'error')
    } else {
      setExceptions(data || [])
    }
    setLoadingExceptions(false)
  }

  const fetchQueue = useCallback(async () => {
    setLoadingQueue(true)
    const { data, error } = await supabase
      .from('sales_test')
      .select('id, course_name, product, sale_date, student_name')
      .is('category', null)
      .not('course_name', 'is', null)
      .order('sale_date', { ascending: false })
      .limit(500)

    if (error) {
      flash(`Failed to load sales_test queue: ${error.message}`, 'error')
      setLoadingQueue(false)
      return
    }

    const rows = data || []
    const byCourseName = {}
    for (const r of rows) {
      const key = r.course_name || ''
      if (!key) continue
      if (!byCourseName[key]) {
        byCourseName[key] = {
          id:           key,
          course_name:  key,
          product:      r.product,
          sale_date:    r.sale_date,
          student_name: r.student_name,
          count:        0,
          sale_ids:     [],
        }
      }
      byCourseName[key].count++
      if (r.id) {
        byCourseName[key].sale_ids.push(r.id)
      }
    }
    setQueue(Object.values(byCourseName).sort((a, b) => a.course_name.localeCompare(b.course_name)))
    setLoadingQueue(false)
  }, [])

  const handleResolveCategory = async (item) => {
    const selectedCategory = resolving[item.id]
    if (!selectedCategory || selectedCategory === '__new__') {
      flash('Please select a valid category first', 'error')
      return
    }

    setResolvingInProgress(true)
    try {
      const isAdmission = classroomCats.includes(selectedCategory)
      const { data, error } = await invokeEdgeFunction('admin-sales-ops', {
        headers: { 'x-action': 'resolve-category' },
        body: {
          sale_ids: item.sale_ids,
          category: selectedCategory,
          is_admission: isAdmission,
          table_name: 'sales_test'
        }
      })

      if (error) throw error

      await logAction(
        userEmail,
        'category_resolved',
        { details: `Queue resolved (sales_test): "${item.course_name}" → "${selectedCategory}"` },
        'DATA_IMPORT'
      )

      flash(`Successfully resolved ${item.count} row(s) for "${item.course_name}"`)
      setResolving(prev => {
        const next = { ...prev }
        delete next[item.id]
        return next
      })
      await fetchQueue()
    } catch (err) {
      flash(err.message || err, 'error')
    } finally {
      setResolvingInProgress(false)
    }
  }

  const dismissItem = (item) => {
    setQueue(q => q.filter(x => x.id !== item.id))
  }

  // Load exceptions, queue, and resolution options (centres + online teams) on mount
  useEffect(() => {
    fetchExceptions()
    fetchQueue()
    Promise.all([
      supabase.from('centres').select('name').eq('is_active', true).order('name'),
      supabase.from('online_teams').select('name').eq('is_active', true).order('name')
    ]).then(([centresRes, teamsRes]) => {
      const cNames = (centresRes.data || []).map(c => c.name)
      const tNames = (teamsRes.data || []).map(t => t.name)
      setAllPosOptions([...cNames, ...tNames])
      setAllCentres(cNames)
    })
  }, [fetchQueue])

  // Helper parsers and event handlers for resolving exceptions
  const extractFinalPos = (detail) => {
    if (!detail) return ''
    const match = detail.match(/final_pos "([^"]+)"/) || detail.match(/"([^"]+)"/)
    return match ? match[1] : ''
  }

  const extractFYVal = (ex) => {
    const detail = ex.exception_detail || ''
    const match = detail.match(/(\d{2}-\d{2})/)
    if (match) return match[1]
    
    const dateStr = ex.package_unlock_date || ex.enrollment_date || ex.ingested_at
    if (dateStr) {
      const d = new Date(dateStr)
      if (!isNaN(d.getTime())) {
        const year = d.getFullYear()
        const month = d.getMonth()
        let startYear, endYear
        if (month < 3) {
          startYear = year - 1
          endYear = year
        } else {
          startYear = year
          endYear = year + 1
        }
        const s = String(startYear).slice(-2)
        const e = String(endYear).slice(-2)
        return `${s}-${e}`
      }
    }
    return ''
  }

  const makeFYPayload = (fy) => {
    const parts = fy.split('-')
    if (parts.length === 2) {
      const s = parseInt(parts[0], 10)
      const e = parseInt(parts[1], 10)
      if (!isNaN(s) && !isNaN(e)) {
        const startYear = 2000 + s
        const endYear = 2000 + e
        return {
          fy,
          display_name: `FY 20${parts[0]} - 20${parts[1]}`,
          start_date: `${startYear}-04-01`,
          end_date: `${endYear}-03-31`,
          is_current: false
        }
      }
    }
    return { fy }
  }

  const handleToggleExpand = (id) => {
    if (expandedId === id) {
      setExpandedId(null)
      setResolveForm({})
    } else {
      setExpandedId(id)
      setResolveForm({})
    }
  }

  const handleResolveNoMatchingRule = async (ex) => {
    const finalPos = resolveForm.selectedFinalPos
    if (!finalPos) return

    setResolveLoading(true)
    try {
      const { error: ruleError } = await invokeEdgeFunction('admin-reference-data?table=engine_pos_rules', {
        method: 'POST',
        body: {
          frame1: ex.centre_name_raw,
          frame2: ex.pos_city,
          frame3: ex.course_category,
          final_pos: finalPos,
          created_via: 'exception_resolver',
          created_by: userEmail
        }
      })

      if (ruleError) throw ruleError

      const { error: resetError } = await supabase
        .from('raw_sales_import')
        .update({ process_status: 'pending', exception_type: null, exception_detail: null })
        .eq('id', ex.id)

      if (resetError) throw resetError

      await resetSimilarExceptions(ex)

      await logAction(
        userEmail,
        'pos_rule_resolved',
        { details: `Rule added: ${ex.centre_name_raw} + ${ex.pos_city} + ${ex.course_category} → ${finalPos}. Row ID ${ex.id} reset to pending.` },
        'DATA_IMPORT'
      )

      flash(`Rule added: ${ex.centre_name_raw} + ${ex.pos_city} + ${ex.course_category} → ${finalPos}. Row reset to pending.`)
      setExpandedId(null)
      setResolveForm({})
      fetchExceptions()
    } catch (err) {
      flash(err.message || err, 'error')
    } finally {
      setResolveLoading(false)
    }
  }

  const handleResolveFinalPosNotRegistered = async (ex, finalPosVal) => {
    const option = resolveForm.option || 'register'
    setResolveLoading(true)

    try {
      if (option === 'register') {
        const name = (resolveForm.centreName !== undefined ? resolveForm.centreName : finalPosVal).trim()
        const centre_type = resolveForm.centreType || 'COCO'
        const city = (resolveForm.city || '').trim()

        const { error: registerError } = await invokeEdgeFunction('admin-reference-data?table=centres', {
          method: 'POST',
          body: {
            name,
            centre_type,
            city,
            is_active: true,
            created_via: 'exception_resolver'
          }
        })

        if (registerError) throw registerError

        flash(`Registered new centre "${name}".`)
      } else {
        const correctCentre = resolveForm.selectedCentre
        const { error: updateError } = await invokeEdgeFunction('admin-sales-ops', {
          headers: { 'x-action': 'update-pos-rules' },
          body: {
            old_final_pos: finalPosVal,
            new_final_pos: correctCentre
          }
        })
        if (updateError) throw updateError

        flash(`Updated engine rules with final_pos "${finalPosVal}" to "${correctCentre}".`)
      }

      const { error: resetError } = await supabase
        .from('raw_sales_import')
        .update({ process_status: 'pending', exception_type: null, exception_detail: null })
        .eq('id', ex.id)

      if (resetError) throw resetError

      await resetSimilarExceptions(ex)

      await logAction(
        userEmail,
        'final_pos_resolved',
        { details: `Resolved final_pos exception: row ID ${ex.id} reset to pending. Option used: ${option}` },
        'DATA_IMPORT'
      )

      setExpandedId(null)
      setResolveForm({})
      fetchExceptions()
    } catch (err) {
      flash(err.message || err, 'error')
    } finally {
      setResolveLoading(false)
    }
  }

  const handleResolveCategoryMatch = async (ex) => {
    const option = resolveForm.catOption || 'existing'
    setResolveLoading(true)

    try {
      const segs = extractKeywordSuggestions(ex.offering_type || ex.course_name)
      const keyword1 = segs[0] || null
      const keyword2 = segs[1] || null

      if (option === 'existing') {
        const selectedCategory = resolveForm.selectedCategory

        const { error: ruleError } = await invokeEdgeFunction('admin-sales-ops', {
          headers: { 'x-action': 'resolve-category' },
          body: { keyword1, keyword2, category: selectedCategory }
        })

        if (ruleError) throw ruleError

        flash(`Added rule mapping to existing category: "${selectedCategory}"`)
      } else {
        const newCatName = (resolveForm.newCatName || '').trim()
        const newCatType = resolveForm.newCatType || 'Classroom'

        const { error: ruleError } = await invokeEdgeFunction('admin-sales-ops', {
          headers: { 'x-action': 'resolve-category' },
          body: { keyword1, keyword2, new_category_name: newCatName, new_category_type: newCatType }
        })

        if (ruleError) throw ruleError

        flash(`Created new category and rule mapping for: "${newCatName}"`)
      }

      const { error: resetError } = await supabase
        .from('raw_sales_import')
        .update({ process_status: 'pending', exception_type: null, exception_detail: null })
        .eq('id', ex.id)

      if (resetError) throw resetError

      await resetSimilarExceptions(ex)

      await logAction(
        userEmail,
        'category_rule_resolved',
        { details: `Resolved category rule: row ID ${ex.id} reset to pending. Option: ${option}` },
        'DATA_IMPORT'
      )

      setExpandedId(null)
      setResolveForm({})
      fetchExceptions()
    } catch (err) {
      flash(err.message || err, 'error')
    } finally {
      setResolveLoading(false)
    }
  }

  const handleDismissException = async (ex) => {
    setResolveLoading(true)
    try {
      const { error } = await supabase
        .from('raw_sales_import')
        .update({ process_status: 'dismissed' })
        .eq('id', ex.id)

      if (error) throw error

      await logAction(
        userEmail,
        'exception_dismissed',
        { details: `Exception row ID ${ex.id} dismissed by admin` },
        'DATA_IMPORT'
      )

      flash(`Row ID ${ex.id} successfully marked as dismissed.`)
      setExpandedId(null)
      fetchExceptions()
    } catch (err) {
      flash(err.message || err, 'error')
    } finally {
      setResolveLoading(false)
    }
  }

  const handleAddFY = async (ex, extractedFY) => {
    setResolveLoading(true)
    try {
      const payload = makeFYPayload(extractedFY)

      const { error: fyError } = await invokeEdgeFunction('admin-reference-data?table=financial_years', {
        method: 'POST',
        body: payload
      })

      if (fyError) throw fyError

      const { error: resetError } = await supabase
        .from('raw_sales_import')
        .update({ process_status: 'pending', exception_type: null, exception_detail: null })
        .eq('id', ex.id)

      if (resetError) throw resetError

      await resetSimilarExceptions(ex)

      await logAction(
        userEmail,
        'fy_registered',
        { details: `Registered financial year ${extractedFY} and reset row ID ${ex.id} to pending.` },
        'DATA_IMPORT'
      )

      flash(`Financial year ${extractedFY} registered. Row reset to pending.`)
      setExpandedId(null)
      fetchExceptions()
    } catch (err) {
      flash(err.message || err, 'error')
    } finally {
      setResolveLoading(false)
    }
  }

  const renderResolutionPanel = (ex) => {
    const type = ex.exception_type
    
    if (type === 'no_matching_rule') {
      return (
        <div className="space-y-3">
          <h4 className="font-bold text-gray-800 text-xs uppercase tracking-wider mb-2">Add Engine POS Rule</h4>
          
          <div className="grid grid-cols-3 gap-2 bg-white p-2.5 border border-gray-150 rounded-lg text-[10px]">
            <div>
              <span className="block text-[8px] uppercase text-gray-400 font-semibold">Frame 1 (Raw Centre)</span>
              <span className="font-medium text-gray-700 break-all">{ex.centre_name_raw || '—'}</span>
            </div>
            <div>
              <span className="block text-[8px] uppercase text-gray-400 font-semibold">Frame 2 (POS City)</span>
              <span className="font-medium text-gray-700 break-all">{ex.pos_city || '—'}</span>
            </div>
            <div>
              <span className="block text-[8px] uppercase text-gray-400 font-semibold">Frame 3 (Category)</span>
              <span className="font-medium text-gray-700 break-all">{ex.course_category || '—'}</span>
            </div>
          </div>

          <div>
            <label className="block text-[9px] uppercase text-gray-400 font-semibold mb-1">Final POS</label>
            <select
              value={resolveForm.selectedFinalPos || ''}
              onChange={e => setResolveForm(prev => ({ ...prev, selectedFinalPos: e.target.value }))}
              className={selectCls}
              style={{ width: '100%' }}
            >
              <option value="">Select final POS...</option>
              {allPosOptions.map(opt => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </select>
          </div>

          <button
            onClick={() => handleResolveNoMatchingRule(ex)}
            disabled={resolveLoading || !resolveForm.selectedFinalPos}
            className="w-full mt-2 text-xs bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white py-2 px-4 rounded-lg font-semibold transition-all focus:outline-none"
          >
            {resolveLoading ? 'Resolving...' : 'Resolve'}
          </button>
          
          <p className="text-[9px] text-gray-400 leading-normal mt-1">
            After resolving, click "Run Sales Import Engine" to re-process.
          </p>
        </div>
      )
    }

    if (type === 'final_pos_not_registered') {
      const finalPosVal = extractFinalPos(ex.exception_detail)
      const currentOption = resolveForm.option || 'register'

      return (
        <div className="space-y-3">
          <h4 className="font-bold text-gray-800 text-xs uppercase tracking-wider mb-2">Register Centre or Fix Rule</h4>
          
          <div className="text-[10px] text-gray-500 mb-2">
            Unregistered Final POS: <span className="font-bold text-red-600">"{finalPosVal}"</span>
          </div>

          <div className="flex gap-4 mb-3 border-b border-gray-100 pb-2">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="pos_resolve_option"
                value="register"
                checked={currentOption === 'register'}
                onChange={() => setResolveForm(prev => ({ ...prev, option: 'register' }))}
                className="text-blue-600 focus:ring-blue-500 h-3.5 w-3.5 border-gray-300"
              />
              <span className="font-medium text-gray-700">Register as new centre</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="pos_resolve_option"
                value="map"
                checked={currentOption === 'map'}
                onChange={() => setResolveForm(prev => ({ ...prev, option: 'map' }))}
                className="text-blue-600 focus:ring-blue-500 h-3.5 w-3.5 border-gray-300"
              />
              <span className="font-medium text-gray-700">Map to existing centre</span>
            </label>
          </div>

          {currentOption === 'register' ? (
            <div className="space-y-2 bg-white p-3 border border-gray-150 rounded-lg">
              <div>
                <label className="block text-[9px] uppercase text-gray-400 font-semibold mb-0.5">Centre Name</label>
                <input
                  type="text"
                  value={resolveForm.centreName !== undefined ? resolveForm.centreName : finalPosVal}
                  onChange={e => setResolveForm(prev => ({ ...prev, centreName: e.target.value }))}
                  className="w-full text-xs px-2.5 py-1.5 border border-gray-200 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-[9px] uppercase text-gray-400 font-semibold mb-0.5">Centre Type</label>
                <select
                  value={resolveForm.centreType || 'COCO'}
                  onChange={e => setResolveForm(prev => ({ ...prev, centreType: e.target.value }))}
                  className={selectCls}
                  style={{ width: '100%' }}
                >
                  <option value="COCO">COCO</option>
                  <option value="FOFO">FOFO</option>
                </select>
              </div>
              <div>
                <label className="block text-[9px] uppercase text-gray-400 font-semibold mb-0.5">City</label>
                <input
                  type="text"
                  value={resolveForm.city || ''}
                  onChange={e => setResolveForm(prev => ({ ...prev, city: e.target.value }))}
                  placeholder="Enter city..."
                  className="w-full text-xs px-2.5 py-1.5 border border-gray-200 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-2 bg-white p-3 border border-gray-150 rounded-lg">
              <p className="text-[9px] text-gray-400 leading-normal mb-1">
                Choose the correct centre. All engine rules matching final_pos = "{finalPosVal}" will be updated to this correct value.
              </p>
              <div>
                <label className="block text-[9px] uppercase text-gray-400 font-semibold mb-0.5">Select Correct Centre</label>
                <select
                  value={resolveForm.selectedCentre || ''}
                  onChange={e => setResolveForm(prev => ({ ...prev, selectedCentre: e.target.value }))}
                  className={selectCls}
                  style={{ width: '100%' }}
                >
                  <option value="">Select center...</option>
                  {allCentres.map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <button
            onClick={() => handleResolveFinalPosNotRegistered(ex, finalPosVal)}
            disabled={
              resolveLoading || 
              (currentOption === 'register' && !(resolveForm.centreName !== undefined ? resolveForm.centreName : finalPosVal).trim()) ||
              (currentOption === 'map' && !resolveForm.selectedCentre)
            }
            className="w-full mt-2 text-xs bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white py-2 px-4 rounded-lg font-semibold transition-all focus:outline-none"
          >
            {resolveLoading ? 'Resolving...' : 'Resolve'}
          </button>
          
          <p className="text-[9px] text-gray-400 leading-normal mt-1">
            After resolving, click "Run Sales Import Engine" to re-process.
          </p>
        </div>
      )
    }

    if (type === 'no_category_match') {
      const currentCatOption = resolveForm.catOption || 'existing'

      return (
        <div className="space-y-3">
          <h4 className="font-bold text-gray-800 text-xs uppercase tracking-wider mb-2">Add Category Rule</h4>
          
          <div className="grid grid-cols-2 gap-2 bg-white p-2.5 border border-gray-150 rounded-lg text-[10px]">
            <div>
              <span className="block text-[8px] uppercase text-gray-400 font-semibold">Offering Type</span>
              <span className="font-medium text-gray-700 break-all">{ex.offering_type || '—'}</span>
            </div>
            <div>
              <span className="block text-[8px] uppercase text-gray-400 font-semibold">Course Name</span>
              <span className="font-medium text-gray-700 break-all">{ex.course_name || '—'}</span>
            </div>
          </div>

          <div className="flex gap-4 mb-3 border-b border-gray-100 pb-2">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="cat_resolve_option"
                value="existing"
                checked={currentCatOption === 'existing'}
                onChange={() => setResolveForm(prev => ({ ...prev, catOption: 'existing' }))}
                className="text-blue-600 focus:ring-blue-500 h-3.5 w-3.5 border-gray-300"
              />
              <span className="font-medium text-gray-700">Map to existing category</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="cat_resolve_option"
                value="new"
                checked={currentCatOption === 'new'}
                onChange={() => setResolveForm(prev => ({ ...prev, catOption: 'new' }))}
                className="text-blue-600 focus:ring-blue-500 h-3.5 w-3.5 border-gray-300"
              />
              <span className="font-medium text-gray-700">Add new category</span>
            </label>
          </div>

          {currentCatOption === 'existing' ? (
            <div className="space-y-2 bg-white p-3 border border-gray-150 rounded-lg">
              <div>
                <label className="block text-[9px] uppercase text-gray-400 font-semibold mb-0.5">Select Category</label>
                <select
                  value={resolveForm.selectedCategory || ''}
                  onChange={e => setResolveForm(prev => ({ ...prev, selectedCategory: e.target.value }))}
                  className={selectCls}
                  style={{ width: '100%' }}
                >
                  <option value="">Select category...</option>
                  {categories.map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <div className="space-y-2 bg-white p-3 border border-gray-150 rounded-lg">
              <div>
                <label className="block text-[9px] uppercase text-gray-400 font-semibold mb-0.5">Category Name</label>
                <input
                  type="text"
                  value={resolveForm.newCatName || ''}
                  onChange={e => setResolveForm(prev => ({ ...prev, newCatName: e.target.value }))}
                  placeholder="Enter category name..."
                  className="w-full text-xs px-2.5 py-1.5 border border-gray-200 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-[9px] uppercase text-gray-400 font-semibold mb-0.5">Category Type</label>
                <select
                  value={resolveForm.newCatType || 'Classroom'}
                  onChange={e => setResolveForm(prev => ({ ...prev, newCatType: e.target.value }))}
                  className={selectCls}
                  style={{ width: '100%' }}
                >
                  <option value="Classroom">Classroom</option>
                  <option value="Non Classroom">Non Classroom</option>
                </select>
              </div>
            </div>
          )}

          <button
            onClick={() => handleResolveCategoryMatch(ex)}
            disabled={
              resolveLoading || 
              (currentCatOption === 'existing' && !resolveForm.selectedCategory) ||
              (currentCatOption === 'new' && !(resolveForm.newCatName || '').trim())
            }
            className="w-full mt-2 text-xs bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white py-2 px-4 rounded-lg font-semibold transition-all focus:outline-none"
          >
            {resolveLoading ? 'Resolving...' : 'Resolve'}
          </button>
          
          <p className="text-[9px] text-gray-400 leading-normal mt-1">
            After resolving, click "Run Sales Import Engine" to re-process.
          </p>
        </div>
      )
    }

    if (type === 'invalid_data' || type === 'unknown_fy') {
      const isUnknownFY = type === 'unknown_fy'
      const extractedFY = isUnknownFY ? extractFYVal(ex) : ''

      return (
        <div className="space-y-3">
          <h4 className="font-bold text-gray-800 text-xs uppercase tracking-wider mb-2">
            {isUnknownFY ? 'Resolve Financial Year' : 'Resolve Invalid Data'}
          </h4>
          
          <p className="text-[10px] text-gray-500 leading-normal">
            {isUnknownFY 
              ? `The financial year parsed from the row is not registered in the system. Extracted FY: "${extractedFY}"`
              : 'This row contains invalid data that cannot be automatically processed by the pipeline.'}
          </p>

          <div className="flex gap-2">
            {isUnknownFY && extractedFY && (
              <button
                onClick={() => handleAddFY(ex, extractedFY)}
                disabled={resolveLoading}
                className="flex-1 text-xs bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white py-2 px-4 rounded-lg font-semibold transition-all focus:outline-none"
              >
                {resolveLoading ? 'Adding FY...' : `Add FY: ${extractedFY}`}
              </button>
            )}
            <button
              onClick={() => handleDismissException(ex)}
              disabled={resolveLoading}
              className="flex-1 text-xs border border-gray-300 hover:bg-gray-50 disabled:opacity-50 text-gray-700 py-2 px-4 rounded-lg font-semibold transition-all focus:outline-none"
            >
              {resolveLoading ? 'Dismissing...' : 'Dismiss'}
            </button>
          </div>

          <p className="text-[9px] text-gray-400 leading-normal mt-1">
            {isUnknownFY 
              ? 'Dismissing marks the row as "dismissed". Add FY registers the financial year and resets the row to pending.'
              : 'Dismissing marks the row as "dismissed" so it is excluded from future engine runs.'}
          </p>
        </div>
      )
    }

    // Fallback resolution panel
    return (
      <div>
        <h4 className="font-bold text-gray-800 text-xs uppercase tracking-wider mb-2">Resolve Exception</h4>
        <p className="text-[10px] text-gray-500 leading-normal mb-3">
          This is a general or unspecified exception. You can dismiss it.
        </p>
        <button
          onClick={() => handleDismissException(ex)}
          disabled={resolveLoading}
          className="w-full text-xs border border-gray-300 hover:bg-gray-50 disabled:opacity-50 text-gray-700 py-2 px-4 rounded-lg font-semibold transition-all focus:outline-none"
        >
          {resolveLoading ? 'Dismissing...' : 'Dismiss'}
        </button>
      </div>
    )
  }

  const handleRunEngine = async () => {
    const ok = window.confirm(
      "This will process pending rows from raw_sales_import into sales_test. Continue?"
    )
    if (!ok) return

    setRunning(true)
    setResult(null)

    const { data, error } = await supabase
      .rpc('run_sales_import_engine', {
        p_run_by: userEmail || 'unknown_admin',
        p_target_table: 'sales_test'
      })

    if (error) {
      flash(`Failed to run exception engine: ${error.message}`, 'error')
      setRunning(false)
      return
    }

    const runSummary = (data && data[0]) || {
      processed_count: 0,
      exception_count: 0,
      skipped_count: 0
    }

    setResult(runSummary)
    flash("Pipeline execution completed successfully")

    // Log the run in the system logs
    await logAction(
      userEmail,
      'engine_run_triggered',
      {
        target_table: 'sales_test',
        processed_count: runSummary.processed_count,
        exception_count: runSummary.exception_count,
        skipped_count: runSummary.skipped_count
      },
      'DATA_IMPORT'
    )

    // Refresh exceptions list and queue
    await Promise.all([fetchExceptions(), fetchQueue()])
    setRunning(false)
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <SectionCard
        title="Exception Resolver"
        subtitle="Process raw sales transactions and troubleshoot import exceptions"
      >
        {/* Description box */}
        <div className="bg-slate-50 border border-gray-200/50 rounded-xl p-4 mb-6 text-xs text-gray-600 leading-relaxed shadow-sm">
          <p className="font-semibold text-gray-700 mb-1">About the Sales Import Exception Resolver</p>
          This utility triggers the database pipeline (<code>run_sales_import_engine</code>) to match, translate, and import pending rows from the raw staging table into the target test table (<code>sales_test</code>). Any row that cannot be resolved against mapped centre rules or translation tables is marked with an exception status and will be shown in the registry below.
        </div>

        {/* Action Panel */}
        <div className="flex items-center gap-4 mb-6">
          <button
            onClick={handleRunEngine}
            disabled={running}
            className="text-xs bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-5 py-2 rounded-lg font-semibold transition-all shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
          >
            {running ? 'Running…' : 'Run Sales Import Engine'}
          </button>
          {running && (
            <span className="text-xs text-gray-500 animate-pulse flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-blue-600 animate-ping" />
              Processing raw staging table on database...
            </span>
          )}
        </div>

        {/* Result Summary Card */}
        {result && (
          <div className="bg-blue-50/50 border border-blue-150 rounded-xl p-4 mb-6">
            <h4 className="text-xs font-bold text-blue-800 mb-2.5">Pipeline Execution Summary</h4>
            <div className="grid grid-cols-3 gap-4">
              <div className="bg-white border border-blue-100 rounded-lg p-3 shadow-sm">
                <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">Processed</p>
                <p className="text-lg font-bold text-emerald-600 mt-1">{result.processed_count}</p>
              </div>
              <div className="bg-white border border-blue-100 rounded-lg p-3 shadow-sm">
                <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">Exceptions</p>
                <p className="text-lg font-bold text-red-500 mt-1">{result.exception_count}</p>
              </div>
              <div className="bg-white border border-blue-100 rounded-lg p-3 shadow-sm">
                <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">Skipped</p>
                <p className="text-lg font-bold text-gray-500 mt-1">{result.skipped_count}</p>
              </div>
            </div>
          </div>
        )}

        {/* Exceptions Table */}
        <div className="mt-6">
          <div className="flex justify-between items-center mb-3">
            <h4 className="text-xs font-bold text-gray-700">Exception Registry ({exceptions.length})</h4>
            <button
              onClick={fetchExceptions}
              disabled={loadingExceptions || running}
              className="text-[10px] text-blue-600 hover:text-blue-700 hover:underline font-semibold focus:outline-none"
            >
              {loadingExceptions ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>

          {loadingExceptions ? (
            <div className="py-12 text-center text-xs text-gray-400 bg-slate-50 border border-dashed rounded-xl">Loading exceptions…</div>
          ) : exceptions.length === 0 ? (
            <div className="py-12 text-center text-xs text-gray-400 border border-dashed border-gray-200 rounded-xl bg-slate-50/50">
              No active exception rows found.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-gray-100 max-h-96 shadow-sm">
              <table className="w-full text-[10px] text-left border-collapse">
                <thead className="bg-gray-50 border-b border-gray-100 sticky top-0 z-10">
                  <tr>
                    <th className="px-3 py-2.5 text-gray-500 font-semibold whitespace-nowrap">Unlock Date</th>
                    <th className="px-3 py-2.5 text-gray-500 font-semibold whitespace-nowrap">Student Name</th>
                    <th className="px-3 py-2.5 text-gray-500 font-semibold whitespace-nowrap">Course Category</th>
                    <th className="px-3 py-2.5 text-gray-500 font-semibold whitespace-nowrap">Raw Centre</th>
                    <th className="px-3 py-2.5 text-gray-500 font-semibold whitespace-nowrap">POS City</th>
                    <th className="px-3 py-2.5 text-gray-500 font-semibold whitespace-nowrap">Net Amount</th>
                    <th className="px-3 py-2.5 text-gray-500 font-semibold whitespace-nowrap">Exception Type</th>
                    <th className="px-3 py-2.5 text-gray-500 font-semibold">Exception Detail</th>
                    <th className="px-3 py-2.5 text-gray-500 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50 bg-white">
                  {exceptions.map(ex => (
                    <React.Fragment key={ex.id}>
                      <tr className="hover:bg-red-50/20 transition-colors">
                        <td className="px-3 py-2.5 text-gray-600 whitespace-nowrap">
                          {ex.package_unlock_date ? new Date(ex.package_unlock_date).toLocaleDateString('en-IN') : '—'}
                        </td>
                        <td className="px-3 py-2.5 font-semibold text-gray-800 whitespace-nowrap">{ex.student_name || '—'}</td>
                        <td className="px-3 py-2.5 text-gray-600 whitespace-nowrap">{ex.course_category || '—'}</td>
                        <td className="px-3 py-2.5 text-gray-600 whitespace-nowrap">{ex.centre_name_raw || '—'}</td>
                        <td className="px-3 py-2.5 text-gray-600 whitespace-nowrap">{ex.pos_city || '—'}</td>
                        <td className="px-3 py-2.5 text-gray-700 font-semibold whitespace-nowrap">
                          {ex.net_amount != null ? `₹${Number(ex.net_amount).toLocaleString('en-IN')}` : '—'}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span className="bg-red-50 border border-red-100 text-red-700 px-1.5 py-0.5 rounded font-bold uppercase text-[9px] inline-block tracking-wider">
                            {ex.exception_type || 'unspecified'}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-red-600 font-medium max-w-xs truncate" title={ex.exception_detail}>
                          {ex.exception_detail || '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <button
                            onClick={() => handleToggleExpand(ex.id)}
                            className="text-blue-600 hover:text-blue-800 font-semibold focus:outline-none"
                          >
                            {expandedId === ex.id ? 'Details ▾' : 'Details ▸'}
                          </button>
                        </td>
                      </tr>
                      {expandedId === ex.id && (
                        <tr className="bg-slate-50 border-t border-b border-gray-200">
                          <td colSpan={9} className="p-4">
                            <div className="bg-slate-50 border border-gray-200 rounded-xl p-5 m-2 shadow-sm text-xs text-gray-700">
                              <div className="flex flex-col md:flex-row gap-6">
                                {/* Left side (60% width) — Row Details grid */}
                                <div className="md:w-3/5">
                                  <h4 className="font-bold text-gray-800 text-xs mb-3 uppercase tracking-wider">Row Details</h4>
                                  <div className="grid grid-cols-2 gap-x-4 gap-y-2 mb-4">
                                    <div>
                                      <span className="block text-gray-400 font-medium text-[9px] uppercase">Unlock Date</span>
                                      <span className="font-semibold text-gray-700">{ex.package_unlock_date ? new Date(ex.package_unlock_date).toLocaleDateString('en-IN') : '—'}</span>
                                    </div>
                                    <div>
                                      <span className="block text-gray-400 font-medium text-[9px] uppercase">Raw Centre</span>
                                      <span className="font-semibold text-gray-700">{ex.centre_name_raw || '—'}</span>
                                    </div>
                                    <div>
                                      <span className="block text-gray-400 font-medium text-[9px] uppercase">Student Name</span>
                                      <span className="font-semibold text-gray-700">{ex.student_name || '—'}</span>
                                    </div>
                                    <div>
                                      <span className="block text-gray-400 font-medium text-[9px] uppercase">POS City</span>
                                      <span className="font-semibold text-gray-700">{ex.pos_city || '—'}</span>
                                    </div>
                                    <div>
                                      <span className="block text-gray-400 font-medium text-[9px] uppercase">Course Category</span>
                                      <span className="font-semibold text-gray-700">{ex.course_category || '—'}</span>
                                    </div>
                                    <div>
                                      <span className="block text-gray-400 font-medium text-[9px] uppercase">Net Amount</span>
                                      <span className="font-semibold text-gray-700">{ex.net_amount != null ? `₹${Number(ex.net_amount).toLocaleString('en-IN')}` : '—'}</span>
                                    </div>
                                    <div>
                                      <span className="block text-gray-400 font-medium text-[9px] uppercase">Offering Type</span>
                                      <span className="font-semibold text-gray-700">{ex.offering_type || '—'}</span>
                                    </div>
                                    <div>
                                      <span className="block text-gray-400 font-medium text-[9px] uppercase">Sales Person</span>
                                      <span className="font-semibold text-gray-700">{ex.sales_person || '—'}</span>
                                    </div>
                                    <div className="col-span-2">
                                      <span className="block text-gray-400 font-medium text-[9px] uppercase">Course Name</span>
                                      <span className="font-semibold text-gray-700">{ex.course_name || '—'}</span>
                                    </div>
                                    <div>
                                      <span className="block text-gray-400 font-medium text-[9px] uppercase">Sub Category</span>
                                      <span className="font-semibold text-gray-700">{ex.sub_category || '—'}</span>
                                    </div>
                                  </div>
                                  <div className="mt-4 pt-3 border-t border-gray-150 space-y-2">
                                    <div>
                                      <span className="block text-gray-400 font-medium text-[9px] uppercase mb-1">Exception Type</span>
                                      <span className="bg-red-50 border border-red-100 text-red-700 px-2 py-0.5 rounded font-bold uppercase text-[9px] inline-block tracking-wider">
                                        {ex.exception_type || 'unspecified'}
                                      </span>
                                    </div>
                                    <div>
                                      <span className="block text-gray-400 font-medium text-[9px] uppercase">Exception Detail</span>
                                      <span className="text-red-600 font-medium break-words leading-relaxed block bg-red-50/20 border border-red-50/50 rounded-lg p-2.5 mt-1">{ex.exception_detail || '—'}</span>
                                    </div>
                                  </div>
                                </div>
                                {/* Right side (40% width) — Resolution Panel */}
                                <div className="md:w-2/5 md:border-l border-gray-200 md:pl-6 pt-4 md:pt-0">
                                  {renderResolutionPanel(ex)}
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <p className="text-[10px] text-gray-400 mt-4 leading-normal">
          <strong>Known Limitation:</strong> The exception registry reflects the overall current exception state of the <code>raw_sales_import</code> table. Individual run isolation is not recorded in <code>raw_sales_import</code> because the table schema does not include execution-specific identifiers (like batch ID or run ID). Individual run feedback is surfaced in the execution summary panel above.
        </p>
      </SectionCard>

      {/* ── Category Queue (sales_test) ─────────────────────────────────── */}
      <SectionCard
        title={queue.length > 0 ? `Category Queue (sales_test) (${queue.length} pending)` : 'Category Queue (sales_test)'}
        subtitle="Resolve null categories in sales_test before promoting to main sales table."
        action={
          <button
            onClick={fetchQueue}
            disabled={loadingQueue || resolvingInProgress}
            className="text-xs text-gray-500 border border-gray-200 px-3 py-1.5 rounded-lg hover:bg-gray-50 transition-colors"
          >
            {loadingQueue ? '↻ Loading…' : '↻ Refresh'}
          </button>
        }
      >
        {queue.length === 0 ? (
          <div className="text-center py-10">
            <p className="text-4xl mb-2">✅</p>
            <p className="text-sm font-semibold text-gray-700">All categories resolved</p>
            <p className="text-xs text-gray-400 mt-1">No pending items in sales_test</p>
          </div>
        ) : (
          <>
            <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-2.5 mb-4">
              <p className="text-xs text-amber-800 font-semibold">
                ⚠️ {queue.reduce((sum, q) => sum + q.count, 0)} sale(s) across {queue.length} course name(s) need category assignment in sales_test.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="text-xs" style={{ tableLayout: 'fixed', width: colWidths.reduce((a, b) => a + b, 0) + 'px', minWidth: '100%' }}>
                <colgroup>
                  {colWidths.map((w, i) => <col key={i} style={{ width: w }} />)}
                </colgroup>
                <thead>
                  <tr className="border-b border-gray-100 bg-gray-50">
                    {COLS.map((col, i) => (
                      <th key={col} className="text-left py-2 px-3 text-gray-500 font-semibold select-none"
                          style={{ position: 'relative', overflow: 'hidden' }}>
                        {col}
                        <div
                          onMouseDown={e => startResize(i, e)}
                          style={{
                            position: 'absolute', right: 0, top: 0, bottom: 0, width: 5,
                            cursor: 'col-resize', background: 'transparent',
                            borderRight: '2px solid #e5e7eb',
                          }}
                          title="Drag to resize"
                        />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {queue.map(item => (
                    <tr key={item.id} className="border-b border-gray-50 hover:bg-gray-50 transition-colors">
                      <td className="py-2 px-3 text-gray-600 overflow-hidden" style={{ whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>
                        {item.sale_date || '—'}
                      </td>
                      <td className="py-2 px-3 text-gray-600 overflow-hidden" style={{ whiteSpace: 'nowrap', textOverflow: 'ellipsis' }} title={item.student_name}>
                        {item.student_name || '—'}
                      </td>
                      <td className="py-2 px-3 text-gray-700 font-medium overflow-hidden" style={{ whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>
                        {item.product || '—'}
                      </td>
                      <td className="py-2 px-3 overflow-hidden">
                        <span className="bg-amber-100 text-amber-800 px-2 py-0.5 rounded font-semibold" style={{ display: 'inline-block', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={item.course_name}>
                          {item.course_name || '—'}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-center font-semibold text-gray-700">
                        {item.count}
                      </td>
                      <td className="py-2 px-3">
                        <select
                          value={resolving[item.id] || ''}
                          onChange={e => {
                            const v = e.target.value
                            setResolving(r => ({ ...r, [item.id]: v }))
                          }}
                          className={selectCls}
                          style={{ width: '100%' }}
                        >
                          <option value="">Select category…</option>
                          {categories.map(name => (
                            <option key={name} value={name}>{name}</option>
                          ))}
                          <option value="__new__">➕ Add new category…</option>
                        </select>
                      </td>
                      <td className="py-2 px-3">
                        <div className="flex gap-1.5">
                          <button
                            onClick={() => handleResolveCategory(item)}
                            disabled={!resolving[item.id] || resolving[item.id] === '__new__' || resolvingInProgress}
                            className="text-[10px] bg-emerald-500 text-white px-2.5 py-1 rounded font-semibold hover:bg-emerald-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                          >
                            Resolve
                          </button>
                          <button
                            onClick={() => dismissItem(item)}
                            className="text-[10px] border border-gray-200 text-gray-500 px-2.5 py-1 rounded font-semibold hover:bg-gray-50 transition-colors"
                          >
                            Dismiss
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </SectionCard>

      <Toast msg={toast.msg} type={toast.type} />
    </div>
  )
}
