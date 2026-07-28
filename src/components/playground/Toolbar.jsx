import React, { useState, useEffect, useRef } from 'react'
import { ArrowLeft, Save, Share2, BarChart2, Download, Check, AlertCircle } from 'lucide-react'

export default function Toolbar({
  sheetName = 'Untitled Sheet',
  onSheetNameChange,
  onSave,
  onAddChart,
  onExportCSV,
  onExportExcel,
  onShare,
  onBackToList,
  isSaving,
  lastSaved,
  isDirty
}) {
  const [isEditing, setIsEditing] = useState(false)
  const [nameVal, setNameVal] = useState(sheetName)
  const [exportOpen, setExportOpen] = useState(false)
  const [savedText, setSavedText] = useState('')
  const exportRef = useRef(null)

  useEffect(() => {
    setNameVal(sheetName)
  }, [sheetName])

  // Click outside listener for Export dropdown
  useEffect(() => {
    function handleClickOutside(e) {
      if (exportRef.current && !exportRef.current.contains(e.target)) {
        setExportOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Auto-updating saved timestamp
  useEffect(() => {
    if (isDirty) {
      setSavedText('Unsaved changes')
      return
    }

    if (!lastSaved) {
      setSavedText('Not saved yet')
      return
    }

    const updateText = () => {
      const diff = Math.floor((new Date() - lastSaved) / 1000)
      if (diff < 10) {
        setSavedText('Saved just now')
      } else if (diff < 60) {
        setSavedText(`Saved ${diff}s ago`)
      } else {
        setSavedText(`Saved ${Math.floor(diff / 60)}m ago`)
      }
    }

    updateText()
    const interval = setInterval(updateText, 10000)
    return () => clearInterval(interval)
  }, [lastSaved, isDirty])

  const handleNameSave = () => {
    setIsEditing(false)
    if (nameVal.trim() && nameVal.trim() !== sheetName) {
      onSheetNameChange(nameVal.trim())
    }
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      handleNameSave()
    } else if (e.key === 'Escape') {
      setNameVal(sheetName)
      setIsEditing(false)
    }
  }

  return (
    <div className="h-14 bg-slate-900 text-white border-b border-slate-800 px-4 flex items-center justify-between select-none">
      {/* Left: Back & Breadcrumb */}
      <div className="flex items-center gap-3">
        <button
          onClick={onBackToList}
          className="p-1.5 hover:bg-slate-800 rounded-lg text-slate-400 hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div className="flex flex-col">
          <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-500 uppercase tracking-widest">
            <span>Worksheets</span>
            <span>/</span>
            <span>Playground</span>
          </div>

          {/* Editable sheet name */}
          {isEditing ? (
            <input
              type="text"
              value={nameVal}
              onChange={(e) => setNameVal(e.target.value)}
              onBlur={handleNameSave}
              onKeyDown={handleKeyDown}
              className="bg-slate-800 text-white font-bold text-sm border-0 border-b border-blue-500 rounded px-1.5 py-0.5 focus:outline-none w-48 mt-0.5"
              autoFocus
            />
          ) : (
            <div className="flex items-center gap-2 mt-0.5">
              <h1
                onClick={() => setIsEditing(true)}
                className="font-bold text-sm text-slate-200 hover:text-white hover:bg-slate-800/50 cursor-pointer rounded px-1 py-0.5 max-w-[200px] truncate"
              >
                {sheetName}
              </h1>
              <span className="text-[10px] text-slate-500 font-mono font-medium flex items-center gap-1">
                {isDirty ? (
                  <AlertCircle className="w-2.5 h-2.5 text-amber-500" />
                ) : (
                  <Check className="w-2.5 h-2.5 text-emerald-500" />
                )}
                {savedText}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Right: Actions */}
      <div className="flex items-center gap-3">
        {/* Add Chart Button */}
        <button
          onClick={onAddChart}
          className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm active:scale-95 cursor-pointer"
        >
          <BarChart2 className="w-3.5 h-3.5" />
          <span>Add Chart</span>
        </button>

        {/* Export Dropdown */}
        <div ref={exportRef} className="relative">
          <button
            onClick={() => setExportOpen(!exportOpen)}
            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm active:scale-95 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export</span>
          </button>
          
          {exportOpen && (
            <div className="absolute right-0 mt-1 z-50 bg-slate-800 border border-slate-700 rounded-lg shadow-xl py-1 w-36 text-xs">
              <button
                onClick={() => {
                  onExportCSV()
                  setExportOpen(false)
                }}
                className="w-full text-left px-3 py-2 text-slate-200 hover:bg-slate-700 hover:text-white transition-colors"
              >
                Export as CSV
              </button>
              <button
                onClick={() => {
                  onExportExcel()
                  setExportOpen(false)
                }}
                className="w-full text-left px-3 py-2 text-slate-200 hover:bg-slate-700 hover:text-white transition-colors"
              >
                Export as Excel
              </button>
            </div>
          )}
        </div>

        {/* Share Button */}
        <button
          onClick={onShare}
          className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm active:scale-95 cursor-pointer"
        >
          <Share2 className="w-3.5 h-3.5" />
          <span>Share</span>
        </button>

        {/* Save Button */}
        <button
          onClick={onSave}
          disabled={isSaving}
          className={`px-4 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm active:scale-95 transition-all cursor-pointer ${
            isDirty
              ? 'bg-blue-600 hover:bg-blue-700 text-white animate-pulse'
              : 'bg-slate-800 text-slate-400 hover:text-slate-200'
          }`}
        >
          <Save className="w-3.5 h-3.5" />
          <span>{isSaving ? 'Saving...' : 'Save'}</span>
        </button>
      </div>
    </div>
  )
}
