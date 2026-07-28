import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { useAuth } from '../hooks/useAuth'
import { useConfig } from '../context/ConfigContext'
import { useSalesData } from '../hooks/useSalesData'
import * as playgroundService from '../services/playgroundService'
import { resolveGridData } from '../utils/playgroundEngine'
import { useHyperFormula } from '../utils/playgroundFormulas'
import Toolbar from '../components/playground/Toolbar'
import FormulaBar from '../components/playground/FormulaBar'
import SheetGrid from '../components/playground/SheetGrid'
import FilterSidebar from '../components/playground/FilterSidebar'
import ChartPanel from '../components/playground/ChartPanel'
import SheetList from '../components/playground/SheetList'
import TemplatePicker from '../components/playground/TemplatePicker'
import * as XLSX from 'xlsx'
import { FileSpreadsheet, Plus } from 'lucide-react'
import { getColLetter } from '../components/playground/FormulaBar'

function makeEmptyColumns(count, offset = 0) {
  const cols = []
  for (let i = 0; i < count; i++) {
    const letter = getColLetter(offset + i)
    cols.push({
      id: `col-${letter}-${Math.random().toString(36).substring(7)}`,
      header: '',
      type: 'manual',
      filters: null
    })
  }
  return cols
}

export default function PlaygroundPage() {
  const { user, isAdmin, allowedCentres } = useAuth()
  const config = useConfig()
  const { rawData: salesData, filterOptions } = useSalesData()

  // ─── STAGE/VIEW STATE ───
  const [view, setView] = useState('landing') // 'landing' | 'template' | 'sheet'
  const [isLoadingSheets, setIsLoadingSheets] = useState(false)
  const [mySheets, setMySheets] = useState([])
  const [sharedSheets, setSharedSheets] = useState([])

  // ─── ACTIVE SHEET STATE ───
  const [currentSheet, setCurrentSheet] = useState(null)
  const [columns, setColumns] = useState([])
  const [globalFilters, setGlobalFilters] = useState({
    fy: config?.currentFY || 'FY 26 - 27',
    months: [],
    products: [],
    cocoFofo: 'All',
    centres: []
  })
  const [rawCells, setRawCells] = useState({})

  // ─── UI PANELS/MODALS ───
  const [selectedCell, setSelectedCell] = useState(null)
  const [filterSidebarOpen, setFilterSidebarOpen] = useState(false)
  const [activeFilterColumn, setActiveFilterColumn] = useState(null) // null = global
  const [chartPanelOpen, setChartPanelOpen] = useState(false)
  const [chartFullScreen, setChartFullScreen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [shareEmails, setShareEmails] = useState('')

  // ─── DIRTY/SAVE STATE ───
  const [isDirty, setIsDirty] = useState(false)
  const [lastSaved, setLastSaved] = useState(null)
  const [isSaving, setIsSaving] = useState(false)

  // ─── 1. LOAD SHEETS ON MOUNT ───
  const loadSheets = useCallback(async () => {
    if (!user?.email) return
    setIsLoadingSheets(true)
    try {
      const [own, shared] = await Promise.all([
        playgroundService.getUserSheets(user.email),
        playgroundService.getSharedWithMeSheets(user.email)
      ])
      setMySheets(own)
      setSharedSheets(shared)
    } catch (e) {
      console.error('Error loading sheets:', e.message)
    } finally {
      setIsLoadingSheets(false)
    }
  }, [user?.email])

  useEffect(() => {
    loadSheets()
  }, [loadSheets])

  // ─── 2. RESOLVE GRID ROWS REACTIVELY ───
  const classroomCats = config?.classroomCats || []
  const classroomCatsSet = useMemo(() => {
    return new Set(classroomCats)
  }, [classroomCats])

  const resolvedData = useMemo(() => {
    return resolveGridData({
      columns,
      globalFilters,
      salesData,
      classroomCatsSet,
      allowedCentres: isAdmin ? [] : allowedCentres
    })
  }, [columns, globalFilters, salesData, classroomCatsSet, allowedCentres, isAdmin])

  // Dynamic grid height: resolved rows padded to at least 50 empty rows below the last active row
  const rows = useMemo(() => {
    const dataRows = resolvedData.rows || []
    
    // Find the maximum row index that has any edited raw cell
    let maxRowIdxWithRawCell = -1
    Object.keys(rawCells).forEach(key => {
      const parts = key.split('-')
      if (parts.length === 2) {
        const rIdx = parseInt(parts[0], 10)
        if (!isNaN(rIdx) && rIdx > maxRowIdxWithRawCell) {
          const val = rawCells[key]
          if (val !== undefined && val !== null && String(val).trim() !== '') {
            maxRowIdxWithRawCell = rIdx
          }
        }
      }
    })

    const totalGridHeight = Math.max(dataRows.length, maxRowIdxWithRawCell + 1) + 50
    
    const finalRows = []
    for (let i = 0; i < totalGridHeight; i++) {
      if (i < dataRows.length) {
        finalRows.push(dataRows[i])
      } else {
        finalRows.push({
          id: `empty-row-${i}`,
          dimensionValues: {},
          metricValues: {}
        })
      }
    }
    return finalRows
  }, [resolvedData.rows, rawCells])

  // ─── 3. HYPERFORMULA INTEGRATION ───
  // Map resolved rows & manual overrides into a flat 2D array for HyperFormula
  const grid2D = useMemo(() => {
    return rows.map((row, rowIdx) => {
      return columns.map((col, colIdx) => {
        const cellKey = `${rowIdx}-${col.id}`
        if (rawCells[cellKey] !== undefined) {
          return rawCells[cellKey]
        }
        return row.metricValues[col.id] !== undefined ? row.metricValues[col.id] : ''
      })
    })
  }, [rows, columns, rawCells])

  const { getCellValue, evaluateFormula } = useHyperFormula(grid2D)

  // Compute evaluated values for cells starting with '='
  const formulaValues = useMemo(() => {
    const vals = {}
    rows.forEach((row, rowIdx) => {
      columns.forEach((col, colIdx) => {
        const cellKey = `${rowIdx}-${col.id}`
        const rawVal = rawCells[cellKey] !== undefined ? rawCells[cellKey] : row.metricValues[col.id]
        if (String(rawVal || '').startsWith('=')) {
          vals[`${rowIdx}-${colIdx}`] = getCellValue(rowIdx, colIdx)
        }
      })
    })
    return vals
  }, [rows, columns, rawCells, getCellValue])

  // Get active cell value for FormulaBar
  const selectedCellValue = useMemo(() => {
    if (!selectedCell) return ''
    const { row, col } = selectedCell
    const colDef = columns[col]
    if (!colDef) return ''
    const cellKey = `${row}-${colDef.id}`
    if (rawCells[cellKey] !== undefined) {
      return String(rawCells[cellKey])
    }
    const rowObj = rows[row]
    if (!rowObj) return ''
    return String(rowObj.metricValues[colDef.id] !== undefined ? rowObj.metricValues[colDef.id] : '')
  }, [selectedCell, columns, rawCells, rows])

  // ─── 4. SHEET ACTIONS ───

  const handleOpenSheet = async (id) => {
    setIsLoadingSheets(true)
    try {
      const sheet = await playgroundService.getSheetById(id)
      setCurrentSheet(sheet)
      const data = sheet.sheet_data || {}
      setColumns(data.columns || [])
      setGlobalFilters(data.globalFilters || {
        fy: config?.currentFY || 'FY 26 - 27',
        months: [],
        products: [],
        cocoFofo: 'All',
        centres: []
      })
      setRawCells(data.rawCells || {})
      setIsDirty(false)
      setLastSaved(sheet.updated_at ? new Date(sheet.updated_at) : null)
      setView('sheet')
    } catch (e) {
      alert(`Error loading worksheet: ${e.message}`)
    } finally {
      setIsLoadingSheets(false)
    }
  }

  const handleCreateNewSheet = () => {
    setView('template')
  }

  const handleSelectTemplate = async (templateConfig) => {
    if (!user?.email) return
    setIsSaving(true)
    try {
      const name = `New Sheet - ${new Date().toLocaleDateString()}`
      
      // Generate at least 10 columns (filling first with template columns)
      const templateCols = templateConfig.columns || []
      const needed = Math.max(0, 10 - templateCols.length)
      const extraCols = makeEmptyColumns(needed, templateCols.length)
      const finalColumns = [...templateCols, ...extraCols]

      const sheetObj = {
        sheet_name: name,
        sheet_data: {
          columns: finalColumns,
          globalFilters: templateConfig.globalFilters,
          rawCells: {}
        },
        is_shared: false,
        shared_with: [],
        user_email: user.email
      }
      const newSheet = await playgroundService.saveSheet(sheetObj)
      setCurrentSheet(newSheet)
      setColumns(finalColumns)
      setGlobalFilters(templateConfig.globalFilters)
      setRawCells({})
      setIsDirty(false)
      setLastSaved(new Date())
      setView('sheet')
      loadSheets()
    } catch (e) {
      alert(`Error creating template: ${e.message}`)
    } finally {
      setIsSaving(false)
    }
  }

  const handleStartBlank = async () => {
    await handleSelectTemplate({
      columns: [],
      globalFilters: {
        fy: config?.currentFY || 'FY 26 - 27',
        months: [],
        products: [],
        cocoFofo: 'All',
        centres: []
      }
    })
  }

  const handleSave = async (silent = false) => {
    if (!currentSheet || !user?.email) return
    if (!silent) setIsSaving(true)

    try {
      const updated = await playgroundService.saveSheet({
        id: currentSheet.id,
        sheet_name: currentSheet.sheet_name,
        sheet_data: { columns, globalFilters, rawCells },
        is_shared: currentSheet.is_shared,
        shared_with: currentSheet.shared_with,
        user_email: user.email
      })
      setCurrentSheet(updated)
      setIsDirty(false)
      setLastSaved(new Date())
    } catch (e) {
      console.error('Error saving worksheet:', e.message)
      if (!silent) alert(`Failed to save: ${e.message}`)
    } finally {
      if (!silent) setIsSaving(false)
    }
  }

  // Auto-save: debounced 30 seconds
  useEffect(() => {
    if (!isDirty || !currentSheet) return

    const timer = setTimeout(() => {
      handleSave(true)
    }, 30000)

    return () => clearTimeout(timer)
  }, [columns, globalFilters, rawCells, isDirty, currentSheet])

  const handleDeleteSheet = async (id) => {
    try {
      await playgroundService.deleteSheet(id, user.email)
      loadSheets()
    } catch (e) {
      alert(`Error deleting worksheet: ${e.message}`)
    }
  }

  const handleRenameSheet = async (id, newName) => {
    try {
      const sheet = mySheets.find(s => s.id === id)
      if (!sheet) return
      await playgroundService.saveSheet({
        ...sheet,
        sheet_name: newName,
        user_email: user.email
      })
      loadSheets()
    } catch (e) {
      alert(`Error renaming worksheet: ${e.message}`)
    }
  }

  const handleShareSubmit = async () => {
    if (!currentSheet) return
    const emails = shareEmails
      .split(',')
      .map(e => e.trim().toLowerCase())
      .filter(Boolean)

    setIsSaving(true)
    try {
      await playgroundService.shareSheet(currentSheet.id, user.email, emails)
      setCurrentSheet(prev => ({
        ...prev,
        is_shared: true,
        shared_with: emails
      }))
      setShareOpen(false)
      setShareEmails('')
      alert('Worksheet shared successfully!')
    } catch (e) {
      alert(`Error sharing: ${e.message}`)
    } finally {
      setIsSaving(false)
    }
  }

  // ─── 5. GRID INTERACTORS ───

  const handleCellChange = (rowIdx, colId, value) => {
    setRawCells(prev => ({
      ...prev,
      [`${rowIdx}-${colId}`]: value
    }))
    setIsDirty(true)
  }

  const handleHeaderChange = (colId, newHeader, newType) => {
    let resolvedType = 'manual'
    if (newType) {
      resolvedType = newType
    } else {
      const hLower = (newHeader || '').trim().toLowerCase()
      if (hLower.startsWith('=')) {
        resolvedType = 'formula'
      } else {
        const isDim = ['centre', 'center', 'product', 'month', 'fy', 'financial year', 'category', 'coco/fofo', 'type', 'mode', 'exam year', 'examyear'].some(k => hLower.includes(k))
        const isMet = ['revenue', 'admissions', 'count', 'arpu', 'target'].some(k => hLower.includes(k))
        if (isDim) resolvedType = 'dimension'
        else if (isMet) resolvedType = 'metric'
      }
    }

    setColumns(prev =>
      prev.map(col => {
        if (col.id === colId) {
          return { ...col, header: newHeader, type: resolvedType }
        }
        return col
      })
    )
    setIsDirty(true)

    // Auto-open filter sidebar for metric columns
    if (resolvedType === 'metric') {
      setActiveFilterColumn(colId)
      setFilterSidebarOpen(true)
    }
  }

  const handleAddColumn = () => {
    const letter = getColLetter(columns.length)
    const newCol = {
      id: `col-${letter}-${Math.random().toString(36).substring(7)}`,
      header: '',
      type: 'manual',
      filters: null
    }
    setColumns(prev => [...prev, newCol])
    setIsDirty(true)
  }

  // ─── 6. FILTERS SIDEBAR CONTROLS ───

  const handleColumnHeaderClick = (colId) => {
    setActiveFilterColumn(colId)
    setFilterSidebarOpen(true)
  }

  const handleGlobalFilterChange = (filters) => {
    setGlobalFilters(filters)
    setIsDirty(true)
  }

  const handleColumnFilterChange = (colId, filters) => {
    setColumns(prev =>
      prev.map(col => (col.id === colId ? { ...col, filters } : col))
    )
    setIsDirty(true)
  }

  // ─── 7. EXPORTS ───

  const handleExportCSV = () => {
    if (!currentSheet) return
    const headers = columns.map(c => c.header || c.id)
    const csvRows = [headers.join(',')]

    rows.forEach((row, rowIdx) => {
      const line = columns.map((col, colIdx) => {
        const val = formulaValues[`${rowIdx}-${colIdx}`] !== undefined
          ? formulaValues[`${rowIdx}-${colIdx}`]
          : rawCells[`${rowIdx}-${col.id}`] !== undefined
            ? rawCells[`${rowIdx}-${col.id}`]
            : row.metricValues[col.id] || ''
        
        const cleanVal = String(val).replace(/"/g, '""')
        return `"${cleanVal}"`
      })
      csvRows.push(line.join(','))
    })

    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.setAttribute('download', `${currentSheet.sheet_name}.csv`)
    link.click()
  }

  const handleExportExcel = () => {
    if (!currentSheet) return
    const headers = columns.map(c => c.header || c.id)
    const data = [headers]

    rows.forEach((row, rowIdx) => {
      const line = columns.map((col, colIdx) => {
        return formulaValues[`${rowIdx}-${colIdx}`] !== undefined
          ? formulaValues[`${rowIdx}-${colIdx}`]
          : rawCells[`${rowIdx}-${col.id}`] !== undefined
            ? rawCells[`${rowIdx}-${col.id}`]
            : row.metricValues[col.id] || ''
      })
      data.push(line)
    })

    const ws = XLSX.utils.aoa_to_sheet(data)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Worksheet')
    XLSX.writeFile(wb, `${currentSheet.sheet_name}.xlsx`)
  }

  // Find filter configuration object for sidebar
  const activeSidebarFilter = useMemo(() => {
    if (activeFilterColumn === null) return null
    return columns.find(c => c.id === activeFilterColumn) || null
  }, [activeFilterColumn, columns])

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-slate-50 relative select-none">
      
      {/* ─── LANDING VIEW ─── */}
      {view === 'landing' && (
        <div className="flex-1 overflow-y-auto px-6 py-8">
          <div className="max-w-6xl mx-auto flex items-center justify-between pb-6 border-b border-gray-200 mb-8">
            <div>
              <h1 className="text-xl font-extrabold text-gray-900 leading-tight">Analytics Playground</h1>
              <p className="text-xs text-gray-400 mt-1">Build, compute, and share custom worksheets and pacing charts from sales data.</p>
            </div>
            
            <button
              onClick={handleCreateNewSheet}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-md hover:shadow-lg active:scale-95 transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Create Worksheet</span>
            </button>
          </div>

          <div className="max-w-6xl mx-auto">
            <SheetList
              mySheets={mySheets}
              sharedSheets={sharedSheets}
              onOpenSheet={handleOpenSheet}
              onDeleteSheet={handleDeleteSheet}
              onRenameSheet={handleRenameSheet}
              isLoading={isLoadingSheets}
            />
          </div>
        </div>
      )}

      {/* ─── TEMPLATE PICKER VIEW ─── */}
      {view === 'template' && (
        <div className="flex-1 overflow-y-auto bg-gray-50 flex items-center justify-center">
          <div className="w-full relative py-6">
            <button
              onClick={() => setView('landing')}
              className="absolute left-6 top-6 text-xs text-gray-500 hover:text-gray-800 font-semibold"
            >
              ← Back to List
            </button>
            <TemplatePicker
              onSelectTemplate={handleSelectTemplate}
              onSkip={handleStartBlank}
              currentFY={config?.currentFY}
            />
          </div>
        </div>
      )}

      {/* ─── SHEET VIEW ─── */}
      {view === 'sheet' && currentSheet && (
        <div className="flex-1 flex flex-col overflow-hidden relative">
          
          {/* 1. Toolbar */}
          <Toolbar
            sheetName={currentSheet.sheet_name}
            onSheetNameChange={(name) => {
              setCurrentSheet(prev => ({ ...prev, sheet_name: name }))
              setIsDirty(true)
            }}
            onSave={() => handleSave(false)}
            onAddChart={() => setChartPanelOpen(prev => !prev)}
            onExportCSV={handleExportCSV}
            onExportExcel={handleExportExcel}
            onShare={() => setShareOpen(true)}
            onBackToList={() => {
              if (isDirty) {
                if (window.confirm('You have unsaved changes. Save before returning?')) {
                  handleSave(false)
                }
              }
              setView('landing')
            }}
            isSaving={isSaving}
            lastSaved={lastSaved}
            isDirty={isDirty}
          />

          {/* 2. Formula Bar */}
          <FormulaBar
            selectedCell={selectedCell}
            value={selectedCellValue}
            onChange={(value) => {
              if (selectedCell) {
                const { row, col } = selectedCell
                const colDef = columns[col]
                if (colDef) {
                  handleCellChange(row, colDef.id, value)
                }
              }
            }}
            onCommit={() => {
              // Just blur focus, SheetGrid KeyDown logic handles down movements
            }}
          />

          {/* 3. Main Sheet Grid (Remaining height, scrolls internally) */}
          <div className="flex-1 overflow-hidden flex flex-col relative">
            <SheetGrid
              columns={columns}
              rows={rows}
              onCellChange={handleCellChange}
              onColumnHeaderChange={handleHeaderChange}
              onColumnHeaderClick={handleColumnHeaderClick}
              selectedCell={selectedCell}
              onCellSelect={(row, col) => setSelectedCell({ row, col })}
              formulaValues={formulaValues}
              rawCells={rawCells}
              onAddColumn={handleAddColumn}
              onFilterSidebarOpen={handleColumnHeaderClick}
            />
          </div>

          {/* 4. Bottom Collapsible Chart Panel */}
          {chartPanelOpen && !chartFullScreen && (
            <div className="flex-shrink-0 border-t border-gray-200">
              <ChartPanel
                columns={columns}
                rows={rows}
                isFullScreen={false}
                onToggleFullScreen={() => setChartFullScreen(true)}
                onClose={() => setChartPanelOpen(false)}
              />
            </div>
          )}

          {/* 5. Fullscreen Chart Panel Overlay */}
          {chartPanelOpen && chartFullScreen && (
            <div className="fixed inset-0 z-50 bg-white">
              <ChartPanel
                columns={columns}
                rows={rows}
                isFullScreen={true}
                onToggleFullScreen={() => setChartFullScreen(false)}
                onClose={() => {
                  setChartFullScreen(false)
                  setChartPanelOpen(false)
                }}
              />
            </div>
          )}

          {/* 6. Filter Sidebar Overlay */}
          <FilterSidebar
            isOpen={filterSidebarOpen}
            activeColumn={activeSidebarFilter}
            globalFilters={globalFilters}
            onGlobalFilterChange={handleGlobalFilterChange}
            onColumnFilterChange={handleColumnFilterChange}
            onClose={() => setFilterSidebarOpen(false)}
            availableOptions={filterOptions}
          />

          {/* 7. Share Sheets Modal */}
          {shareOpen && (
            <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center animate-fade-in">
              <div className="bg-white rounded-2xl p-6 w-96 max-w-full shadow-2xl">
                <h3 className="text-sm font-bold text-gray-900">Share Worksheet</h3>
                <p className="text-xs text-gray-500 mt-1">Enter comma-separated emails to share this sheet with other users.</p>
                <input
                  type="text"
                  placeholder="user1@example.com, user2@example.com"
                  value={shareEmails}
                  onChange={(e) => setShareEmails(e.target.value)}
                  className="w-full mt-4 px-3 py-2 border border-gray-300 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-blue-500 text-gray-700"
                />
                <div className="flex gap-2 justify-end mt-6">
                  <button
                    onClick={() => setShareOpen(false)}
                    className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg text-xs font-semibold hover:bg-gray-100"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleShareSubmit}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-sm"
                  >
                    Share
                  </button>
                </div>
              </div>
            </div>
          )}

        </div>
      )}

    </div>
  )
}
