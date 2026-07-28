import React, { useState, useEffect, useRef, useMemo } from 'react'
import ColumnHeader from './ColumnHeader'
import { getColLetter } from './FormulaBar'

export default function SheetGrid({
  columns,
  rows,
  onCellChange,
  onColumnHeaderChange,
  onColumnHeaderClick,
  selectedCell,
  onCellSelect,
  formulaValues = {},
  rawCells = {},
  onAddColumn,
  onFilterSidebarOpen
}) {
  const containerRef = useRef(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [containerHeight, setContainerHeight] = useState(500)
  const [columnWidths, setColumnWidths] = useState({})
  
  // Resizing state
  const resizeRef = useRef({ colId: null, startX: 0, startWidth: 0 })

  // Initialize/Update default column widths to 160px
  useEffect(() => {
    const widths = { ...columnWidths }
    let changed = false
    columns.forEach(col => {
      if (!widths[col.id]) {
        widths[col.id] = 160
        changed = true
      }
    })
    if (changed) {
      setColumnWidths(widths)
    }
  }, [columns])

  // Handle scroll for virtualization
  const handleScroll = (e) => {
    setScrollTop(e.target.scrollTop)
  }

  useEffect(() => {
    if (containerRef.current) {
      setContainerHeight(containerRef.current.clientHeight)
      const handleResize = () => {
        if (containerRef.current) {
          setContainerHeight(containerRef.current.clientHeight)
        }
      }
      window.addEventListener('resize', handleResize)
      return () => window.removeEventListener('resize', handleResize)
    }
  }, [])

  // Auto-focus and select all text in the selected cell
  useEffect(() => {
    if (selectedCell) {
      const { row, col } = selectedCell
      const colDef = columns[col]
      if (colDef) {
        const cellId = `cell-input-${row}-${colDef.id}`
        const el = document.getElementById(cellId)
        if (el && document.activeElement !== el) {
          el.focus()
          
          try {
            const range = document.createRange()
            range.selectNodeContents(el)
            const sel = window.getSelection()
            sel.removeAllRanges()
            sel.addRange(range)
          } catch (err) {}
        }
      }
    }
  }, [selectedCell, columns])

  // Column resize mouse events
  const handleResizeStart = (e, colId) => {
    e.preventDefault()
    e.stopPropagation()
    const currentWidth = columnWidths[colId] || 160
    resizeRef.current = {
      colId,
      startX: e.clientX,
      startWidth: currentWidth
    }
    document.addEventListener('mousemove', handleResizeMouseMove)
    document.addEventListener('mouseup', handleResizeMouseUp)
  }

  const handleResizeMouseMove = (e) => {
    const { colId, startX, startWidth } = resizeRef.current
    if (!colId) return
    const deltaX = e.clientX - startX
    const newWidth = Math.max(80, startWidth + deltaX)
    setColumnWidths(prev => ({
      ...prev,
      [colId]: newWidth
    }))
  }

  const handleResizeMouseUp = () => {
    document.removeEventListener('mousemove', handleResizeMouseMove)
    document.removeEventListener('mouseup', handleResizeMouseUp)
    resizeRef.current = { colId: null, startX: 0, startWidth: 0 }
  }

  // Virtualization constants
  const rowHeight = 34
  const virtualLimit = 100
  const isVirtualized = rows.length > virtualLimit

  const { startIndex, endIndex, visibleRows } = useMemo(() => {
    if (!isVirtualized) {
      return { startIndex: 0, endIndex: rows.length, visibleRows: rows }
    }
    const start = Math.max(0, Math.floor(scrollTop / rowHeight) - 20)
    const end = Math.min(rows.length, Math.floor((scrollTop + containerHeight) / rowHeight) + 20)
    return {
      startIndex: start,
      endIndex: end,
      visibleRows: rows.slice(start, end)
    }
  }, [rows, scrollTop, containerHeight, isVirtualized])

  // Cell value retrieval helpers
  const getCellRawValue = (rowIdx, colId) => {
    const cellKey = `${rowIdx}-${colId}`
    if (rawCells[cellKey] !== undefined) {
      return rawCells[cellKey]
    }
    const row = rows[rowIdx]
    if (!row) return ''
    if (row.metricValues && row.metricValues[colId] !== undefined) {
      return row.metricValues[colId]
    }
    if (row.dimensionValues && row.dimensionValues[colId] !== undefined) {
      return row.dimensionValues[colId]
    }
    return ''
  }

  const getCellDisplayValue = (rowIdx, colId, colIndex) => {
    const colDef = columns[colIndex]
    if (colDef && colDef.type === 'formula') {
      const formulaKey = `${rowIdx}-${colIndex}`
      const evalVal = formulaValues[formulaKey]
      if (evalVal !== undefined) {
        if (typeof evalVal === 'number') {
          return evalVal % 1 === 0 ? evalVal : evalVal.toFixed(2)
        }
        return String(evalVal)
      }
    }
    const raw = getCellRawValue(rowIdx, colId)
    if (colDef && colDef.type === 'metric') {
      if (raw === undefined || raw === null || raw === '') {
        return '-'
      }
      const num = Number(raw)
      if (isNaN(num)) return raw

      const headerLower = (colDef.header || '').trim().toLowerCase()
      if (headerLower.includes('revenue') || headerLower.includes('target')) {
        if (num < 10000000) {
          return `₹${(num / 100000).toFixed(2)} L`
        } else {
          return `₹${(num / 10000000).toFixed(2)} Cr`
        }
      } else if (headerLower.includes('arpu')) {
        return `₹${Math.round(num).toLocaleString('en-IN')}`
      } else if (headerLower.includes('admissions') || headerLower.includes('count')) {
        return Math.round(num).toString()
      }
    }
    if (typeof raw === 'number') {
      return raw.toLocaleString('en-IN')
    }
    return raw
  }

  const handleCellFocus = (e, rowIdx, colId) => {
    const raw = getCellRawValue(rowIdx, colId)
    e.target.textContent = raw
  }

  const handleCellBlur = (e, rowIdx, colId, colIndex) => {
    const text = e.target.textContent
    const currentRaw = getCellRawValue(rowIdx, colId)
    if (text !== String(currentRaw)) {
      onCellChange(rowIdx, colId, text)
    }
    e.target.textContent = getCellDisplayValue(rowIdx, colId, colIndex)
  }

  const handleCellKeyDown = (e, rowIdx, colIdx, colId, colIndex) => {
    const { row, col } = { row: rowIdx, col: colIdx }

    if (e.key === 'Tab') {
      e.preventDefault()
      const text = e.target.textContent
      const currentRaw = getCellRawValue(rowIdx, colId)
      if (text !== String(currentRaw)) {
        onCellChange(rowIdx, colId, text)
      }
      e.target.textContent = getCellDisplayValue(rowIdx, colId, colIndex)
      e.target.blur()

      if (e.shiftKey) {
        if (col > 0) onCellSelect(row, col - 1)
      } else {
        if (col + 1 < columns.length) onCellSelect(row, col + 1)
      }
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const text = e.target.textContent
      const currentRaw = getCellRawValue(rowIdx, colId)
      if (text !== String(currentRaw)) {
        onCellChange(rowIdx, colId, text)
      }
      e.target.textContent = getCellDisplayValue(rowIdx, colId, colIndex)
      e.target.blur()

      if (e.shiftKey) {
        if (row > 0) onCellSelect(row - 1, col)
      } else {
        if (row + 1 < rows.length) onCellSelect(row + 1, col)
      }
    } else if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        if (row > 0) onCellSelect(row - 1, col)
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        if (row + 1 < rows.length) onCellSelect(row + 1, col)
      } else if (e.key === 'ArrowLeft') {
        const selection = window.getSelection()
        if (!selection || selection.anchorOffset === 0) {
          e.preventDefault()
          if (col > 0) onCellSelect(row, col - 1)
        }
      } else if (e.key === 'ArrowRight') {
        const selection = window.getSelection()
        const textLength = e.target.textContent.length
        if (!selection || selection.anchorOffset === textLength) {
          e.preventDefault()
          if (col + 1 < columns.length) onCellSelect(row, col + 1)
        }
      }
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.target.textContent = getCellDisplayValue(rowIdx, colId, colIndex)
      e.target.blur()
    }
  }

  return (
    <div
      ref={containerRef}
      onScroll={handleScroll}
      className="flex-1 overflow-auto bg-white border border-gray-200 select-none relative"
      style={{ minHeight: '300px' }}
    >
      <table className="w-full border-collapse table-fixed text-xs text-gray-700">
        <thead className="sticky top-0 z-30 bg-gray-100 border-b border-gray-300">
          {/* Headers Row */}
          <tr className="h-20">
            {/* Row Number Column Header */}
            <th className="w-10 bg-gray-150 border-r border-b border-gray-300 text-gray-400 text-center font-mono font-medium text-[9px] select-none sticky left-0 z-40 bg-gray-100" />
            
            {columns.map((col, colIdx) => {
              const width = columnWidths[col.id] || 160
              const hasFilter = !!(col.filters && Object.values(col.filters).some(v => Array.isArray(v) ? v.length > 0 : !!v))
              return (
                <th
                  key={col.id}
                  className="border-r border-b border-gray-300 relative group bg-gray-100 p-0 text-left align-top select-none"
                  style={{ width: `${width}px` }}
                >
                  <ColumnHeader
                    colId={col.id}
                    header={col.header}
                    colIndex={colIdx}
                    type={col.type}
                    hasActiveFilter={hasFilter}
                    onHeaderChange={onColumnHeaderChange}
                    onFilterClick={onColumnHeaderClick}
                    onAddColumn={null}
                    isLast={false}
                    filters={col.filters}
                    onFilterSidebarOpen={onFilterSidebarOpen}
                  />
                  {/* Resize handle */}
                  <div
                    onMouseDown={(e) => handleResizeStart(e, col.id)}
                    className="absolute right-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-blue-500 active:bg-blue-600 z-20"
                  />
                </th>
              )
            })}
            
            {/* Dedicated "+" Add Column header cell */}
            <th className="w-12 bg-gray-100 border-b border-gray-300 p-0 text-center align-middle relative select-none">
              <button
                onClick={onAddColumn}
                className="w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-sm shadow-md hover:bg-blue-700 active:scale-95 transition-all cursor-pointer mx-auto"
                title="Add Column"
              >
                +
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          {/* Virtualized Top Spacer */}
          {isVirtualized && startIndex > 0 && (
            <tr style={{ height: `${startIndex * rowHeight}px` }}>
              <td colSpan={columns.length + 2} className="p-0 border-0" />
            </tr>
          )}

          {/* Visible Rows */}
          {visibleRows.map((row, relativeIdx) => {
            const actualRowIdx = startIndex + relativeIdx
            const isEven = actualRowIdx % 2 === 0
            return (
              <tr
                key={row.id || actualRowIdx}
                className={`h-8 border-b border-gray-200 select-none ${
                  isEven ? 'bg-white' : 'bg-gray-50/40'
                }`}
                style={{ height: `${rowHeight}px` }}
              >
                {/* Frozen Row Number */}
                <td className="bg-gray-100 border-r border-gray-300 text-gray-400 text-center font-mono font-medium select-none sticky left-0 z-20 w-10">
                  {actualRowIdx + 1}
                </td>

                {/* Data Cells */}
                {columns.map((col, colIdx) => {
                  const isSelected = selectedCell && selectedCell.row === actualRowIdx && selectedCell.col === colIdx
                  const value = getCellDisplayValue(actualRowIdx, col.id, colIdx)
                  const isDash = value === '-'
                  
                  return (
                    <td
                      key={col.id}
                      onClick={() => onCellSelect(actualRowIdx, colIdx)}
                      className={`border-r border-gray-200 px-2 select-text relative font-sans ${
                        col.type === 'metric' || col.type === 'formula' ? 'text-right font-mono' : 'text-left'
                      } ${isSelected ? 'ring-2 ring-blue-500 ring-inset z-10' : ''} ${isDash ? 'text-gray-400' : ''}`}
                    >
                      <div
                        id={`cell-input-${actualRowIdx}-${col.id}`}
                        contentEditable={true}
                        suppressContentEditableWarning={true}
                        onFocus={(e) => handleCellFocus(e, actualRowIdx, col.id)}
                        onBlur={(e) => handleCellBlur(e, actualRowIdx, col.id, colIdx)}
                        onKeyDown={(e) => handleCellKeyDown(e, actualRowIdx, colIdx, col.id, colIdx)}
                        className="w-full h-full min-h-[20px] focus:outline-none overflow-hidden select-text"
                      >
                        {value}
                      </div>
                    </td>
                  )
                })}
                
                {/* Empty cell to align with "+" Column Header */}
                <td className="bg-gray-50/20 border-b border-gray-200" />
              </tr>
            )
          })}

          {/* Virtualized Bottom Spacer */}
          {isVirtualized && endIndex < rows.length && (
            <tr style={{ height: `${(rows.length - endIndex) * rowHeight}px` }}>
              <td colSpan={columns.length + 2} className="p-0 border-0" />
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}
