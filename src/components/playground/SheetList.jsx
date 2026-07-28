import React, { useState } from 'react'

function formatRelativeTime(dateStr) {
  if (!dateStr) return 'unknown'
  const date = new Date(dateStr)
  const seconds = Math.floor((new Date() - date) / 1000)
  if (seconds < 60) return 'Just now'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  return `${days}d ago`
}

export default function SheetList({
  mySheets = [],
  sharedSheets = [],
  onOpenSheet,
  onDeleteSheet,
  onRenameSheet,
  isLoading
}) {
  const [deletingId, setDeletingId] = useState(null)
  const [renamingId, setRenamingId] = useState(null)
  const [renameVal, setRenameVal] = useState('')

  const handleStartRename = (e, id, name) => {
    e.stopPropagation()
    setRenamingId(id)
    setRenameVal(name)
    setDeletingId(null)
  }

  const handleSaveRename = (e, id) => {
    e.stopPropagation()
    if (renameVal.trim()) {
      onRenameSheet(id, renameVal.trim())
    }
    setRenamingId(null)
  }

  const handleCancelRename = (e) => {
    e.stopPropagation()
    setRenamingId(null)
  }

  const handleStartDelete = (e, id) => {
    e.stopPropagation()
    setDeletingId(id)
    setRenamingId(null)
  }

  const handleConfirmDelete = (e, id) => {
    e.stopPropagation()
    onDeleteSheet(id)
    setDeletingId(null)
  }

  const handleCancelDelete = (e) => {
    e.stopPropagation()
    setDeletingId(null)
  }

  const renderSheetCard = (sheet, isOwn) => {
    const isDeleting = deletingId === sheet.id
    const isRenaming = renamingId === sheet.id

    return (
      <div
        key={sheet.id}
        onClick={() => !isDeleting && !isRenaming && onOpenSheet(sheet.id)}
        className="group bg-white rounded-xl border border-gray-200 hover:border-blue-400 p-4 relative overflow-hidden transition-all duration-200 select-none shadow-sm hover:shadow-md cursor-pointer flex flex-col justify-between h-32"
      >
        <div>
          {/* Sheet Title */}
          {isRenaming ? (
            <div className="flex items-center gap-1.5" onClick={e => e.stopPropagation()}>
              <input
                type="text"
                value={renameVal}
                onChange={(e) => setRenameVal(e.target.value)}
                className="w-full text-xs font-semibold text-gray-800 bg-white border border-blue-500 rounded px-1.5 py-0.5 focus:outline-none"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveRename(e, sheet.id)
                  else if (e.key === 'Escape') handleCancelRename(e)
                }}
              />
              <button
                onClick={(e) => handleSaveRename(e, sheet.id)}
                className="text-[10px] bg-blue-600 text-white px-1.5 py-0.5 rounded font-bold hover:bg-blue-700"
              >
                Save
              </button>
              <button
                onClick={handleCancelRename}
                className="text-[10px] bg-gray-200 text-gray-600 px-1.5 py-0.5 rounded font-bold hover:bg-gray-300"
              >
                ×
              </button>
            </div>
          ) : (
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-xs font-bold text-gray-800 truncate flex-1 leading-snug">
                {sheet.sheet_name}
              </h3>
              {sheet.is_shared && (
                <span className="bg-indigo-50 text-indigo-600 border border-indigo-100 rounded-full px-2 py-0.5 text-[9px] font-bold select-none flex-shrink-0">
                  Shared
                </span>
              )}
            </div>
          )}

          {/* Sheet Metadata */}
          <p className="text-[10px] text-gray-400 mt-1">
            Updated {formatRelativeTime(sheet.updated_at)}
          </p>
        </div>

        {/* Action Controls / Confirmation */}
        <div className="flex items-center justify-between mt-4">
          <span className="text-[9px] font-mono text-gray-300 font-semibold select-none">
            ID: {sheet.id.slice(0, 6)}...
          </span>

          {isDeleting ? (
            <div className="flex items-center gap-1.5" onClick={e => e.stopPropagation()}>
              <span className="text-[9px] font-bold text-red-500">Delete?</span>
              <button
                onClick={(e) => handleConfirmDelete(e, sheet.id)}
                className="text-[9px] bg-red-600 text-white px-2 py-0.5 rounded font-bold hover:bg-red-700"
              >
                Yes
              </button>
              <button
                onClick={handleCancelDelete}
                className="text-[9px] bg-gray-200 text-gray-600 px-2 py-0.5 rounded font-bold hover:bg-gray-300"
              >
                No
              </button>
            </div>
          ) : (
            !isRenaming && (
              <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                <button
                  onClick={() => onOpenSheet(sheet.id)}
                  className="text-[10px] font-bold text-blue-600 hover:text-blue-800"
                >
                  Open
                </button>
                {isOwn && (
                  <>
                    <button
                      onClick={(e) => handleStartRename(e, sheet.id, sheet.sheet_name)}
                      className="text-[10px] font-bold text-gray-500 hover:text-gray-700"
                    >
                      Rename
                    </button>
                    <button
                      onClick={(e) => handleStartDelete(e, sheet.id)}
                      className="text-[10px] font-bold text-red-500 hover:text-red-700"
                    >
                      Delete
                    </button>
                  </>
                )}
              </div>
            )
          )}
        </div>
      </div>
    )
  }

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mb-3" />
        <p className="text-xs text-gray-500 font-medium">Loading worksheets...</p>
      </div>
    )
  }

  return (
    <div className="space-y-8 select-none">
      {/* 1. My Sheets */}
      <div>
        <h2 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3 select-none">
          My Sheets ({mySheets.length})
        </h2>
        {mySheets.length === 0 ? (
          <div className="border border-dashed border-gray-300 rounded-xl py-8 text-center bg-gray-50/50">
            <p className="text-xs text-gray-400 font-medium italic">You haven't created any sheets yet.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {mySheets.map(s => renderSheetCard(s, true))}
          </div>
        )}
      </div>

      {/* 2. Shared with Me */}
      <div>
        <h2 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3 select-none">
          Shared with Me ({sharedSheets.length})
        </h2>
        {sharedSheets.length === 0 ? (
          <div className="border border-dashed border-gray-300 rounded-xl py-8 text-center bg-gray-50/50">
            <p className="text-xs text-gray-400 font-medium italic">No sheets have been shared with you.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {sharedSheets.map(s => renderSheetCard(s, false))}
          </div>
        )}
      </div>
    </div>
  )
}
