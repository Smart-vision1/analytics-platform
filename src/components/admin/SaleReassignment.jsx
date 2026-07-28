import React, { useState } from 'react'
import {
  searchSales,
  reassignSale,
  fetchCentreNames,
  fetchOnlineTeamNames,
} from '../../services/saleReassignmentService'

const MONTHS = ['Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec','Jan','Feb','Mar']

// ── Shared UI helpers (mirroring AdminPage patterns) ──────────────────────────
function Toast({ msg, type = 'success' }) {
  if (!msg) return null
  const color = type === 'error' ? 'bg-red-600' : type === 'warn' ? 'bg-amber-500' : 'bg-emerald-600'
  return (
    <div className={`fixed bottom-6 right-6 z-50 ${color} text-white text-sm font-semibold px-5 py-3 rounded-xl shadow-lg`}>
      {msg}
    </div>
  )
}

function Label({ children, required }) {
  return (
    <label className="block text-xs font-semibold text-gray-600 mb-1">
      {children}{required && <span className="text-red-500 ml-0.5">*</span>}
    </label>
  )
}

function Field({ children, className = '' }) {
  return <div className={`space-y-1 ${className}`}>{children}</div>
}

function Err({ msg }) {
  if (!msg) return null
  return <p className="text-[10px] text-red-500 mt-0.5">{msg}</p>
}

function SectionCard({ title, subtitle, children }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
      <div className="px-6 py-4 border-b border-gray-100">
        <h3 className="text-sm font-bold text-gray-800">{title}</h3>
        {subtitle && <p className="text-xs text-gray-400 mt-0.5">{subtitle}</p>}
      </div>
      <div className="p-6">{children}</div>
    </div>
  )
}

const inputCls = (err) =>
  `w-full text-xs border rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors
  ${err ? 'border-red-300 bg-red-50' : 'border-gray-200 bg-white hover:border-gray-300'}`

const selectCls = `w-full text-xs border border-gray-200 bg-white rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500`

function fmtRevenue(v) {
  if (!v && v !== 0) return '—'
  return '₹' + Number(v).toLocaleString('en-IN')
}

function PosBadge({ row }) {
  const pos = row.centre_name || row.online_team || '—'
  const isOnline = !row.centre_name && row.online_team
  return (
    <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full
      ${isOnline ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-600'}`}>
      {pos}
    </span>
  )
}

// ── Main Component ────────────────────────────────────────────────────────────
export function SaleReassignment({ fyList = [], userEmail = '' }) {
  const [searchForm,   setSearchForm]   = useState({ fy: fyList[0] || '', month: 'Apr', studentId: '' })
  const [searchErrors, setSearchErrors] = useState({})
  const [searching,    setSearching]    = useState(false)
  const [searchDone,   setSearchDone]   = useState(false)
  const [results,      setResults]      = useState([])
  const [searchError,  setSearchError]  = useState(null)

  const [reassignTarget, setReassignTarget] = useState(null)
  const [modalForm,      setModalForm]      = useState({ posType: 'offline', newPos: '', reason: '' })
  const [modalErrors,    setModalErrors]    = useState({})
  const [saving,         setSaving]         = useState(false)
  const [offlineCentres, setOfflineCentres] = useState([])
  const [onlineTeams,    setOnlineTeams]    = useState([])
  const [posListLoading, setPosListLoading] = useState(false)

  const [toast, setToast] = useState({ msg: '', type: 'success' })

  const flash = (msg, type = 'success') => {
    setToast({ msg, type })
    setTimeout(() => setToast({ msg: '', type: 'success' }), 3500)
  }

  const sf = (k, v) => setSearchForm(f => ({ ...f, [k]: v }))
  const mf = (k, v) => setModalForm(f => ({ ...f, [k]: v }))

  // ── Search ──────────────────────────────────────────────────────────────
  const validateSearch = () => {
    const e = {}
    if (!searchForm.fy)          e.fy        = 'Select a Financial Year'
    if (!searchForm.month)       e.month     = 'Select a month'
    if (!searchForm.studentId.trim()) e.studentId = 'Enter a Student ID'
    return e
  }

  const runSearch = async () => {
    const e = validateSearch()
    if (Object.keys(e).length) { setSearchErrors(e); return }
    setSearchErrors({})
    setSearching(true)
    setSearchError(null)
    setSearchDone(false)
    setResults([])
    try {
      const rows = await searchSales(searchForm.fy, searchForm.month, searchForm.studentId)
      setResults(rows)
      setSearchDone(true)
    } catch (err) {
      setSearchError(err.message)
    } finally {
      setSearching(false)
    }
  }

  // ── Modal open ──────────────────────────────────────────────────────────
  const openModal = async (row) => {
    const currentIsOnline = !row.centre_name && !!row.online_team
    setReassignTarget(row)
    setModalForm({ posType: currentIsOnline ? 'online' : 'offline', newPos: '', reason: '' })
    setModalErrors({})
    setPosListLoading(true)
    try {
      const [centres, teams] = await Promise.all([fetchCentreNames(), fetchOnlineTeamNames()])
      setOfflineCentres(centres)
      setOnlineTeams(teams)
    } catch {
      // lists may be empty — not fatal
    } finally {
      setPosListLoading(false)
    }
  }

  const closeModal = () => {
    setReassignTarget(null)
    setModalForm({ posType: 'offline', newPos: '', reason: '' })
    setModalErrors({})
  }

  // ── Confirm reassignment ────────────────────────────────────────────────
  const currentPos = reassignTarget
    ? (reassignTarget.centre_name || reassignTarget.online_team || '—')
    : ''

  const posOptions = modalForm.posType === 'offline'
    ? offlineCentres.filter(c => c !== currentPos)
    : onlineTeams.filter(t => t !== currentPos)

  const canConfirm =
    modalForm.reason.trim().length >= 10 &&
    modalForm.newPos &&
    modalForm.newPos !== currentPos

  const confirmReassign = async () => {
    const e = {}
    if (!modalForm.newPos)                  e.newPos = 'Select a new POS'
    if (modalForm.newPos === currentPos)    e.newPos = 'New POS must differ from current'
    if (modalForm.reason.trim().length < 10) e.reason = 'Reason must be at least 10 characters'
    if (Object.keys(e).length) { setModalErrors(e); return }

    setSaving(true)
    try {
      await reassignSale({
        saleId:             reassignTarget.id,
        posType:            modalForm.posType,
        newPosValue:        modalForm.newPos,
        oldPosValue:        currentPos,
        oldCentreName:      reassignTarget.centre_name      || null,
        oldOnlineTeam:      reassignTarget.online_team      || null,
        oldAttributionType: reassignTarget.attribution_type || null,
        studentUserId:      reassignTarget.student_user_id,
        reason:             modalForm.reason.trim(),
        changedBy:          userEmail,
      })
      flash(`Reassigned sale #${reassignTarget.id} to ${modalForm.newPos}`)
      closeModal()
      // Re-run search to refresh results
      const rows = await searchSales(searchForm.fy, searchForm.month, searchForm.studentId)
      setResults(rows)
    } catch (err) {
      flash(err.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  // ── Render ──────────────────────────────────────────────────────────────
  return (
    <div className="space-y-5">

      {/* Search Panel */}
      <SectionCard
        title="Find Student Sale"
        subtitle="Search by Financial Year, Month, and Student ID to locate the sale row(s) to reassign"
      >
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
          <Field>
            <Label required>Financial Year</Label>
            <select value={searchForm.fy} onChange={e => sf('fy', e.target.value)} className={selectCls}>
              <option value="">Select FY…</option>
              {fyList.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
            <Err msg={searchErrors.fy} />
          </Field>

          <Field>
            <Label required>Month</Label>
            <select value={searchForm.month} onChange={e => sf('month', e.target.value)} className={selectCls}>
              <option value="">Select month…</option>
              {MONTHS.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
            <Err msg={searchErrors.month} />
          </Field>

          <Field>
            <Label required>Student ID</Label>
            <input
              value={searchForm.studentId}
              onChange={e => sf('studentId', e.target.value)}
              onKeyDown={e => e.key === 'Enter' && runSearch()}
              placeholder="Enter Student ID"
              className={inputCls(searchErrors.studentId)}
            />
            <Err msg={searchErrors.studentId} />
          </Field>

          <button
            onClick={runSearch}
            disabled={searching}
            className="text-xs bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-5 py-2 rounded-lg font-semibold transition-colors h-[34px]">
            {searching
              ? <span className="flex items-center gap-2 justify-center"><span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin"/>Searching…</span>
              : 'Search'}
          </button>
        </div>

        {searchError && (
          <p className="mt-3 text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-2">{searchError}</p>
        )}
      </SectionCard>

      {/* Results */}
      {searchDone && (
        <SectionCard
          title="Search Results"
          subtitle={results.length === 0
            ? `No sales found for Student ID "${searchForm.studentId}" in ${searchForm.month} ${searchForm.fy}`
            : `${results.length} sale row${results.length !== 1 ? 's' : ''} found`}
        >
          {results.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-6">
              No sales found for this Student ID in {searchForm.month} {searchForm.fy}.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-gray-100">
              <table className="w-full text-xs">
                <thead className="bg-gray-50 border-b border-gray-100">
                  <tr>
                    <th className="text-left px-4 py-3 text-gray-500 font-semibold">Student ID</th>
                    <th className="text-left px-4 py-3 text-gray-500 font-semibold">Student Name</th>
                    <th className="text-left px-4 py-3 text-gray-500 font-semibold">Current POS</th>
                    <th className="text-left px-4 py-3 text-gray-500 font-semibold">Product</th>
                    <th className="text-left px-4 py-3 text-gray-500 font-semibold">Category</th>
                    <th className="text-left px-4 py-3 text-gray-500 font-semibold">Revenue</th>
                    <th className="text-left px-4 py-3 text-gray-500 font-semibold">Mode</th>
                    <th className="text-center px-4 py-3 text-gray-500 font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {results.map(row => (
                    <tr key={row.id} className="hover:bg-gray-50/50 transition-colors">
                      <td className="px-4 py-3 font-mono text-gray-600">{row.student_user_id}</td>
                      <td className="px-4 py-3 text-gray-800 font-medium">{row.student_name || '—'}</td>
                      <td className="px-4 py-3"><PosBadge row={row} /></td>
                      <td className="px-4 py-3 text-gray-600">{row.product || '—'}</td>
                      <td className="px-4 py-3 text-gray-500">{row.category || '—'}</td>
                      <td className="px-4 py-3 font-semibold text-gray-800">{fmtRevenue(row.revenue)}</td>
                      <td className="px-4 py-3 text-gray-500">{row.mode || '—'}</td>
                      <td className="px-4 py-3 text-center">
                        <button
                          onClick={() => openModal(row)}
                          className="text-[10px] font-semibold text-blue-600 hover:text-blue-800 border border-blue-200 hover:border-blue-400 px-3 py-1 rounded-lg transition-colors">
                          Reassign
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      )}

      {/* Reassign Modal */}
      {reassignTarget && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg">
            {/* Modal header */}
            <div className="px-6 py-4 border-b border-gray-100">
              <p className="text-base font-bold text-gray-900">Reassign Sale</p>
              <p className="text-xs text-gray-500 mt-0.5">
                Student: {reassignTarget.student_name || reassignTarget.student_user_id}
                {' · '}{reassignTarget.product}
                {' · '}{searchForm.month} {searchForm.fy}
              </p>
            </div>

            <div className="px-6 py-5 space-y-4">
              {/* Current POS read-only */}
              <div className="bg-gray-50 border border-gray-200 rounded-lg px-4 py-3">
                <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1">Current POS</p>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-gray-800">{currentPos}</span>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full
                    ${!reassignTarget.centre_name && reassignTarget.online_team
                      ? 'bg-blue-100 text-blue-700'
                      : 'bg-gray-100 text-gray-600'}`}>
                    {reassignTarget.attribution_type || (reassignTarget.centre_name ? 'COCO' : 'Online')}
                  </span>
                </div>
              </div>

              {/* POS type toggle */}
              <Field>
                <Label required>New POS Type</Label>
                <div className="flex gap-2">
                  {[['offline','Offline Centre'],['online','Online Team']].map(([val, lbl]) => (
                    <button
                      key={val}
                      onClick={() => { mf('posType', val); mf('newPos', '') }}
                      className={`flex-1 py-2 rounded-lg text-xs font-semibold border transition-colors
                        ${modalForm.posType === val
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300'}`}>
                      {lbl}
                    </button>
                  ))}
                </div>
              </Field>

              {/* New POS dropdown */}
              <Field>
                <Label required>New {modalForm.posType === 'offline' ? 'Centre' : 'Team'}</Label>
                {posListLoading ? (
                  <p className="text-xs text-gray-400 py-1">Loading options…</p>
                ) : (
                  <select
                    value={modalForm.newPos}
                    onChange={e => mf('newPos', e.target.value)}
                    className={selectCls}>
                    <option value="">Select {modalForm.posType === 'offline' ? 'centre' : 'team'}…</option>
                    {posOptions.map(opt => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                )}
                <Err msg={modalErrors.newPos} />
              </Field>

              {/* Reason */}
              <Field>
                <Label required>Reason for Reassignment</Label>
                <textarea
                  value={modalForm.reason}
                  onChange={e => mf('reason', e.target.value)}
                  rows={3}
                  placeholder="e.g. Centre dispute — student enrolled via CP Centre not Dwarka"
                  className={`${inputCls(modalErrors.reason)} resize-none`}
                />
                <div className="flex items-center justify-between">
                  <Err msg={modalErrors.reason} />
                  {modalForm.reason.trim().length < 10 ? (
                    <span className="text-[10px] ml-auto text-amber-500 font-medium">
                      {modalForm.reason.trim().length} / 10 characters required
                    </span>
                  ) : (
                    <span className="text-[10px] ml-auto text-emerald-600 font-medium">
                      {modalForm.reason.trim().length} characters
                    </span>
                  )}
                </div>
              </Field>
            </div>

            {/* Modal footer */}
            <div className="px-6 py-4 border-t border-gray-100 flex gap-3 justify-end">
              <button
                onClick={closeModal}
                disabled={saving}
                className="text-xs text-gray-600 hover:bg-gray-100 px-4 py-2 rounded-lg font-medium border border-gray-200 transition-colors">
                Cancel
              </button>
              <button
                onClick={confirmReassign}
                disabled={!canConfirm || saving}
                className="text-xs bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white px-5 py-2 rounded-lg font-semibold transition-colors flex items-center gap-2">
                {saving && <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin"/>}
                {saving ? 'Saving…' : 'Confirm Reassignment'}
              </button>
            </div>
          </div>
        </div>
      )}

      <Toast msg={toast.msg} type={toast.type} />
    </div>
  )
}
