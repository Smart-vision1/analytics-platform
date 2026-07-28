import React, { useState, useRef } from 'react'
import { processEmiCsv } from '../../services/emiSyncService'

// idle → processing → done | error
export default function EmiSyncTab({ supabase }) {
  const [phase,        setPhase]        = useState('idle')   // 'idle'|'processing'|'done'|'error'
  const [file,         setFile]         = useState(null)
  const [rowEstimate,  setRowEstimate]  = useState(null)
  const [progressMsg,  setProgressMsg]  = useState('')
  const [result,       setResult]       = useState(null)
  const [errorMsg,     setErrorMsg]     = useState('')
  const fileInputRef = useRef(null)

  // ── File selection ────────────────────────────────────────────────────────
  const handleFileChange = async (e) => {
    const f = e.target.files?.[0] ?? null
    setFile(f)
    setRowEstimate(null)
    if (!f) return
    // Estimate row count by counting newlines
    try {
      const text = await f.text()
      const lines = text.split('\n').filter(l => l.trim()).length
      setRowEstimate(Math.max(0, lines - 1)) // subtract header
    } catch {
      setRowEstimate(null)
    }
  }

  // ── Start processing ──────────────────────────────────────────────────────
  const handleRun = async () => {
    if (!file) return
    setPhase('processing')
    setProgressMsg('Processing rows… (parsing CSV)')
    setResult(null)
    setErrorMsg('')

    try {
      const res = await processEmiCsv(file, supabase, ({ stage, batch, totalBatches }) => {
        if (stage === 'parsing') {
          setProgressMsg('Processing rows… (parsing CSV)')
        } else if (stage === 'uploading') {
          setProgressMsg(`Updating DB… batch ${batch} of ${totalBatches}`)
        }
      })
      setResult(res)
      setPhase('done')
    } catch (err) {
      setErrorMsg(err.message)
      setPhase('error')
    }
  }

  // ── Reset to idle ─────────────────────────────────────────────────────────
  const reset = () => {
    setPhase('idle')
    setFile(null)
    setRowEstimate(null)
    setProgressMsg('')
    setResult(null)
    setErrorMsg('')
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-5 max-w-2xl">

      {/* Header card — always visible */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100">
          <h3 className="text-sm font-bold text-gray-800">EMI Data Sync</h3>
          <p className="text-xs text-gray-400 mt-0.5">
            Upload the sales report CSV to update EMI payment fields for existing sales rows.
            No new rows will be created.
          </p>
        </div>

        <div className="p-6 space-y-4">

          {/* ── IDLE ────────────────────────────────────────────────────── */}
          {(phase === 'idle') && (
            <>
              {/* Warning */}
              <div className="flex gap-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
                <span className="text-amber-500 text-base mt-0.5">⚠️</span>
                <p className="text-xs text-amber-800">
                  This will overwrite EMI fields for all matched rows. Only upload the
                  latest sales report CSV.
                </p>
              </div>

              {/* File input */}
              <div className="border-2 border-dashed border-gray-200 rounded-xl p-6 text-center">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv"
                  onChange={handleFileChange}
                  className="block w-full text-xs text-gray-500
                    file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0
                    file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700
                    hover:file:bg-blue-100 cursor-pointer"
                />
                <p className="text-xs text-gray-400 mt-2">Select the sales report .csv file</p>
              </div>

              {/* File info */}
              {file && (
                <div className="bg-gray-50 border border-gray-200 rounded-lg px-4 py-3">
                  <p className="text-xs font-semibold text-gray-700 truncate">{file.name}</p>
                  <p className="text-[10px] text-gray-400 mt-0.5">
                    {(file.size / 1024).toFixed(1)} KB
                    {rowEstimate !== null && (
                      <span className="ml-2">· ~{rowEstimate.toLocaleString()} data rows</span>
                    )}
                  </p>
                </div>
              )}

              <button
                onClick={handleRun}
                disabled={!file}
                className="w-full py-2.5 rounded-xl text-sm font-semibold text-white
                  bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed
                  transition-colors">
                Update EMI Data
              </button>
            </>
          )}

          {/* ── PROCESSING ──────────────────────────────────────────────── */}
          {phase === 'processing' && (
            <div className="flex flex-col items-center py-8 gap-4">
              <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
              <p className="text-sm font-semibold text-gray-700">{progressMsg}</p>
              {file && (
                <p className="text-xs text-gray-400">{file.name}</p>
              )}
            </div>
          )}

          {/* ── DONE ────────────────────────────────────────────────────── */}
          {phase === 'done' && result && (
            <div className="space-y-4">
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-5 py-4">
                <p className="text-sm font-bold text-emerald-800 mb-3">✅ Update complete</p>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-gray-600">Updated</span>
                    <span className="text-xs font-bold text-emerald-700">
                      {result.updated.toLocaleString()} rows
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-gray-500">Not found in DB</span>
                    <span className="text-xs font-semibold text-gray-400">
                      {result.notFound.toLocaleString()} rows
                    </span>
                  </div>
                  <div className="border-t border-emerald-100 my-1" />
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-gray-500">Total processed</span>
                    <span className="text-xs font-semibold text-gray-600">
                      {result.totalProcessed.toLocaleString()} rows
                    </span>
                  </div>
                </div>
              </div>

              {result.errors?.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
                  <p className="text-[10px] font-semibold text-amber-700 mb-1">
                    {result.errors.length} row{result.errors.length !== 1 ? 's' : ''} skipped during parsing:
                  </p>
                  <div className="max-h-28 overflow-y-auto space-y-0.5">
                    {result.errors.slice(0, 20).map((e, i) => (
                      <p key={i} className="text-[10px] text-amber-700">{e}</p>
                    ))}
                    {result.errors.length > 20 && (
                      <p className="text-[10px] text-amber-500">…and {result.errors.length - 20} more</p>
                    )}
                  </div>
                </div>
              )}

              <button
                onClick={reset}
                className="w-full py-2.5 rounded-xl text-sm font-semibold
                  border border-gray-200 text-gray-600 hover:bg-gray-50 transition-colors">
                Upload Another File
              </button>
            </div>
          )}

          {/* ── ERROR ───────────────────────────────────────────────────── */}
          {phase === 'error' && (
            <div className="space-y-4">
              <div className="bg-red-50 border border-red-200 rounded-xl px-5 py-4">
                <p className="text-sm font-bold text-red-800 mb-1">Upload failed</p>
                <p className="text-xs text-red-700">{errorMsg}</p>
              </div>
              <button
                onClick={reset}
                className="w-full py-2.5 rounded-xl text-sm font-semibold
                  bg-red-600 hover:bg-red-700 text-white transition-colors">
                Try Again
              </button>
            </div>
          )}

        </div>
      </div>
    </div>
  )
}
