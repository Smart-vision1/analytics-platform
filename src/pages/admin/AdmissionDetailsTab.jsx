import React, { useState, useEffect, useRef, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { useConfig } from '../../context/ConfigContext'
import { useAuth } from '../../hooks/useAuth'
import { supabase, invokeEdgeFunction } from '../../services/supabaseClient'
import {
  fetchAdmissionPage,
  updateSaleCategory,
  upsertCategoryRule,
  fetchRulesCount,
  extractKeywordSuggestions,
} from '../../services/categoryRulesService'
import { logAction } from '../../utils/logger'

const SALES_CACHE_VERSION = 'v4-fy-user-scoped'

const MONTHS = ['Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec','Jan','Feb','Mar']

const selectCls = 'w-full text-xs border border-gray-200 bg-white rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500'

function TeamMultiSelect({ centres, onlineTeams, selected, onChange }) {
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

  const q = search.toLowerCase()
  const filteredCentres = centres.filter(c => c.toLowerCase().includes(q))
  const filteredOnline = onlineTeams.filter(t => t.toLowerCase().includes(q))

  const isSelected = (name, type) => selected.some(s => s.name === name && s.type === type)
  const toggle = (name, type) => {
    if (isSelected(name, type)) {
      onChange(selected.filter(s => !(s.name === name && s.type === type)))
    } else {
      onChange([...selected, { name, type }])
    }
  }
  const selectAllCentres = () => {
    const allC = centres.map(c => ({ name: c, type: 'centre' }))
    const withoutCentres = selected.filter(s => s.type !== 'centre')
    const allAlreadySelected = centres.every(c => isSelected(c, 'centre'))
    onChange(allAlreadySelected ? withoutCentres : [...withoutCentres, ...allC])
  }
  const selectAllOnline = () => {
    const allO = onlineTeams.map(t => ({ name: t, type: 'online' }))
    const withoutOnline = selected.filter(s => s.type !== 'online')
    const allAlreadySelected = onlineTeams.every(t => isSelected(t, 'online'))
    onChange(allAlreadySelected ? withoutOnline : [...withoutOnline, ...allO])
  }

  const label = selected.length === 0
    ? 'Select teams…'
    : selected.length === 1 ? selected[0].name : `${selected.length} teams`

  const dropdown = open && createPortal(
    <div ref={dropRef} style={{
      position: 'fixed', top: pos.top, left: pos.left, width: 320,
      zIndex: 9999, background: '#fff', border: '1px solid #e5e7eb',
      borderRadius: 12, boxShadow: '0 10px 40px rgba(0,0,0,0.15)'
    }}>
      <div style={{ padding: 10, borderBottom: '1px solid #e5e7eb' }}>
        <input
          autoFocus
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search teams…"
          style={{ width: '100%', fontSize: 12, border: '1px solid #d1d5db', borderRadius: 8, padding: '6px 10px', outline: 'none' }}
        />
      </div>
      <div style={{ maxHeight: 320, overflowY: 'auto' }}>
        {filteredCentres.length > 0 && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', background: '#dbeafe', borderBottom: '2px solid #93c5fd' }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: '#1e40af', textTransform: 'uppercase', letterSpacing: 1 }}>Offline Centres ({filteredCentres.length})</span>
              <button onClick={selectAllCentres} style={{ fontSize: 11, fontWeight: 600, color: '#2563eb', cursor: 'pointer', background: 'none', border: 'none', textDecoration: 'underline' }}>
                {centres.every(c => isSelected(c, 'centre')) ? 'Deselect all' : 'Select all'}
              </button>
            </div>
            {filteredCentres.map(c => (
              <label key={`c-${c}`} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 12px', cursor: 'pointer' }}
                className="hover:bg-blue-50">
                <input type="checkbox" checked={isSelected(c, 'centre')} onChange={() => toggle(c, 'centre')} />
                <span style={{ fontSize: 12, color: '#374151' }}>{c}</span>
              </label>
            ))}
          </>
        )}
        {filteredOnline.length > 0 && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', background: '#f3e8ff', borderTop: '2px solid #c084fc', borderBottom: '2px solid #c084fc' }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: '#6b21a8', textTransform: 'uppercase', letterSpacing: 1 }}>Online Teams ({filteredOnline.length})</span>
              <button onClick={selectAllOnline} style={{ fontSize: 11, fontWeight: 600, color: '#7c3aed', cursor: 'pointer', background: 'none', border: 'none', textDecoration: 'underline' }}>
                {onlineTeams.every(t => isSelected(t, 'online')) ? 'Deselect all' : 'Select all'}
              </button>
            </div>
            {filteredOnline.map(t => (
              <label key={`o-${t}`} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 12px', cursor: 'pointer' }}
                className="hover:bg-purple-50">
                <input type="checkbox" checked={isSelected(t, 'online')} onChange={() => toggle(t, 'online')} />
                <span style={{ fontSize: 12, color: '#374151' }}>{t}</span>
              </label>
            ))}
          </>
        )}
        {filteredCentres.length === 0 && filteredOnline.length === 0 && (
          <p style={{ fontSize: 12, color: '#9ca3af', padding: 16, textAlign: 'center' }}>No matches for "{search}"</p>
        )}
      </div>
      {selected.length > 0 && (
        <div style={{ borderTop: '1px solid #e5e7eb', padding: '8px 12px', background: '#f9fafb', borderRadius: '0 0 12px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontSize: 11, color: '#6b7280' }}>{selected.length} selected</span>
          <button onClick={() => onChange([])} style={{ fontSize: 11, fontWeight: 600, color: '#ef4444', cursor: 'pointer', background: 'none', border: 'none' }}>
            Clear all
          </button>
        </div>
      )}
    </div>,
    document.body
  )

  return (
    <div>
      <button
        ref={btnRef}
        onClick={() => setOpen(o => !o)}
        className={`w-full text-xs border rounded-lg px-3 py-2 bg-white flex items-center gap-1.5 transition-colors text-left
          ${selected.length > 0 ? 'border-blue-500 text-blue-700 bg-blue-50 font-semibold' : 'border-gray-200 text-gray-600 hover:border-gray-300'}`}
      >
        <span className="truncate flex-1">{label}</span>
        <svg className="w-3 h-3 text-gray-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={open ? 'M5 15l7-7 7 7' : 'M19 9l-7 7-7-7'} />
        </svg>
      </button>
      {dropdown}
    </div>
  )
}

export default function AdmissionDetailsTab() {
  const { financialYears, products, categories, centres } = useConfig()
  const { user } = useAuth()

  const [onlineTeams, setOnlineTeams] = useState([])

  // Filters
  const [fy, setFy] = useState('')
  const [month, setMonth] = useState('')
  const [selectedTeams, setSelectedTeams] = useState([])  // [{ name, type:'centre'|'online' }]
  const [product, setProduct] = useState('')

  // Table state
  const [rows, setRows] = useState([])
  const [totalCount, setTotalCount] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [loading, setLoading] = useState(false)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [rulesCount, setRulesCount] = useState(0)

  // Per-row edit / save state
  const [editedRows, setEditedRows] = useState({})
  const [savingRows, setSavingRows] = useState({})
  const [savedRows, setSavedRows] = useState({})

  // Inline rule prompts
  const [rulePrompts, setRulePrompts] = useState({})
  const [selectedChips, setSelectedChips] = useState({})
  const [savingRule, setSavingRule] = useState({})

  const [bulkPrompt, setBulkPrompt] = useState(null)
  // Shape: { triggerId, courseName, category, matchingIds: [id, id, ...] }
  const [applyingBulk, setApplyingBulk] = useState(false)

  const [colWidths, setColWidths] = useState({ studentId: 90, studentName: 130, salesTeam: 150, product: 90, category: 140, courseName: 250, revenue: 100, save: 60 })
  const [isFullPage, setIsFullPage] = useState(false)
  const [rulePreview, setRulePreview] = useState(null)
  const [autoSuggestions, setAutoSuggestions] = useState({})

  const startResize = (colKey, e) => {
    e.preventDefault()
    const startX = e.clientX
    const startW = colWidths[colKey]
    const onMove = me => {
      setColWidths(ws => ({
        ...ws,
        [colKey]: Math.max(40, startW + me.clientX - startX)
      }))
    }
    const onUp = () => {
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
    }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  }

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsFullPage(false)
      }
    }
    if (isFullPage) {
      window.addEventListener('keydown', handleKeyDown)
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isFullPage])

  useEffect(() => {
    supabase
      .from('online_teams')
      .select('name')
      .eq('is_active', true)
      .order('name')
      .then(({ data }) => setOnlineTeams((data || []).map(r => r.name)))
  }, [])

  const resetTable = () => {
    setHasLoaded(false)
    setRows([])
    setTotalCount(0)
    setEditedRows({})
    setRulePrompts({})
    setSelectedChips({})
  }

  const selectedCentreNames = selectedTeams.filter(t => t.type === 'centre').map(t => t.name)
  const selectedOnlineNames = selectedTeams.filter(t => t.type === 'online').map(t => t.name)

  const canLoad = fy && month && selectedTeams.length > 0 && product && !loading

  const doLoad = async (pg, ps) => {
    if (!fy || !month || !selectedTeams.length || !product) return
    setLoading(true)
    try {
      const [result, rc] = await Promise.all([
        fetchAdmissionPage({
          fy,
          month,
          centres: selectedCentreNames,
          onlineTeams: selectedOnlineNames,
          product,
          page: pg,
          pageSize: ps,
        }),
        fetchRulesCount(),
      ])
      setRows(result.data)
      setTotalCount(result.count)
      setRulesCount(rc)
      setHasLoaded(true)

      // Check existing rules against loaded unresolved rows
      const unresolvedRows = result.data.filter(r => !r.category || !categories.includes(r.category))
      if (unresolvedRows.length > 0) {
        const { data: rules } = await supabase
          .from('course_category_rules')
          .select('keyword_1, keyword_2, category, expires_at')
          .or('expires_at.is.null,expires_at.gt.' + new Date().toISOString())
          .order('confirm_count', { ascending: false })
          .limit(200)
        
        if (rules && rules.length > 0) {
          // For each unresolved row, find which rule would match
          const suggestions = {}  // rowId → { category, rule }
          for (const row of unresolvedRows) {
            const cn = (row.course_name || '').toLowerCase()
            for (const rule of rules) {
              const k1Match = cn.includes(rule.keyword_1.toLowerCase())
              const k2Match = !rule.keyword_2 || cn.includes(rule.keyword_2.toLowerCase())
              if (k1Match && k2Match) {
                suggestions[row.id] = {
                  category: rule.category,
                  keyword1: rule.keyword_1,
                  keyword2: rule.keyword_2,
                }
                break  // first matching rule wins (highest confirm_count)
              }
            }
          }
          
          if (Object.keys(suggestions).length > 0) {
            setAutoSuggestions(suggestions)
          } else {
            setAutoSuggestions({})
          }
        } else {
          setAutoSuggestions({})
        }
      } else {
        setAutoSuggestions({})
      }
    } catch (e) {
      console.error('[AdmissionDetailsTab] load error:', e.message)
    } finally {
      setLoading(false)
    }
  }

  const handleLoadClick = () => {
    setPage(1)
    doLoad(1, pageSize)
  }

  const goToPage = (newPage) => {
    setPage(newPage)
    doLoad(newPage, pageSize)
  }

  const changePageSize = (newPs) => {
    setPageSize(newPs)
    setPage(1)
    doLoad(1, newPs)
  }

  const unmatchedCount = rows.filter(r => !r.category || !categories.includes(r.category)).length

  const fmtRevenue = v =>
    v == null ? '—' : '₹' + Number(v).toLocaleString('en-IN')

  const handleCategoryChange = (id, val) => {
    setEditedRows(prev => ({ ...prev, [id]: val }))
  }

  const handleSave = async (row) => {
    const newCat = editedRows[row.id]
    if (!newCat) return
    setSavingRows(prev => ({ ...prev, [row.id]: true }))
    try {
      await updateSaleCategory(row.id, newCat)
      Object.keys(localStorage)
        .filter(k => k.includes(SALES_CACHE_VERSION))
        .forEach(k => localStorage.removeItem(k))
      logAction(user?.email, 'category_corrected', {
        details: `Category updated to "${newCat}" for student ${row.student_user_id || row.id} | course: ${row.course_name || 'unknown'}`,
      }, 'DATA')
      setEditedRows(prev => { const n = { ...prev }; delete n[row.id]; return n })
      setRows(prev => prev.map(r => r.id === row.id ? { ...r, category: newCat } : r))
      setSavedRows(prev => ({ ...prev, [row.id]: true }))
      setTimeout(() => setSavedRows(prev => { const n = { ...prev }; delete n[row.id]; return n }), 2000)

      // After resolving, scan ALL loaded rows for keyword pattern matches
      if (row.course_name) {
        const keywords = extractKeywordSuggestions(row.course_name)
        
        // Find the most distinctive 2 keywords from the resolved course name
        // Priority: year tokens (2027, 2028) + product tokens (IPMAT, CUET, CAT, etc.)
        const yearTokens = keywords.filter(k => /^20\d{2}$/.test(k))
        const productTokens = keywords.filter(k => 
          ['IPMAT', 'CUET', 'CAT', 'CLAT', 'OLET', 'BBA', 'LLB', 'IPM',
           'Test Series', 'Crash Course', 'Live Classroom', 'Fast Track', 'Batch Type B'
          ].some(pt => k.toLowerCase().includes(pt.toLowerCase()))
        )
        
        // Build match pattern: prefer product + year combo
        const patternKeys = []
        if (productTokens.length > 0) patternKeys.push(productTokens[0])
        if (yearTokens.length > 0) patternKeys.push(yearTokens[0])
        // Fallback: use first 2 keywords if no product/year found
        if (patternKeys.length === 0 && keywords.length >= 2) {
          patternKeys.push(keywords[0], keywords[1])
        } else if (patternKeys.length === 0 && keywords.length === 1) {
          patternKeys.push(keywords[0])
        }
        
        if (patternKeys.length > 0) {
          // Scan loaded rows for matches (exclude current row, exclude already-resolved)
          const matchingRows = rows.filter(r => {
            if (r.id === row.id) return false
            if (r.category === newCat) return false  // already has this category
            const cn = (r.course_name || '').toLowerCase()
            return patternKeys.every(pk => cn.includes(pk.toLowerCase()))
          })
          
          if (matchingRows.length > 0) {
            setBulkPrompt({
              triggerId: row.id,
              courseName: patternKeys.join(' + '),  // show pattern like "IPMAT + 2027"
              category: newCat,
              matchingIds: matchingRows.map(r => r.id),
              isPatternMatch: true,  // flag to show different message
            })
          }
        }
      }

      if (row.course_name) {
        const suggestions = extractKeywordSuggestions(row.course_name)
        if (suggestions.length > 0) {
          setRulePrompts(prev => ({ ...prev, [row.id]: { suggestions, category: newCat, courseName: row.course_name } }))
          setSelectedChips(prev => ({ ...prev, [row.id]: { k1: null, k2: null } }))
        }
      }
    } catch (e) {
      console.error('[AdmissionDetailsTab] save error:', e.message)
    } finally {
      setSavingRows(prev => { const n = { ...prev }; delete n[row.id]; return n })
    }
  }

  const handleChipClick = (rowId, chip) => {
    setSelectedChips(prev => {
      const cur = prev[rowId] || { k1: null, k2: null }
      if (cur.k1 === chip) return { ...prev, [rowId]: { k1: cur.k2, k2: null } }
      if (cur.k2 === chip) return { ...prev, [rowId]: { ...cur, k2: null } }
      if (!cur.k1) return { ...prev, [rowId]: { ...cur, k1: chip } }
      return { ...prev, [rowId]: { ...cur, k2: chip } }
    })
  }

  const handleSaveRule = async (rowId) => {
    const prompt = rulePrompts[rowId]
    const chips = selectedChips[rowId] || {}
    if (!chips.k1) return
    setSavingRule(prev => ({ ...prev, [rowId]: true }))
    try {
      await upsertCategoryRule({
        keyword1: chips.k1,
        keyword2: chips.k2 || null,
        category: prompt.category,
        confirmedBy: user?.email || 'admin',
      })
      logAction(user?.email, 'rule_created', {
        details: `Rule saved: "${chips.k1}"${chips.k2 ? ` + "${chips.k2}"` : ''} → ${prompt.category}`,
      }, 'DATA')
      const rc = await fetchRulesCount()
      setRulesCount(rc)
      setRulePrompts(prev => { const n = { ...prev }; delete n[rowId]; return n })

      // After rule saved, scan current page rows for matches
      const k1Lower = chips.k1.toLowerCase()
      const k2Lower = chips.k2 ? chips.k2.toLowerCase() : null
      const matchingRows = rows.filter(r => {
        if (r.category && categories.includes(r.category)) return false // already resolved
        const cn = (r.course_name || '').toLowerCase()
        if (!cn.includes(k1Lower)) return false
        if (k2Lower && !cn.includes(k2Lower)) return false
        return true
      })

      if (matchingRows.length > 0) {
        setRulePreview({
          keyword1: chips.k1,
          keyword2: chips.k2 || null,
          category: prompt.category,
          matchingRows: matchingRows,
        })
      }
    } catch (e) {
      console.error('[AdmissionDetailsTab] rule save error:', e.message)
    } finally {
      setSavingRule(prev => { const n = { ...prev }; delete n[rowId]; return n })
    }
  }

  const handleBulkApply = async () => {
    if (!bulkPrompt) return
    setApplyingBulk(true)
    try {
      await invokeEdgeFunction('admin-sales-ops', {
        method: 'POST',
        headers: { 'x-action': 'resolve-category' },
        body: {
          sale_ids: bulkPrompt.matchingIds,
          category: bulkPrompt.category,
        }
      })
      // Update local rows state
      const idSet = new Set(bulkPrompt.matchingIds)
      setRows(prev => prev.map(r =>
        idSet.has(r.id) ? { ...r, category: bulkPrompt.category } : r
      ))
      // Clear localStorage sales cache
      Object.keys(localStorage)
        .filter(k => k.includes(SALES_CACHE_VERSION))
        .forEach(k => localStorage.removeItem(k))
      logAction(user?.email, 'category_corrected', {
        details: `Bulk applied "${bulkPrompt.category}" to ${bulkPrompt.matchingIds.length} rows with course: "${bulkPrompt.courseName}"`,
      }, 'DATA')

      if (bulkPrompt.isPatternMatch) {
        // Also apply to matching rows on OTHER pages via DB query
        const patternParts = bulkPrompt.courseName.split(' + ')
        const storedFY = fy.replace('FY ', '').replace(/ - /g, '-').replace(/ /g, '')
        let crossPageQuery = supabase
          .from('sales')
          .select('id')
          .eq('fy', storedFY)
          .eq('month_name', month)
          .eq('product', product)
          .or('category.is.null,category.neq."' + bulkPrompt.category + '"')
        
        // Add keyword ILIKE filters
        for (const part of patternParts) {
          crossPageQuery = crossPageQuery.ilike('course_name', `%${part}%`)
        }
        
        // Exclude IDs already applied
        const alreadyApplied = new Set(bulkPrompt.matchingIds)
        const { data: crossPageMatches } = await crossPageQuery
        const extraIds = (crossPageMatches || [])
          .map(r => r.id)
          .filter(id => !alreadyApplied.has(id))
        
        if (extraIds.length > 0) {
          await invokeEdgeFunction('admin-sales-ops', {
            method: 'POST',
            headers: { 'x-action': 'resolve-category' },
            body: { sale_ids: extraIds, category: bulkPrompt.category }
          })
          logAction(user?.email, 'category_corrected', {
            details: `Cross-page pattern applied "${bulkPrompt.category}" to ${extraIds.length} additional rows matching "${bulkPrompt.courseName}"`,
          }, 'DATA')
        }
      }
    } catch (e) {
      console.error('[AdmissionDetailsTab] bulk apply error:', e.message)
    } finally {
      setApplyingBulk(false)
      setBulkPrompt(null)
    }
  }

  const handleBulkSkip = () => setBulkPrompt(null)

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize))
  const from = totalCount === 0 ? 0 : (page - 1) * pageSize + 1
  const to = Math.min(page * pageSize, totalCount)

  const renderContent = () => {
    const mainContent = (
      <div className="space-y-4">
        {/* Styles for resize handles */}
        <style>{`
          .resize-handle {
            position: absolute;
            right: 0;
            top: 0;
            bottom: 0;
            width: 4px;
            cursor: col-resize;
            background-color: #e5e7eb;
            transition: background-color 0.2s;
            z-index: 10;
          }
          .resize-handle:hover {
            background-color: #9ca3af;
          }
        `}</style>

        {isFullPage && (
          <div className="flex items-center justify-between border-b border-gray-200 pb-3 mb-2">
            <h1 className="text-lg font-bold text-gray-800">Admission Details — Full Page</h1>
            <button
              onClick={() => setIsFullPage(false)}
              className="text-xs text-gray-500 border border-gray-200 px-3 py-1.5 rounded-lg hover:bg-gray-50 transition-colors flex items-center gap-1.5"
            >
              <span>✕</span> Exit Full Page
            </button>
          </div>
        )}

      {/* Filter bar */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
          <div>
            <label className="block text-[10px] font-semibold text-gray-500 uppercase tracking-wide mb-1">
              Financial Year
            </label>
            <select value={fy} onChange={e => { setFy(e.target.value); resetTable() }} className={selectCls}>
              <option value="">Select FY…</option>
              {financialYears.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-semibold text-gray-500 uppercase tracking-wide mb-1">
              Month
            </label>
            <select value={month} onChange={e => { setMonth(e.target.value); resetTable() }} className={selectCls}>
              <option value="">Select month…</option>
              {MONTHS.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-semibold text-gray-500 uppercase tracking-wide mb-1">
              Sales Team
            </label>
            <TeamMultiSelect
              centres={centres}
              onlineTeams={onlineTeams}
              selected={selectedTeams}
              onChange={v => { setSelectedTeams(v); resetTable() }}
            />
          </div>

          <div>
            <label className="block text-[10px] font-semibold text-gray-500 uppercase tracking-wide mb-1">
              Product
            </label>
            <select value={product} onChange={e => { setProduct(e.target.value); resetTable() }} className={selectCls}>
              <option value="">Select product…</option>
              {products.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              onClick={handleLoadClick}
              disabled={!canLoad}
              className="text-xs font-semibold bg-blue-600 text-white px-5 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-40 transition-colors"
            >
              {loading ? '⏳ Loading…' : 'Load Records'}
            </button>
            {hasLoaded && (
              <span className="text-xs text-gray-500">
                {totalCount.toLocaleString('en-IN')} record{totalCount !== 1 ? 's' : ''}
              </span>
            )}
          </div>
          
          <button
            onClick={() => setIsFullPage(f => !f)}
            className="text-xs text-gray-500 border border-gray-200 px-3 py-2 rounded-lg hover:bg-gray-50 transition-colors flex items-center gap-1.5"
          >
            {isFullPage ? (
              <>
                <span>✕</span> Exit Full Page
              </>
            ) : (
              <>
                <span>⛶</span> Full Page
              </>
            )}
          </button>
        </div>
      </div>

      {/* Stats row */}
      {hasLoaded && (
        <div className="flex items-center gap-6 px-1">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-amber-400 inline-block" />
            <span className="text-xs text-gray-600">{unmatchedCount} unmatched categories in this view</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
            <span className="text-xs text-gray-600">{rulesCount} course rules learned</span>
          </div>
        </div>
      )}

      {/* Empty state */}
      {hasLoaded && rows.length === 0 && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-12 text-center">
          <p className="text-sm text-gray-400">No records found</p>
        </div>
      )}

      {/* Table */}
      {hasLoaded && rows.length > 0 && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          {/* Sticky banners container */}
          <div style={{ position: 'sticky', top: 0, zIndex: 20, background: 'white' }}>
            {/* Bulk apply banner */}
            {bulkPrompt && (
              <div style={{ padding: '12px 16px', background: '#eef2ff', borderBottom: '1px solid #c7d2fe' }} className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="text-2xl">⚡</span>
                  <div>
                    <p className="text-sm font-semibold text-indigo-800">
                      {bulkPrompt.matchingIds.length} more row{bulkPrompt.matchingIds.length !== 1 ? 's' : ''} {bulkPrompt.isPatternMatch ? 'matching pattern' : 'with the same course name'}
                    </p>
                    <p className="text-xs text-indigo-600 mt-0.5">
                      Apply <strong>"{bulkPrompt.category}"</strong> to all rows {bulkPrompt.isPatternMatch ? <>containing <strong>"{bulkPrompt.courseName}"</strong></> : <>matching "{bulkPrompt.courseName.length > 60 ? bulkPrompt.courseName.slice(0, 60) + '…' : bulkPrompt.courseName}"</>}?
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button
                    onClick={handleBulkApply}
                    disabled={applyingBulk}
                    className="text-xs font-semibold bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 disabled:opacity-50 transition-colors"
                  >
                    {applyingBulk ? '⏳ Applying…' : `Apply to All ${bulkPrompt.matchingIds.length}`}
                  </button>
                  <button
                    onClick={handleBulkSkip}
                    className="text-xs text-gray-500 border border-gray-200 px-3 py-2 rounded-lg hover:bg-gray-50 transition-colors"
                  >
                    Skip
                  </button>
                </div>
              </div>
            )}

            {/* Auto-suggestions banner */}
            {Object.keys(autoSuggestions).length > 0 && (
              <div style={{ padding: '12px 16px', background: '#f0fdf4', borderBottom: '1px solid #bbf7d0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 18 }}>💡</span>
                  <div>
                    <span style={{ fontSize: 13, fontWeight: 600, color: '#166534' }}>
                      {Object.keys(autoSuggestions).length} rows can be auto-resolved using existing rules
                    </span>
                  </div>
                </div>
                <button
                  onClick={async () => {
                    const byCat = {}
                    for (const [id, sug] of Object.entries(autoSuggestions)) {
                      if (!byCat[sug.category]) byCat[sug.category] = []
                      byCat[sug.category].push(Number(id))
                    }
                    try {
                      for (const [cat, ids] of Object.entries(byCat)) {
                        await invokeEdgeFunction('admin-sales-ops', {
                          method: 'POST',
                          headers: { 'x-action': 'resolve-category' },
                          body: { sale_ids: ids, category: cat }
                        })
                      }
                      setRows(prev => prev.map(r => 
                        autoSuggestions[r.id] ? { ...r, category: autoSuggestions[r.id].category } : r
                      ))
                      Object.keys(localStorage)
                        .filter(k => k.includes(SALES_CACHE_VERSION))
                        .forEach(k => localStorage.removeItem(k))
                      logAction(user?.email, 'category_corrected', {
                        details: `Auto-applied rules to ${Object.keys(autoSuggestions).length} rows`,
                      }, 'DATA')
                      setAutoSuggestions({})
                    } catch (e) {
                       console.error('Auto-apply error:', e.message)
                    }
                  }}
                  style={{ fontSize: 12, fontWeight: 600, background: '#16a34a', color: 'white', padding: '8px 16px', borderRadius: 8, border: 'none', cursor: 'pointer' }}
                >
                  Apply All Suggestions
                </button>
              </div>
            )}

            {/* Rule preview banner */}
            {rulePreview && (
              <div style={{ padding: '12px 16px', background: '#ecfdf5', borderBottom: '2px solid #6ee7b7', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <p style={{ fontSize: 14, fontWeight: 700, color: '#065f46' }}>
                    🎯 New rule matches {rulePreview.matchingRows.length} more unresolved row{rulePreview.matchingRows.length !== 1 ? 's' : ''}
                  </p>
                  <p style={{ fontSize: 12, color: '#047857', marginTop: 4 }}>
                    Rule: "{rulePreview.keyword1}"{rulePreview.keyword2 ? ` + "${rulePreview.keyword2}"` : ''} → <strong>{rulePreview.category}</strong>
                  </p>
                  <div style={{ marginTop: 8, maxHeight: 100, overflowY: 'auto' }}>
                    {rulePreview.matchingRows.slice(0, 5).map(r => (
                      <div key={r.id} style={{ fontSize: 11, color: '#374151', padding: '2px 0' }}>
                        • {r.course_name?.slice(0, 80)}{(r.course_name?.length || 0) > 80 ? '…' : ''} — {r.centre_name || r.online_team}
                      </div>
                    ))}
                    {rulePreview.matchingRows.length > 5 && (
                      <div style={{ fontSize: 11, color: '#6b7280', padding: '2px 0' }}>
                        ...and {rulePreview.matchingRows.length - 5} more
                      </div>
                    )}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                  <button
                    onClick={async () => {
                      try {
                        await invokeEdgeFunction('admin-sales-ops', {
                          method: 'POST',
                          headers: { 'x-action': 'resolve-category' },
                          body: {
                            sale_ids: rulePreview.matchingRows.map(r => r.id),
                            category: rulePreview.category,
                          }
                        })
                        const idSet = new Set(rulePreview.matchingRows.map(r => r.id))
                        setRows(prev => prev.map(r => idSet.has(r.id) ? { ...r, category: rulePreview.category } : r))
                        Object.keys(localStorage)
                          .filter(k => k.includes(SALES_CACHE_VERSION))
                          .forEach(k => localStorage.removeItem(k))
                        logAction(user?.email, 'category_corrected', {
                          details: `Rule preview applied "${rulePreview.category}" to ${rulePreview.matchingRows.length} rows via rule: "${rulePreview.keyword1}"${rulePreview.keyword2 ? ` + "${rulePreview.keyword2}"` : ''}`,
                        }, 'DATA')
                        setRulePreview(null)
                      } catch (e) {
                        console.error('Rule preview apply error:', e.message)
                      }
                    }}
                    style={{ fontSize: 12, fontWeight: 600, background: '#059669', color: 'white', padding: '8px 16px', borderRadius: 8, border: 'none', cursor: 'pointer' }}
                  >
                    Apply to All {rulePreview.matchingRows.length}
                  </button>
                  <button
                    onClick={() => setRulePreview(null)}
                    style={{ fontSize: 12, color: '#6b7280', padding: '8px 12px', borderRadius: 8, border: '1px solid #d1d5db', background: 'white', cursor: 'pointer' }}
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Table with sticky header */}
          <div style={{ maxHeight: isFullPage ? 'calc(100vh - 280px)' : '70vh', overflowY: 'auto' }}>
            <div className="overflow-x-auto">
              <table className="w-full text-xs" style={{ tableLayout: 'fixed' }}>
                <thead className="bg-gray-50 border-b border-gray-100" style={{ position: 'sticky', top: 0, zIndex: 10 }}>
                  <tr>
                    <th className="text-left px-4 py-3 text-gray-500 font-semibold whitespace-nowrap" style={{ width: colWidths.studentId, minWidth: colWidths.studentId, position: 'relative' }}>
                      Student ID
                      <div className="resize-handle" onMouseDown={e => startResize('studentId', e)} />
                    </th>
                    <th className="text-left px-4 py-3 text-gray-500 font-semibold" style={{ width: colWidths.studentName, minWidth: colWidths.studentName, position: 'relative' }}>
                      Student Name
                      <div className="resize-handle" onMouseDown={e => startResize('studentName', e)} />
                    </th>
                    <th className="text-left px-4 py-3 text-gray-500 font-semibold" style={{ width: colWidths.salesTeam, minWidth: colWidths.salesTeam, position: 'relative' }}>
                      Sales Team
                      <div className="resize-handle" onMouseDown={e => startResize('salesTeam', e)} />
                    </th>
                    <th className="text-left px-4 py-3 text-gray-500 font-semibold" style={{ width: colWidths.product, minWidth: colWidths.product, position: 'relative' }}>
                      Product
                      <div className="resize-handle" onMouseDown={e => startResize('product', e)} />
                    </th>
                    <th className="text-left px-4 py-3 text-gray-500 font-semibold" style={{ width: colWidths.category, minWidth: colWidths.category, position: 'relative' }}>
                      Category ✏
                      <div className="resize-handle" onMouseDown={e => startResize('category', e)} />
                    </th>
                    <th className="text-left px-4 py-3 text-gray-500 font-semibold" style={{ width: colWidths.courseName, minWidth: colWidths.courseName, position: 'relative' }}>
                      Course Name
                      <div className="resize-handle" onMouseDown={e => startResize('courseName', e)} />
                    </th>
                    <th className="text-right px-4 py-3 text-gray-500 font-semibold" style={{ width: colWidths.revenue, minWidth: colWidths.revenue, position: 'relative' }}>
                      Revenue
                      <div className="resize-handle" onMouseDown={e => startResize('revenue', e)} />
                    </th>
                    <th className="text-center px-4 py-3 text-gray-500 font-semibold" style={{ width: colWidths.save, minWidth: colWidths.save, position: 'relative' }}>
                      Save
                      <div className="resize-handle" onMouseDown={e => startResize('save', e)} />
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {rows.map(row => {
                    const isOnline = !!row.online_team
                    const teamDisplay = isOnline ? row.online_team : row.centre_name
                    const isDirty = row.id in editedRows
                    const curCategory = isDirty ? editedRows[row.id] : (row.category || '')
                    const isUnmatched = !row.category || !categories.includes(row.category)
                    const isSaving = !!savingRows[row.id]
                    const isSaved = !!savedRows[row.id]
                    const prompt = rulePrompts[row.id]
                    const chips = selectedChips[row.id] || { k1: null, k2: null }

                    return (
                      <React.Fragment key={row.id}>
                        <tr className={isUnmatched && !isDirty ? 'bg-amber-50' : 'bg-white'}>
                          <td className="px-4 py-2.5 text-gray-500 font-mono text-[11px]" style={{ width: colWidths.studentId, minWidth: colWidths.studentId, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {row.student_user_id || '—'}
                          </td>
                          <td className="px-4 py-2.5 font-medium text-gray-800" style={{ width: colWidths.studentName, minWidth: colWidths.studentName, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {row.student_name || '—'}
                          </td>
                          <td className="px-4 py-2.5" style={{ width: colWidths.salesTeam, minWidth: colWidths.salesTeam }}>
                            <div className="flex items-center gap-1.5 overflow-hidden" style={{ textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full flex-shrink-0 ${
                                isOnline ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'
                              }`}>
                                {isOnline ? 'Online' : 'Offline'}
                              </span>
                              <span className="text-gray-600 truncate">{teamDisplay || '—'}</span>
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-gray-600" style={{ width: colWidths.product, minWidth: colWidths.product, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {row.product || '—'}
                          </td>
                          <td className="px-4 py-2.5" style={{ width: colWidths.category, minWidth: colWidths.category }}>
                            <select
                              value={curCategory}
                              onChange={e => handleCategoryChange(row.id, e.target.value)}
                              className={`text-xs border rounded-lg px-2 py-1 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-colors w-full
                                ${isDirty ? 'border-indigo-500' : 'border-gray-200'}`}
                            >
                              <option value="">— none —</option>
                              {categories.map(c => <option key={c} value={c}>{c}</option>)}
                            </select>
                            {autoSuggestions[row.id] && isUnmatched && !isDirty && (
                              <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 4 }}>
                                <span style={{ fontSize: 10, color: '#059669', fontWeight: 600 }}>
                                  Suggested: {autoSuggestions[row.id].category}
                                </span>
                                <button
                                  onClick={() => {
                                    handleCategoryChange(row.id, autoSuggestions[row.id].category)
                                  }}
                                  style={{ fontSize: 10, color: '#2563eb', background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline' }}
                                >
                                  Apply
                                </button>
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-gray-500" style={{ width: colWidths.courseName, minWidth: colWidths.courseName, overflow: 'hidden' }}>
                            <span className="block truncate" title={row.course_name || ''}>
                              {row.course_name || '—'}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right font-semibold text-gray-800 whitespace-nowrap" style={{ width: colWidths.revenue, minWidth: colWidths.revenue }}>
                            {fmtRevenue(row.revenue)}
                          </td>
                          <td className="px-4 py-2.5 text-center w-16" style={{ width: colWidths.save, minWidth: colWidths.save }}>
                            {isSaved ? (
                              <span className="text-emerald-600 font-bold">✓</span>
                            ) : (
                              <button
                                onClick={() => handleSave(row)}
                                disabled={!isDirty || isSaving}
                                className="text-[11px] font-semibold bg-indigo-600 text-white px-2.5 py-1 rounded-lg hover:bg-indigo-700 disabled:opacity-30 transition-colors min-w-[36px]"
                              >
                                {isSaving ? '…' : 'Save'}
                              </button>
                            )}
                          </td>
                        </tr>

                        {/* Inline rule creation prompt */}
                        {prompt && (
                          <tr key={`${row.id}-rule`}>
                            <td colSpan={8} className="px-5 py-3 bg-indigo-50 border-t border-indigo-100">
                              <p className="text-xs font-medium text-indigo-700 mb-2">
                                Create a reusable rule? Pick 1-2 keywords that identify{' '}
                                <strong>{prompt.category}</strong>
                              </p>
                              <div className="flex flex-wrap gap-1.5 mb-2">
                                {prompt.suggestions.map(chip => {
                                  const isK1 = chips.k1 === chip
                                  const isK2 = chips.k2 === chip
                                  return (
                                    <button
                                      key={chip}
                                      onClick={() => handleChipClick(row.id, chip)}
                                      className={`text-xs px-2.5 py-1 rounded-lg border font-medium transition-colors
                                        ${isK1
                                          ? 'bg-indigo-600 text-white border-indigo-600'
                                          : isK2
                                            ? 'bg-indigo-500 text-white border-indigo-500'
                                            : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'}`}
                                    >
                                      {chip}
                                    </button>
                                  )
                                })}
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  onClick={() => handleSaveRule(row.id)}
                                  disabled={!chips.k1 || savingRule[row.id]}
                                  className="text-xs font-semibold bg-indigo-600 text-white px-3 py-1.5 rounded-lg hover:bg-indigo-700 disabled:opacity-50 transition-colors"
                                >
                                  {savingRule[row.id] ? 'Saving…' : 'Create Rule'}
                                </button>
                                <button
                                  onClick={() => setRulePrompts(prev => { const n = { ...prev }; delete n[row.id]; return n })}
                                  className="text-xs text-gray-500 border border-gray-200 px-3 py-1.5 rounded-lg hover:bg-gray-50 transition-colors"
                                >
                                  Skip
                                </button>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pagination footer */}
          <div className="px-5 py-3 border-t border-gray-100 flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs text-gray-500">Rows per page</span>
              <select
                value={pageSize}
                onChange={e => changePageSize(Number(e.target.value))}
                className="text-xs border border-gray-200 rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value={25}>25</option>
                <option value={50}>50</option>
              </select>
            </div>
            <div className="flex items-center gap-3 text-xs text-gray-600">
              <span>{from}–{to} of {totalCount.toLocaleString('en-IN')}</span>
              <button
                onClick={() => goToPage(page - 1)}
                disabled={page <= 1}
                className="w-7 h-7 flex items-center justify-center rounded hover:bg-gray-100 disabled:opacity-30 transition-colors font-bold"
              >
                ‹
              </button>
              <span className="font-medium">{page} / {totalPages}</span>
              <button
                onClick={() => goToPage(page + 1)}
                disabled={page >= totalPages}
                className="w-7 h-7 flex items-center justify-center rounded hover:bg-gray-100 disabled:opacity-30 transition-colors font-bold"
              >
                ›
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
    )

    if (isFullPage) {
      return createPortal(
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 9998,
          background: 'white',
          overflowY: 'auto',
          padding: 24
        }}>
          {mainContent}
        </div>,
        document.body
      )
    }

    return mainContent
  }

  return renderContent()
}
