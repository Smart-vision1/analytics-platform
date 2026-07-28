import React, { useState, useEffect, useCallback, useRef } from 'react'
import { useAuth } from '../hooks/useAuth'
import { useConfig } from '../context/ConfigContext'
import { supabase, invokeEdgeFunction } from '../services/supabaseClient'
import { fetchChangeLog } from '../services/supabaseTargetService'
import { MONTHS as FY_MONTHS, TABLES } from '../constants/dbConstants'
import { logAction, ACTION_TYPES, LOG_CATEGORIES } from '../utils/logger'
import { SaleReassignment } from '../components/admin/SaleReassignment'
import AdmissionDetailsTab from './admin/AdmissionDetailsTab'
import EmiSyncTab from '../components/admin/EmiSyncTab'
import ExceptionResolverTab from '../components/admin/ExceptionResolverTab'
import { upsertCategoryRule, extractKeywordSuggestions } from '../services/categoryRulesService'
import { useMsal } from '@azure/msal-react'
import AccessEmailModal from '../components/admin/AccessEmailModal'
import ReferenceDataSection from '../components/admin/ReferenceDataSection'
import { invalidateSalesData } from '../hooks/useSalesData'
import { ALL_PAGES } from '../constants/pages'
import {
  Toast,
  Label,
  Field,
  Err,
  SectionCard,
  inputCls,
  selectCls,
  MultiCheckList
} from '../components/admin/AdminFormUI'

// ── Constants ─────────────────────────────────────────────────────────────
const ROLES       = ['admin', 'manager', 'centre_head', 'executive']

// FY display → stored format ("FY 26 - 27" → "26-27", matches targets table)
const fyToStored = fy => fy.replace('FY ', '').replace(/ - /g, '-').replace(/ /g, '')

// ════════════════════════════════════════════════════════════════
// SECTION A — USER MANAGEMENT
// ════════════════════════════════════════════════════════════════
function UserManagement({ allOfflineCentres, allOnlineChannels }) {
  const { user: adminUser } = useAuth()
  const { instance, accounts } = useMsal()
  const [users, setUsers]         = useState([])
  const [emailModalUser, setEmailModalUser] = useState(null)
  const [loading, setLoading]     = useState(true)
  const [editId, setEditId]       = useState(null)   // original email, or 'new'
  const [form, setForm]           = useState({})
  const [errors, setErrors]       = useState({})
  const [saving, setSaving]       = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState(null)  // email to confirm-delete
  const [toast, setToast]         = useState({ msg: '', type: 'success' })
  const [availableTeams, setAvailableTeams] = useState([])
  const editFormRef = useRef(null)

  const flash = (msg, type = 'success') => {
    setToast({ msg, type })
    setTimeout(() => setToast({ msg: '', type: 'success' }), 3500)
  }



  const loadUsers = useCallback(async () => {
    setLoading(true)
    const [usersRes, centreRes, teamRes] = await Promise.all([
      supabase.from('app_users').select('*').order('full_name'),
      supabase.from('user_centre_access').select('user_email, centre_name'),
      supabase.from('user_team_access').select('user_email, team_name'),
    ])
    const centreMap = {}
    ;(centreRes.data || []).forEach(r => {
      if (!centreMap[r.user_email]) centreMap[r.user_email] = []
      centreMap[r.user_email].push(r.centre_name)
    })
    const teamMap = {}
    ;(teamRes.data || []).forEach(r => {
      if (!teamMap[r.user_email]) teamMap[r.user_email] = []
      teamMap[r.user_email].push(r.team_name)
    })
    const merged = (usersRes.data || []).map(u => ({
      ...u,
      assigned_centres: centreMap[u.email] || [],
      assigned_teams:   teamMap[u.email]   || [],
    }))
    setUsers(merged)
    setLoading(false)
  }, [])

  const loadTeams = useCallback(async () => {
    const { data } = await supabase
      .from('online_teams')
      .select('name')
      .eq('is_active', true)
      .order('name')
    setAvailableTeams((data || []).map(r => r.name))
  }, [])

  useEffect(() => {
    loadUsers()
    loadTeams()
  }, [loadUsers, loadTeams])

  const blankForm = () => ({
    email: '', full_name: '', role: 'executive',
    assigned_centres: [],
    assigned_teams: [],
    assigned_pages: [],
    is_active: true,
    centresUnrestricted: true,
    teamsUnrestricted: true,
  })

  const openNew = () => { setForm(blankForm()); setErrors({}); setEditId('new') }
  const openEdit = async (u) => {
    const base = {
      email:            u.email,
      full_name:        u.full_name || '',
      role:             u.role,
      assigned_centres: [],
      assigned_teams:   [],
      assigned_pages:   u.assigned_pages || [],
      is_active:        u.is_active,
    }
    const [centreRes, teamRes] = await Promise.all([
      supabase.from('user_centre_access').select('centre_name').eq('user_email', u.email),
      supabase.from('user_team_access').select('team_name').eq('user_email', u.email),
    ])
    base.assigned_centres = (centreRes.data || []).map(r => r.centre_name)
    base.assigned_teams   = (teamRes.data   || []).map(r => r.team_name)
    base.centresUnrestricted = u.centres_unrestricted !== false
    base.teamsUnrestricted   = u.teams_unrestricted   !== false
    setForm(base)
    setErrors({})
    setEditId(u.email)
    setTimeout(() => editFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }
  const cancel = () => { setEditId(null); setErrors({}) }

  const sf = (key, val) => setForm(f => ({ ...f, [key]: val }))

  const validate = () => {
    const e = {}
    if (!form.email.trim().includes('@')) e.email = 'Valid email required'
    if (!form.full_name.trim()) e.full_name = 'Full name required'
    if (!form.role) e.role = 'Role required'
    // No minimum/maximum POS constraint for centre_head — some CHs oversee multiple territories
    return e
  }

  const save = async () => {
    const e = validate()
    if (Object.keys(e).length) { setErrors(e); return }
    setSaving(true)

    const newEmail = form.email.toLowerCase().trim()
    const payload = {
      email:                newEmail,
      full_name:            form.full_name.trim(),
      role:                 form.role,
      is_active:            form.is_active,
      centres_unrestricted: form.centresUnrestricted,
      teams_unrestricted:   form.teamsUnrestricted,
      assigned_centres:     form.assigned_centres,
      assigned_teams:       form.assigned_teams,
      assigned_pages:       form.role === 'admin' ? [] : form.assigned_pages,
    }

    try {
      if (editId === 'new') {
        await invokeEdgeFunction('admin-users', {
          method: 'POST',
          body: payload
        })
      } else {
        await invokeEdgeFunction('admin-users', {
          method: 'PUT',
          body: {
            editId,
            ...payload
          }
        })
      }

      flash(editId === 'new' ? `Added ${newEmail}` : `Updated ${newEmail}`)
      if (editId === 'new') {
        setEmailModalUser({
          email: newEmail,
          full_name: form.full_name,
          role: form.role,
          centresUnrestricted: form.centresUnrestricted,
          assignedCentres: form.assigned_centres,
          teamsUnrestricted: form.teamsUnrestricted,
          assignedTeams: form.assigned_teams,
          assignedPages: form.assigned_pages
        })
      }
      cancel()
      loadUsers()
    } catch (err) {
      flash(err.message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const deleteUser = async (email) => {
    try {
      await invokeEdgeFunction('admin-users', {
        method: 'DELETE',
        body: { email }
      })
      flash(`Deleted ${email}`)
      setDeleteConfirm(null)
      loadUsers()
    } catch (err) {
      flash(err.message, 'error')
    }
  }

  const toggleActive = async (email, current) => {
    try {
      await invokeEdgeFunction('admin-users', {
        method: 'PATCH',
        body: { email, is_active: !current }
      })
      loadUsers()
    } catch (err) {
      flash(err.message, 'error')
    }
  }


  const ROLE_BADGE = {
    admin:       'bg-purple-100 text-purple-700',
    manager:     'bg-blue-100 text-blue-700',
    centre_head: 'bg-indigo-100 text-indigo-700',
    executive:   'bg-gray-100 text-gray-600',
  }

  return (
    <SectionCard
      title="User Management"
      subtitle="Control who can access the app, their role, and what data they can see"
      action={
        <button onClick={openNew}
          className="text-xs bg-blue-600 hover:bg-blue-700 text-white px-4 py-1.5 rounded-lg font-semibold transition-colors">
          + Add User
        </button>
      }
    >
      {/* Delete confirmation modal */}
      {deleteConfirm && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-sm w-full">
            <p className="text-base font-bold text-gray-900 mb-2">Delete user?</p>
            <p className="text-sm text-gray-500 mb-1">
              This will permanently remove <strong className="text-gray-800">{deleteConfirm}</strong> from the system.
            </p>
            <p className="text-xs text-amber-600 mb-5">This action is logged but cannot be undone.</p>
            <div className="flex gap-3">
              <button onClick={() => deleteUser(deleteConfirm)}
                className="flex-1 text-sm bg-red-600 hover:bg-red-700 text-white py-2 rounded-lg font-semibold transition-colors">
                Yes, Delete
              </button>
              <button onClick={() => setDeleteConfirm(null)}
                className="flex-1 text-sm border border-gray-200 text-gray-600 hover:bg-gray-50 py-2 rounded-lg font-medium transition-colors">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Access email sending modal */}
      {emailModalUser && (
        <AccessEmailModal
          user={emailModalUser}
          onClose={() => setEmailModalUser(null)}
          onSent={(result) => {
            flash(result.success ? 'Access email sent' : result.error, result.success ? 'success' : 'error')
          }}
          msalInstance={instance}
          account={accounts[0]}
        />
      )}

      {/* Add / Edit form */}
      {editId && (
        <div ref={editFormRef} className="mb-5 bg-blue-50 border border-blue-200 rounded-xl p-5">
          <p className="text-sm font-bold text-blue-800 mb-4">
            {editId === 'new' ? 'New User' : `Edit User`}
          </p>

          {/* Basic info */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
            <Field>
              <Label required>Email</Label>
              <input value={form.email} onChange={e => sf('email', e.target.value)}
                placeholder="user@example.com"
                className={inputCls(errors.email)} />
              {editId !== 'new' && form.email !== editId && (
                <p className="text-[10px] text-amber-600 mt-0.5">Email will be changed from {editId}</p>
              )}
              <Err msg={errors.email} />
            </Field>

            <Field>
              <Label required>Full Name</Label>
              <input value={form.full_name} onChange={e => sf('full_name', e.target.value)}
                placeholder="Full name" className={inputCls(errors.full_name)} />
              <Err msg={errors.full_name} />
            </Field>

            <Field>
              <Label required>Role</Label>
              <select value={form.role} onChange={e => sf('role', e.target.value)} className={selectCls}>
                {ROLES.map(r => <option key={r} value={r}>{r.replace('_', ' ')}</option>)}
              </select>
              <Err msg={errors.role} />
            </Field>

            <Field>
              <Label>Status</Label>
              <div className="flex items-center gap-3 mt-1">
                <button type="button"
                  onClick={() => sf('is_active', !form.is_active)}
                  className={`relative w-10 h-5 rounded-full transition-colors ${form.is_active ? 'bg-emerald-500' : 'bg-gray-300'}`}>
                  <span className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${form.is_active ? 'translate-x-5' : ''}`} />
                </button>
                <span className="text-xs text-gray-600">{form.is_active ? 'Active' : 'Inactive'}</span>
              </div>
            </Field>
          </div>

          {/* Access assignments — hidden for admin */}
          {form.role !== 'admin' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
              <Field>
                <Label>Assigned POS</Label>
                <p className="text-[10px] text-gray-400 mb-1">
                  Leave empty = access to all POS. Select to restrict.
                </p>
                {allOfflineCentres.length === 0 && allOnlineChannels.length === 0 ? (
                  <p className="text-xs text-amber-600 py-2">Loading lists…</p>
                ) : (
                  <div className="space-y-2">
                    <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-wide">Offline Centres</p>
                    {allOfflineCentres.length === 0
                      ? <p className="text-xs text-gray-400 px-3 py-2">No centres found</p>
                      : (
                        <div className="border border-gray-200 rounded-lg max-h-36 overflow-y-auto divide-y divide-gray-50">
                          <div className="flex items-center gap-2.5 px-3 py-2">
                            <input
                              type="checkbox"
                              checked={form.centresUnrestricted}
                              onChange={(e) => {
                                e.stopPropagation()
                                setForm(f => ({
                                  ...f,
                                  centresUnrestricted: !f.centresUnrestricted,
                                  assigned_centres: [],
                                }))
                              }}
                              className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                            />
                            <span className="text-xs font-semibold text-blue-600">
                              All Centres (unrestricted)
                            </span>
                          </div>
                          {allOfflineCentres.map(c => (
                            <label key={c} className="flex items-center gap-2.5 px-3 py-1.5 cursor-pointer hover:bg-gray-50">
                              <input type="checkbox"
                                checked={form.assigned_centres.includes(c)}
                                disabled={form.centresUnrestricted}
                                onChange={() => {
                                  const updated = form.assigned_centres.includes(c)
                                    ? form.assigned_centres.filter(x => x !== c)
                                    : [...form.assigned_centres, c]
                                  setForm(f => ({ ...f, assigned_centres: updated, centresUnrestricted: false }))
                                }}
                                className={`rounded border-gray-300 text-blue-600 ${form.centresUnrestricted ? 'opacity-40 cursor-not-allowed' : ''}`} />
                              <span className="text-xs text-gray-700">{c}</span>
                            </label>
                          ))}
                        </div>
                      )
                    }
                    <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1 mt-3">
                      Online Teams
                    </p>
                    {availableTeams.length === 0 ? (
                      <p className="text-xs text-gray-400 italic">Loading teams…</p>
                    ) : (
                      <div className="max-h-40 overflow-y-auto border border-gray-200 rounded-lg p-2 space-y-1">
                        <div className="flex items-center gap-2.5 px-3 py-2">
                          <input
                            type="checkbox"
                            checked={form.teamsUnrestricted}
                            onChange={(e) => {
                              e.stopPropagation()
                              setForm(f => ({
                                ...f,
                                teamsUnrestricted: !f.teamsUnrestricted,
                                assigned_teams: [],
                              }))
                            }}
                            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                          />
                          <span className="text-xs font-semibold text-blue-600">
                            All Online Teams (unrestricted)
                          </span>
                        </div>
                        {availableTeams.map(team => (
                          <label key={team}
                            className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer hover:bg-gray-50 rounded px-1 py-0.5">
                            <input
                              type="checkbox"
                              checked={form.assigned_teams?.includes(team) || false}
                              disabled={form.teamsUnrestricted}
                              onChange={() => {
                                const updated = form.assigned_teams.includes(team)
                                  ? form.assigned_teams.filter(x => x !== team)
                                  : [...form.assigned_teams, team]
                                setForm(f => ({ ...f, assigned_teams: updated, teamsUnrestricted: false }))
                              }}
                              className={`rounded border-gray-300 text-blue-600 ${form.teamsUnrestricted ? 'opacity-40 cursor-not-allowed' : ''}`}
                            />
                            {team}
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </Field>

              <Field>
                <Label>Visible Pages</Label>
                <p className="text-[10px] text-gray-400 mb-1">
                  Leave empty = all pages. Select to restrict navigation.
                </p>
                <div className="border border-gray-200 rounded-lg divide-y divide-gray-50">
                  {ALL_PAGES.map(pg => (
                    <label key={pg.path} className="flex items-center gap-2.5 px-3 py-2 cursor-pointer hover:bg-gray-50">
                      <input type="checkbox"
                        checked={form.assigned_pages.includes(pg.path)}
                        onChange={() => sf('assigned_pages', form.assigned_pages.includes(pg.path)
                          ? form.assigned_pages.filter(x => x !== pg.path)
                          : [...form.assigned_pages, pg.path])}
                        className="rounded border-gray-300 text-blue-600" />
                      <span className="text-xs text-gray-700">{pg.label}</span>
                    </label>
                  ))}
                </div>

                {(!form.centresUnrestricted || !form.teamsUnrestricted || form.assigned_pages.length > 0) && (
                  <div className="mt-3 bg-white border border-blue-100 rounded-lg p-3">
                    <p className="text-[10px] font-semibold text-blue-700 mb-1">Access Summary</p>
                    <p className="text-[10px] text-gray-600">
                      <span className="font-medium">Centres:</span> {form.centresUnrestricted ? 'All' : form.assigned_centres.length === 0 ? 'None (no centre access)' : form.assigned_centres.join(', ')}
                    </p>
                    <p className="text-[10px] text-gray-600 mt-0.5">
                      <span className="font-medium">Online Teams:</span> {form.teamsUnrestricted ? 'All' : form.assigned_teams.length === 0 ? 'None (no team access)' : form.assigned_teams.join(', ')}
                    </p>
                    <p className="text-[10px] text-gray-600 mt-0.5">
                      <span className="font-medium">Pages:</span> {form.assigned_pages.length > 0
                        ? form.assigned_pages.map(p => ALL_PAGES.find(x => x.path === p)?.label || p).join(', ')
                        : 'All'}
                    </p>
                  </div>
                )}
              </Field>
            </div>
          )}

          <div className="flex gap-2">
            <button onClick={save} disabled={saving}
              className="text-xs bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-5 py-2 rounded-lg font-semibold transition-colors">
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button onClick={cancel}
              className="text-xs text-gray-600 hover:bg-gray-100 px-4 py-2 rounded-lg font-medium border border-gray-200 transition-colors">
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Users table */}
      {loading ? (
        <div className="py-10 text-center text-sm text-gray-400">Loading users…</div>
      ) : users.length === 0 ? (
        <div className="py-10 text-center text-sm text-gray-400">No users yet</div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-100">
          <table className="w-full text-xs">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="text-left px-4 py-3 text-gray-500 font-semibold">Email</th>
                <th className="text-left px-4 py-3 text-gray-500 font-semibold">Name</th>
                <th className="text-left px-4 py-3 text-gray-500 font-semibold">Role</th>
                <th className="text-left px-4 py-3 text-gray-500 font-semibold">Assigned POS</th>
                <th className="text-left px-4 py-3 text-gray-500 font-semibold">Pages</th>
                <th className="text-center px-4 py-3 text-gray-500 font-semibold">Status</th>
                <th className="text-center px-4 py-3 text-gray-500 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {users.map(u => (
                <tr key={u.email} className="hover:bg-gray-50/50 transition-colors">
                  <td className="px-4 py-3 font-semibold text-gray-800">{u.email}</td>
                  <td className="px-4 py-3 text-gray-600">{u.full_name || '—'}</td>
                  <td className="px-4 py-3">
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${ROLE_BADGE[u.role] || 'bg-gray-100 text-gray-500'}`}>
                      {u.role?.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-gray-500">
                    {u.role === 'admin'
                      ? <span className="text-[10px] bg-purple-100 text-purple-600 px-1.5 py-0.5 rounded">All</span>
                      : u.assigned_centres?.length > 0
                        ? <span title={u.assigned_centres.join('\n')} className="cursor-help underline decoration-dotted">
                            {u.assigned_centres.length} POS
                          </span>
                        : <span className="text-[10px] bg-emerald-100 text-emerald-600 px-1.5 py-0.5 rounded">All</span>}
                  </td>
                  <td className="px-4 py-3 text-gray-500">
                    {u.role === 'admin'
                      ? <span className="text-[10px] bg-purple-100 text-purple-600 px-1.5 py-0.5 rounded">All</span>
                      : u.assigned_pages?.length > 0
                        ? <span title={u.assigned_pages.map(p => ALL_PAGES.find(x => x.path === p)?.label || p).join(', ')} className="cursor-help underline decoration-dotted">
                            {u.assigned_pages.length} page{u.assigned_pages.length !== 1 ? 's' : ''}
                          </span>
                        : <span className="text-[10px] bg-emerald-100 text-emerald-600 px-1.5 py-0.5 rounded">All</span>}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <button onClick={() => toggleActive(u.email, u.is_active)}
                      className={`text-[10px] font-bold px-2.5 py-1 rounded-full transition-colors ${u.is_active ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'}`}>
                      {u.is_active ? 'Active' : 'Inactive'}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <div className="flex items-center justify-center gap-1.5">
                      <button onClick={() => openEdit(u)}
                        className="text-[10px] text-blue-600 hover:text-blue-800 font-semibold border border-blue-100 hover:border-blue-300 px-2.5 py-1 rounded-lg transition-colors">
                        Edit
                      </button>
                      <button onClick={() => setDeleteConfirm(u.email)}
                        className="text-[10px] text-red-500 hover:text-red-700 font-semibold border border-red-100 hover:border-red-300 px-2.5 py-1 rounded-lg transition-colors">
                        Delete
                      </button>
                    </div>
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

// ════════════════════════════════════════════════════════════════
// SECTION B — TARGET MANAGEMENT
// ════════════════════════════════════════════════════════════════

// Shared form fields for both offline + online
const BLANK_TARGET = { fy: '', month: 'Apr', centre: '', product: '', target_amount: '' }

// TargetForm — channel: 'offline' | 'online'
// Props: fyList (dynamic from financial_years), isAdmin (role gate)
function TargetForm({ channel, allCentres, allProducts, user, onSuccess, fyList, isAdmin, editRow }) {
  const isOffline = channel === 'offline'
  const [form, setForm]         = useState({ ...BLANK_TARGET, fy: fyList[0] || '' })
  const [errors, setErrors]     = useState({})
  const [saving, setSaving]     = useState(false)
  const [addingFY, setAddingFY] = useState(false)
  const [newFY, setNewFY]       = useState('')

  // Keep default fy in sync when list loads
  React.useEffect(() => {
    if (fyList.length && !form.fy) setForm(f => ({ ...f, fy: fyList[0] }))
  }, [fyList])

  // Pre-populate form when editRow is passed in (Edit button clicked in table)
  React.useEffect(() => {
    if (!editRow) return
    const displayFY = editRow.fy?.startsWith('FY ') ? editRow.fy : `FY ${editRow.fy}`
    setForm({
      fy:            displayFY,
      month:         editRow.month || 'Apr',
      centre:        editRow.centre || '',
      product:       editRow.product || '',
      target_amount: editRow.target_amount?.toString() || '',
    })
    setErrors({})
  }, [editRow])

  const sf = (k, v) => setForm(f => ({ ...f, [k]: v }))

  // Save a new FY into financial_years table and refresh via parent
  const saveNewFY = async () => {
    const trimmed = newFY.trim()
    if (!trimmed) return
    const storedVal = fyToStored(trimmed)  // "FY 27 - 28" → "27-28"
    try {
      await invokeEdgeFunction('admin-reference-data?table=financial_years', {
        method: 'POST',
        body: { fy: storedVal }
      })
      setNewFY(''); setAddingFY(false)
      // Optimistically add to local form and parent will refresh on next load
      setForm(f => ({ ...f, fy: trimmed }))
      onSuccess(`FY "${trimmed}" added`)
    } catch (err) {
      onSuccess(`Could not save FY: ${err.message}`, 'error')
    }
  }

  const validate = () => {
    const e = {}
    if (!form.fy)    e.fy = 'Required'
    if (!form.month) e.month = 'Required'
    // Offline: centre required. Online: centre must NOT be set.
    if (isOffline && !form.centre) e.centre = 'Centre is required for offline targets'
    if (!isOffline && form.centre) e.centre = 'Centre must be empty for online targets'
    if (!form.product) e.product = 'Required'
    const amt = parseFloat(form.target_amount)
    if (!form.target_amount || isNaN(amt) || amt < 0) e.target_amount = 'Valid amount required'
    return e
  }

  const handleSubmit = async () => {
    const e = validate()
    if (Object.keys(e).length) { setErrors(e); return }
    setSaving(true)

    const storedFY  = fyToStored(form.fy)
    const centrVal  = isOffline ? form.centre : null

    // ── STEP 1: Check for existing record (lock + role gate + old value) ─
    const dupQuery = supabase
      .from('targets')
      .select('id, is_locked, target_amount')
      .eq('fy',      storedFY)
      .eq('month',   form.month)
      .eq('product', form.product)
    // centre can be null (online) — handle null equality explicitly
    const dupResult = centrVal
      ? await dupQuery.eq('centre', centrVal)
      : await dupQuery.is('centre', null)

    setSaving(false)

    if (dupResult.error) {
      onSuccess(`Check failed: ${dupResult.error.message}`, 'error'); return
    }

    if (dupResult.data?.length > 0) {
      const existing = dupResult.data[0]

      // ── STEP 2: Lock check ───────────────────────────────────────────
      if (existing.is_locked) {
        onSuccess('Target is locked. Unlock before editing.', 'error'); return
      }

      // ── STEP 3: Role check — manager cannot update ───────────────────
      if (!isAdmin) {
        onSuccess('Target already exists. Only admin can modify.', 'error'); return
      }
    }

    // ── STEP 4: Upsert — insert or update on unique key collision ─────
    setSaving(true)
    let upsertErr = null
    try {
      await invokeEdgeFunction('admin-targets', {
        method: 'POST',
        body: {
          fy:            storedFY,
          month:         form.month,
          centre:        centrVal,
          product:       form.product,
          target_amount: parseFloat(form.target_amount),
          note:          form.note || '',
        }
      })
    } catch (err) {
      upsertErr = err
    }
    setSaving(false)

    if (upsertErr) { onSuccess(`Save failed: ${upsertErr.message || upsertErr}`, 'error'); return }

    const verb = dupResult.data?.length > 0 ? 'Updated' : 'Saved'
    onSuccess(`${verb}: ${centrVal ? centrVal + ' — ' : ''}${form.product} · ${form.month} ${form.fy}`)
    logAction(user?.email, ACTION_TYPES.TARGET_SAVED, { fy: storedFY, month: form.month, centre: centrVal, product: form.product, amount: parseFloat(form.target_amount) })
    setForm(f => ({ ...f, product: '', target_amount: '' }))
    setErrors({})
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        {/* FY — dynamic from financial_years + Add New option */}
        <Field>
          <Label required>Financial Year</Label>
          {addingFY ? (
            <div className="flex gap-2">
              <input value={newFY} onChange={e => setNewFY(e.target.value)}
                placeholder="e.g. FY 27 - 28"
                className="flex-1 text-xs border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500" />
              <button onClick={saveNewFY} className="text-xs bg-blue-600 text-white px-3 py-1.5 rounded-lg font-semibold">Add</button>
              <button onClick={() => setAddingFY(false)} className="text-xs text-gray-500 px-2 py-1.5 rounded-lg hover:bg-gray-100">✕</button>
            </div>
          ) : (
            <select value={form.fy} onChange={e => {
              if (e.target.value === '__add__') { setAddingFY(true); return }
              sf('fy', e.target.value)
            }} className={selectCls}>
              {fyList.map(f => <option key={f} value={f}>{f}</option>)}
              {isAdmin && <option value="__add__">+ Add New FY</option>}
            </select>
          )}
          <Err msg={errors.fy} />
        </Field>

        {/* Month */}
        <Field>
          <Label required>Month</Label>
          <select value={form.month} onChange={e => sf('month', e.target.value)} className={selectCls}>
            {FY_MONTHS.map(m => <option key={m} value={m}>{m}</option>)}
          </select>
          <Err msg={errors.month} />
        </Field>

        {/* Centre — required for offline, hidden (null) for online */}
        {isOffline ? (
          <Field className="col-span-2">
            <Label required>Centre</Label>
            <select value={form.centre} onChange={e => sf('centre', e.target.value)} className={selectCls}>
              <option value="">Select centre…</option>
              {allCentres.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
            <Err msg={errors.centre} />
          </Field>
        ) : (
          /* Online: ensure centre stays null in state */
          form.centre !== '' && sf('centre', '')
        )}

        {/* Product */}
        <Field className={isOffline ? '' : 'col-span-2'}>
          <Label required>Product</Label>
          <select value={form.product} onChange={e => sf('product', e.target.value)} className={selectCls}>
            <option value="">Select product…</option>
            {allProducts.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
          <Err msg={errors.product} />
        </Field>

        {/* Target amount */}
        <Field className={isOffline ? '' : 'col-span-2'}>
          <Label required>Target Amount (₹)</Label>
          <input
            type="number" min="0" value={form.target_amount}
            onChange={e => sf('target_amount', e.target.value)}
            placeholder="e.g. 5000000"
            className={inputCls(errors.target_amount)}
          />
          {form.target_amount && !isNaN(parseFloat(form.target_amount)) && (
            <p className="text-[10px] text-gray-400 mt-0.5">
              = ₹{(parseFloat(form.target_amount)/1e5).toFixed(1)} L
              {parseFloat(form.target_amount) >= 1e7 && ` = ₹${(parseFloat(form.target_amount)/1e7).toFixed(2)} Cr`}
            </p>
          )}
          <Err msg={errors.target_amount} />
        </Field>
      </div>

      <div className="flex gap-2">
        <button onClick={handleSubmit} disabled={saving}
          className={`flex-1 py-2 rounded-xl text-sm font-semibold transition-colors disabled:opacity-50 text-white
            ${editRow ? 'bg-amber-500 hover:bg-amber-600' : isOffline ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-emerald-600 hover:bg-emerald-700'}`}>
          {saving ? 'Saving…' : editRow ? '✓ Update Target' : `Save ${isOffline ? 'Offline' : 'Online'} Target`}
        </button>
        {editRow && (
          <button onClick={() => { setForm({ ...BLANK_TARGET, fy: fyList[0]||'' }); setErrors({}) }}
            className="px-4 py-2 rounded-xl text-sm font-semibold border border-gray-200 text-gray-500 hover:bg-gray-50 transition-colors">
            Clear
          </button>
        )}
      </div>
    </div>
  )
}


// ════════════════════════════════════════════════════════════════
// CHANGE LOG TAB
// ════════════════════════════════════════════════════════════════
function ChangeLogTab({ fyList }) {
  const [filterFY, setFilterFY]   = useState(fyList[0] || '')
  const [log, setLog]             = useState([])
  const [loading, setLoading]     = useState(false)
  const [hasLoaded, setHasLoaded] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const data = await fetchChangeLog(filterFY || null, 200)
      setLog(data)
    } catch (err) {
      console.error('Change log fetch failed:', err.message)
      setLog([])
    } finally {
      setLoading(false)
      setHasLoaded(true)
    }
  }

  // Load on mount + when FY filter changes
  React.useEffect(() => { load() }, [filterFY])

  const fmtTs = ts => ts
    ? new Date(ts).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' })
    : '—'
  const fmtAmt = v => {
    const n = parseFloat(v) || 0
    return n >= 1e7 ? `₹${(n/1e7).toFixed(2)} Cr` : n >= 1e5 ? `₹${(n/1e5).toFixed(1)} L` : `₹${n.toLocaleString('en-IN')}`
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 flex-wrap">
        <div>
          <label className="block text-[10px] font-semibold text-gray-500 uppercase tracking-wide mb-1">Filter by FY</label>
          <select value={filterFY} onChange={e => setFilterFY(e.target.value)} className={selectCls} style={{ width: 160 }}>
            <option value="">All FY</option>
            {fyList.map(f => <option key={f} value={f}>{f}</option>)}
          </select>
        </div>
        <div className="mt-4">
          <button onClick={load} disabled={loading}
            className="text-xs border border-gray-200 text-gray-500 hover:bg-gray-50 px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50">
            {loading ? '↻ Loading…' : '↻ Refresh'}
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-gray-800">Target Change Log</h3>
            <p className="text-xs text-gray-400 mt-0.5">Every edit to a target — who changed it, when, and by how much</p>
          </div>
          <span className="text-xs text-gray-400">{log.length} record{log.length !== 1 ? 's' : ''}</span>
        </div>

        {loading ? (
          <div className="py-12 text-center">
            <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
            <p className="text-xs text-gray-400">Loading change log…</p>
          </div>
        ) : !hasLoaded ? null : log.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-sm text-gray-400">No changes recorded yet</p>
            <p className="text-xs text-gray-300 mt-1">Edits made via Target Management will appear here</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  <th className="text-left px-4 py-3 text-gray-500 font-semibold">When</th>
                  <th className="text-left px-4 py-3 text-gray-500 font-semibold">FY · Month</th>
                  <th className="text-left px-4 py-3 text-gray-500 font-semibold">Centre</th>
                  <th className="text-left px-4 py-3 text-gray-500 font-semibold">Product</th>
                  <th className="text-right px-4 py-3 text-gray-500 font-semibold">Old</th>
                  <th className="text-right px-4 py-3 text-gray-500 font-semibold">New</th>
                  <th className="text-right px-4 py-3 text-gray-500 font-semibold">Change</th>
                  <th className="text-left px-4 py-3 text-gray-500 font-semibold">Changed by</th>
                  <th className="text-left px-4 py-3 text-gray-500 font-semibold">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {log.map(row => {
                  const delta = (parseFloat(row.new_value) || 0) - (parseFloat(row.old_value) || 0)
                  const displayFY = row.fy?.startsWith('FY ') ? row.fy : `FY ${row.fy}`
                  return (
                    <tr key={row.id} className="hover:bg-gray-50/60 transition-colors">
                      <td className="px-4 py-2.5 text-gray-400 whitespace-nowrap">{fmtTs(row.changed_at)}</td>
                      <td className="px-4 py-2.5 text-gray-600 whitespace-nowrap">{displayFY} · {row.month}</td>
                      <td className="px-4 py-2.5 font-semibold text-gray-800">{row.centre || <span className="italic text-gray-400">online</span>}</td>
                      <td className="px-4 py-2.5 text-gray-600">{row.product}</td>
                      <td className="px-4 py-2.5 text-right text-gray-400">{fmtAmt(row.old_value)}</td>
                      <td className="px-4 py-2.5 text-right font-semibold text-blue-700">{fmtAmt(row.new_value)}</td>
                      <td className="px-4 py-2.5 text-right">
                        <span className={`font-bold ${delta > 0 ? 'text-emerald-600' : delta < 0 ? 'text-red-500' : 'text-gray-400'}`}>
                          {delta > 0 ? '+' : ''}{fmtAmt(delta)}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-gray-500 text-[11px] max-w-[140px] truncate" title={row.changed_by}>{row.changed_by || '—'}</td>
                      <td className="px-4 py-2.5 text-gray-400 italic">{row.note || '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

function TargetManagement({ allCentres, allProducts, user, fyList, isAdmin }) {
  const [toast, setToast] = useState({ msg: '', type: 'success' })

  // ── Filters state ──────────────────────────────────────────────────────
  const [filterFY,      setFilterFY]      = useState('')
  const [filterMonth,   setFilterMonth]   = useState('')
  const [filterCentre,  setFilterCentre]  = useState('')
  const [filterProduct, setFilterProduct] = useState('')
  const [filterChannel, setFilterChannel] = useState('')

  // ── Table data ─────────────────────────────────────────────────────────
  const [rows,        setRows]        = useState([])
  const [tableLoading,setTableLoading]= useState(false)
  const [hasLoaded,   setHasLoaded]   = useState(false) // true after first Fetch

  // ── Edit state — populated when user clicks Edit on a row ──────────────
  // editRow holds the full record; null = create mode
  const [editRow,    setEditRow]    = useState(null)
  const [activeForm, setActiveForm] = useState('offline') // 'offline' | 'online'

  const flash = (msg, type = 'success') => {
    setToast({ msg, type })
    setTimeout(() => setToast({ msg: '', type: 'success' }), 3500)
  }

  // ── Fetch filtered targets from Supabase ───────────────────────────────
  const loadRows = useCallback(async () => {
    setTableLoading(true)
    let q = supabase
      .from('targets')
      .select('id, fy, month, centre, product, channel, target_amount, is_locked, updated_by, updated_at')
      .order('fy', { ascending: false })
      .order('month')
      .order('centre', { nullsFirst: true })
      .order('product')

    if (filterFY)      q = q.eq('fy',      filterFY.replace('FY ', '').replace(/ - /g, '-').replace(/ /g, ''))
    if (filterMonth)   q = q.eq('month',   filterMonth)
    if (filterCentre)  {
      if (filterCentre === '__online__') q = q.is('centre', null)
      else q = q.eq('centre', filterCentre)
    }
    if (filterProduct) q = q.eq('product', filterProduct)
    if (filterChannel) q = q.eq('channel', filterChannel)

    const { data, error } = await q
    if (error) {
      console.error('targets load error:', error.message)
    } else {
      setRows(data || [])
    }
    setHasLoaded(true)
    setTableLoading(false)
  }, [filterFY, filterMonth, filterCentre, filterProduct, filterChannel])

  // ← No auto-load on mount; user clicks "Fetch Targets" to load

  // ── Handle edit button click ───────────────────────────────────────────
  const handleEdit = (row) => {
    setEditRow(row)
    setActiveForm(row.channel)
    // Scroll to form
    setTimeout(() => document.getElementById('target-form-section')?.scrollIntoView({ behavior: 'smooth' }), 50)
  }


  // ── Handle delete ─────────────────────────────────────────────────────
  const handleDelete = async (row) => {
    if (row.is_locked) { flash('This target is locked and cannot be deleted', 'error'); return }
    const label = `${row.centre || 'Online'} — ${row.product} — ${row.month} FY ${row.fy}`
    if (!window.confirm(`Delete target:\n${label}\n\nThis cannot be undone.`)) return
    try {
      await invokeEdgeFunction('admin-targets', {
        method: 'DELETE',
        body: { id: row.id }
      })
      flash(`Deleted: ${label}`)
      loadRows()
    } catch (err) {
      flash(`Delete failed: ${err.message}`, 'error')
    }
  }

  // ── CSV export ────────────────────────────────────────────────────────
  const handleExportCSV = () => {
    const headers = ['FY','Month','Centre','Product','Channel','Target_Amount']
    const csvRows = [headers.join(',')]
    rows.forEach(r => {
      const fy = r.fy && r.fy.startsWith('FY ') ? r.fy : ('FY ' + r.fy)
      const row = [fy, r.month, r.centre || '', r.product, r.channel, r.target_amount]
      csvRows.push(row.map(v => '"' + (v || '') + '"').join(','))
    })
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'targets_export_' + new Date().toISOString().slice(0, 10) + '.csv'
    a.click()
    flash('Exported ' + rows.length + ' rows')
  }

    // ── CSV import state ──────────────────────────────────────────────────
  const [csvModal, setCsvModal]       = useState(false)
  const [csvPreview, setCsvPreview]   = useState([])
  const [csvErrors, setCsvErrors]     = useState([])
  const [csvImporting, setCsvImporting] = useState(false)
  const [csvFile, setCsvFile]         = useState(null)

  const handleCsvFile = async (file) => {
    if (!file) return
    setCsvFile(file); setCsvErrors([]); setCsvPreview([])
    const text = await file.text()
    const lines = text.split('\n').filter(l => l.trim())
    if (lines.length < 2) { setCsvErrors(['File appears empty — need header row + data rows']); return }
    const headers = lines[0].split(',').map(h => h.trim().replace(/"/g,'').toLowerCase())
    const FY_COL = headers.findIndex(h => h.includes('fy'))
    const MON_COL = headers.findIndex(h => h.includes('month'))
    const CEN_COL = headers.findIndex(h => h.includes('centre'))
    const PROD_COL = headers.findIndex(h => h.includes('product'))
    const AMT_COL = headers.findIndex(h => h.includes('amount') || h.includes('target'))
    const CH_COL = headers.findIndex(h => h.includes('channel'))
    if ([FY_COL,MON_COL,PROD_COL,AMT_COL].some(i => i<0)) {
      setCsvErrors(['Required columns missing: FY, Month, Product, Target_Amount']); return
    }
    const parsed = [], errs = []
    lines.slice(1).forEach((line, i) => {
      if (!line.trim()) return
      const cols = line.split(',').map(c => c.trim().replace(/^"|"$/g,''))
      const fy = cols[FY_COL]?.replace('FY ', '').replace(/ - /g, '-').replace(/ /g, '').trim()
      const month = cols[MON_COL]?.trim()
      const centre = CEN_COL >= 0 ? (cols[CEN_COL]?.trim() || null) : null
      const product = cols[PROD_COL]?.trim()
      const amount = parseFloat(cols[AMT_COL]) || 0
      const channel = CH_COL >= 0 ? (cols[CH_COL]?.trim() || 'offline') : (centre ? 'offline' : 'online')
      if (!fy || !month || !product) { errs.push('Row ' + (i + 2) + ': missing FY, Month or Product'); return }
      if (amount < 0) { errs.push('Row ' + (i + 2) + ': negative amount not allowed'); return }
      parsed.push({ fy, month, centre: centre||null, product, target_amount: amount, channel })
    })
    setCsvErrors(errs); setCsvPreview(parsed)
  }

  const handleCsvImport = async () => {
    if (!csvPreview.length || csvImporting) return
    setCsvImporting(true)
    try {
      const result = await invokeEdgeFunction('admin-targets', {
        method: 'POST',
        headers: { 'x-action': 'import' },
        body: { targets: csvPreview }
      })
      if (result.failedCount > 0) {
        flash(`Imported ${result.successCount}, failed ${result.failedCount}`, 'warn')
      } else {
        flash(`Successfully imported ${result.successCount} targets`)
      }
      
      const importedFY = csvPreview[0]?.fy || ''
      const normalizedFY = importedFY ? 'FY ' + importedFY.replace(/-/g, ' - ') : ''
      setCsvModal(false)
      setCsvPreview([])
      setCsvFile(null)
      setFilterFY(normalizedFY)
      setFilterMonth('')
      setFilterCentre('')
      setFilterProduct('')
      loadRows()
    } catch (err) {
      flash(`Import failed: ${err.message}`, 'error')
    } finally {
      setCsvImporting(false)
    }
  }

  const downloadTemplate = () => {
    const lines = [
      'FY,Month,Centre,Product,Channel,Target_Amount',
      '"FY 25-26","Apr","Northgate","Product A","offline","10000000"',
      '"FY 25-26","Apr","","Product A","online","5000000"',
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/csv' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'targets_import_template.csv'
    a.click()
  }

  const handleFormSuccess = (msg, type = 'success') => {
    flash(msg, type)
    if (type !== 'error') {
      setEditRow(null)    // clear edit mode on success
      loadRows()          // refresh table
    }
  }

  const fmtR   = v => v >= 1e7 ? `₹${(v/1e7).toFixed(2)} Cr` : v >= 1e5 ? `₹${(v/1e5).toFixed(1)} L` : `₹${v?.toLocaleString('en-IN') || 0}`
  const fmtTs  = ts => ts ? new Date(ts).toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'2-digit' }) : '—'

  // Unique centres for filter (including null → "Online")
  const filterCentreOptions = ['', ...allCentres]

  return (
    <div className="space-y-6">

      {/* ── FILTERS ─────────────────────────────────────────────────────── */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-gray-800">Filters</h3>
          <div className="flex items-center gap-2 flex-wrap">
            <button onClick={loadRows} disabled={tableLoading}
              className="text-xs font-semibold bg-blue-600 text-white px-4 py-1.5 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors shadow-sm">
              {tableLoading ? '⏳ Loading…' : '🔍 Fetch Targets'}
            </button>
            <button onClick={downloadTemplate} className="text-[10px] font-semibold border border-gray-200 text-gray-500 px-2.5 py-1.5 rounded-lg hover:bg-gray-50 transition-colors">
              📥 Template
            </button>
            <button onClick={() => setCsvModal(true)} className="text-[10px] font-semibold border border-emerald-200 text-emerald-700 px-3 py-1.5 rounded-lg hover:bg-emerald-50 transition-colors">
              📤 Import CSV
            </button>
            <button onClick={handleExportCSV} disabled={rows.length===0} className="text-[10px] font-semibold border border-gray-200 text-gray-500 px-2.5 py-1.5 rounded-lg hover:bg-gray-50 disabled:opacity-40 transition-colors">
              ⬇ Export
            </button>
            <button onClick={() => { setFilterFY(''); setFilterMonth(''); setFilterCentre(''); setFilterProduct(''); setFilterChannel('') }}
              className="text-xs text-gray-400 hover:text-gray-600 border border-gray-200 px-2.5 py-1 rounded-lg transition-colors">
              Clear
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <div>
            <label className="block text-[10px] font-semibold text-gray-500 uppercase tracking-wide mb-1">FY</label>
            <select value={filterFY} onChange={e => setFilterFY(e.target.value)} className={selectCls}>
              <option value="">All FY</option>
              {fyList.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-gray-500 uppercase tracking-wide mb-1">Month</label>
            <select value={filterMonth} onChange={e => setFilterMonth(e.target.value)} className={selectCls}>
              <option value="">All Months</option>
              {FY_MONTHS.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-gray-500 uppercase tracking-wide mb-1">Centre</label>
            <select value={filterCentre} onChange={e => setFilterCentre(e.target.value)} className={selectCls}>
              <option value="">All Centres</option>
              <option value="__online__">Online (no centre)</option>
              {allCentres.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-gray-500 uppercase tracking-wide mb-1">Product</label>
            <select value={filterProduct} onChange={e => setFilterProduct(e.target.value)} className={selectCls}>
              <option value="">All Products</option>
              {allProducts.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-semibold text-gray-500 uppercase tracking-wide mb-1">Channel</label>
            <select value={filterChannel} onChange={e => setFilterChannel(e.target.value)} className={selectCls}>
              <option value="">All Channels</option>
              <option value="offline">Offline</option>
              <option value="online">Online</option>
            </select>
          </div>
        </div>
      </div>

      {/* ── CREATE / EDIT FORMS ──────────────────────────────────────────── */}
      <div id="target-form-section">
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          {/* Channel sub-tabs */}
          <div className="flex border-b border-gray-100 bg-gray-50/60">
            {[
              { key: 'offline', icon: '🏢', label: 'Offline Target', sub: 'Per centre · per product' },
              { key: 'online',  icon: '🌐', label: 'Online Target',  sub: 'No centre · per product' },
            ].map(ch => (
              <button key={ch.key}
                onClick={() => { if (!editRow) setActiveForm(ch.key) }}
                className={`flex items-center gap-3 px-6 py-3.5 text-sm font-semibold border-b-2 transition-colors flex-1 justify-center
                  ${activeForm === ch.key
                    ? 'border-blue-600 text-blue-700 bg-white'
                    : 'border-transparent text-gray-500 hover:text-gray-700'
                  } ${editRow && editRow.channel !== ch.key ? 'opacity-30 cursor-not-allowed' : ''}`}>
                <span>{ch.icon}</span>
                <div className="text-left">
                  <div>{ch.label}</div>
                  <div className="text-[10px] font-normal text-gray-400">{ch.sub}</div>
                </div>
              </button>
            ))}
          </div>

          {editRow && (
            <div className="flex items-center gap-3 bg-amber-50 border-b border-amber-100 px-5 py-2.5">
              <span className="text-amber-600 text-sm">✏️</span>
              <p className="text-xs font-semibold text-amber-800 flex-1">
                Editing: <strong>{editRow.centre || 'Online'} — {editRow.product} — {editRow.month} {editRow.fy?.startsWith('FY ') ? editRow.fy : `FY ${editRow.fy}`}</strong>
              </p>
              <button onClick={() => { setEditRow(null); setActiveForm('offline') }}
                className="text-xs text-amber-600 hover:text-amber-800 border border-amber-200 px-2.5 py-1 rounded-lg font-semibold">
                × Cancel Edit
              </button>
            </div>
          )}

          <div className="p-5">
            <TargetForm
              channel={activeForm}
              allCentres={allCentres}
              allProducts={allProducts}
              user={user}
              onSuccess={handleFormSuccess}
              fyList={fyList}
              isAdmin={isAdmin}
              editRow={editRow?.channel === activeForm ? editRow : null}
            />
          </div>
        </div>
      </div>

      {/* ── TARGET TABLE ─────────────────────────────────────────────────── */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-gray-800">All Targets</h3>
            <p className="text-xs text-gray-400 mt-0.5">{rows.length} record{rows.length !== 1 ? 's' : ''} · filtered</p>
          </div>
          <button onClick={loadRows} disabled={tableLoading}
            className="text-xs border border-gray-200 text-gray-500 hover:bg-gray-50 px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50">
            {tableLoading ? '↻ Loading…' : '↻ Refresh'}
          </button>
        </div>

        {tableLoading ? (
          <div className="py-12 text-center">
            <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
            <p className="text-xs text-gray-400">Loading targets…</p>
          </div>
        ) : !hasLoaded ? (
          <div className="py-14 text-center">
            <p className="text-2xl mb-3">🔍</p>
            <p className="text-sm font-semibold text-gray-500 mb-1">Set filters above and click "Fetch Targets"</p>
            <p className="text-xs text-gray-300">Filter by FY, Month, Centre or Product to narrow results</p>
          </div>
        ) : rows.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-2xl mb-3">📭</p>
            <p className="text-sm font-semibold text-gray-500 mb-1">No targets found for the selected filters</p>
            <p className="text-xs text-gray-400 mb-2">
              {filterFY && filterFY.includes('26 - 27')
                ? '⚠️ FY 26-27 targets have not been imported yet. Try selecting FY 25 - 26.'
                : 'Try clearing the filters or add targets using the forms above.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto" style={{maxHeight:"520px",overflowY:"auto"}}>
            <table className="w-full text-xs">
              <thead className="bg-gray-50 border-b border-gray-100 sticky top-0 z-10">
                <tr>
                  <th className="text-left px-4 py-3 text-gray-500 font-semibold">FY</th>
                  <th className="text-left px-4 py-3 text-gray-500 font-semibold">Month</th>
                  <th className="text-left px-4 py-3 text-gray-500 font-semibold">Centre</th>
                  <th className="text-left px-4 py-3 text-gray-500 font-semibold">Product</th>
                  <th className="text-left px-4 py-3 text-gray-500 font-semibold">Channel</th>
                  <th className="text-right px-4 py-3 text-gray-500 font-semibold">Target</th>
                  <th className="text-center px-4 py-3 text-gray-500 font-semibold">Status</th>
                  <th className="text-left px-4 py-3 text-gray-500 font-semibold">Updated</th>
                  {isAdmin && <th className="text-center px-4 py-3 text-gray-500 font-semibold">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {rows.map(row => {
                  const displayFY = row.fy?.startsWith('FY ') ? row.fy : `FY ${row.fy}`
                  const isEditing = editRow?.id === row.id
                  return (
                    <tr key={row.id}
                      className={`transition-colors ${isEditing ? 'bg-amber-50' : 'hover:bg-gray-50/60'}`}>
                      <td className="px-4 py-3 font-medium text-gray-700">{displayFY}</td>
                      <td className="px-4 py-3 text-gray-600">{row.month}</td>
                      <td className="px-4 py-3 text-gray-600">
                        {row.centre || <span className="text-gray-400 italic">online</span>}
                      </td>
                      <td className="px-4 py-3 text-gray-700 font-medium">{row.product}</td>
                      <td className="px-4 py-3">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${row.channel === 'offline' ? 'bg-indigo-100 text-indigo-700' : 'bg-emerald-100 text-emerald-700'}`}>
                          {row.channel}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-gray-800">{fmtR(row.target_amount)}</td>
                      <td className="px-4 py-3 text-center">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${row.is_locked ? 'bg-red-100 text-red-600' : 'bg-gray-100 text-gray-500'}`}>
                          {row.is_locked ? '🔒 Locked' : 'Active'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-gray-400 text-[10px]">
                        <div>{fmtTs(row.updated_at)}</div>
                        {row.updated_by && <div className="truncate max-w-[100px]" title={row.updated_by}>{row.updated_by}</div>}
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-3 text-center">
                          <button
                            onClick={() => handleEdit(row)}
                            disabled={row.is_locked}
                            title={row.is_locked ? 'Locked — cannot edit' : 'Edit this target'}
                            className={`text-[10px] font-semibold px-2.5 py-1 rounded-lg border transition-colors
                              ${isEditing
                                ? 'bg-amber-100 text-amber-700 border-amber-200'
                                : row.is_locked
                                  ? 'border-gray-100 text-gray-300 cursor-not-allowed'
                                  : 'text-blue-600 border-blue-100 hover:bg-blue-50 hover:border-blue-300'}`}>
                            {isEditing ? 'Edit ✏️' : 'Edit'}
                          </button>
                          {!row.is_locked && (
                            <button
                              onClick={() => handleDelete(row)}
                              className="text-[10px] font-semibold px-2 py-1 rounded-lg border text-red-500 border-red-100 hover:bg-red-50 transition-colors ml-1">
                              ✕
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Toast msg={toast.msg} type={toast.type} />

      {/* CSV Import Modal */}
      {csvModal && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-gray-800">📤 Import Targets from CSV</h3>
              <button onClick={() => { setCsvModal(false); setCsvPreview([]); setCsvErrors([]) }} className="text-gray-400 hover:text-gray-600 text-xl">✕</button>
            </div>
            <div className="p-6 space-y-4">
              <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 text-xs text-blue-700">
                Required columns: <strong>FY, Month, Centre, Product, Channel, Target_Amount</strong>. Download the template for the correct format.
              </div>
              <div className="border-2 border-dashed border-gray-200 rounded-xl p-6 text-center">
                <input type="file" accept=".csv" onChange={e => handleCsvFile(e.target.files[0])}
                  className="block w-full text-xs text-gray-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 cursor-pointer"/>
                <p className="text-xs text-gray-400 mt-2">Select a .csv file to preview before importing</p>
              </div>
              {csvErrors.length > 0 && (
                <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3">
                  <p className="text-xs font-semibold text-red-700 mb-1">⚠️ {csvErrors.length} validation error{csvErrors.length>1?'s':''}:</p>
                  {csvErrors.slice(0,5).map((e,i) => <p key={i} className="text-xs text-red-600">{e}</p>)}
                </div>
              )}
              {csvPreview.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-gray-700 mb-2">Preview: {csvPreview.length} rows to import</p>
                  <div className="overflow-x-auto rounded-xl border border-gray-100" style={{maxHeight:'200px',overflowY:'auto'}}>
                    <table className="w-full text-xs">
                      <thead className="bg-gray-50 sticky top-0">
                        <tr>{['FY','Month','Centre','Product','Channel','Amount'].map(h => <th key={h} className="text-left px-3 py-2 text-gray-500 font-semibold">{h}</th>)}</tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50">
                        {csvPreview.slice(0,20).map((r,i) => (
                          <tr key={i} className="hover:bg-gray-50">
                            <td className="px-3 py-1.5">{r.fy}</td>
                            <td className="px-3 py-1.5">{r.month}</td>
                            <td className="px-3 py-1.5">{r.centre||<span className="text-gray-400">online</span>}</td>
                            <td className="px-3 py-1.5">{r.product}</td>
                            <td className="px-3 py-1.5">{r.channel}</td>
                            <td className="px-3 py-1.5 font-semibold">{r.target_amount?.toLocaleString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {csvPreview.length > 20 && <p className="text-xs text-gray-400 mt-1">…and {csvPreview.length-20} more rows</p>}
                </div>
              )}
              <div className="flex justify-end gap-3 pt-2">
                <button onClick={() => { setCsvModal(false); setCsvPreview([]); setCsvErrors([]) }} className="text-xs text-gray-500 border border-gray-200 px-4 py-2 rounded-lg hover:bg-gray-50">Cancel</button>
                <button onClick={downloadTemplate} className="text-xs text-blue-600 border border-blue-200 px-4 py-2 rounded-lg hover:bg-blue-50">📥 Template</button>
                <button onClick={handleCsvImport} disabled={!csvPreview.length || csvImporting || csvErrors.length > 0}
                  className="text-xs bg-blue-600 text-white px-5 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-40 font-semibold">
                  {csvImporting ? "⏳ Importing..." : "Import CSV"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ════════════════════════════════════════════════════════════════
// SECTION D — DATA UPLOADS (Sheet → Supabase pipeline management)
// ════════════════════════════════════════════════════════════════

function findSimilarCourses(targetCourseName, otherItems) {
  const targetSegs = extractKeywordSuggestions(targetCourseName)
  if (!targetSegs.length) return []
  const targetLower = targetCourseName.toLowerCase()
  const results = []
  for (const item of otherItems) {
    const otherLower = item.course_name.toLowerCase()
    const otherSegs = extractKeywordSuggestions(item.course_name)
    const sharedSet = new Set()
    for (const seg of targetSegs) {
      if (otherLower.includes(seg.toLowerCase())) sharedSet.add(seg)
    }
    for (const seg of otherSegs) {
      if (targetLower.includes(seg.toLowerCase())) sharedSet.add(seg)
    }
    const shared = [...sharedSet]
    if (shared.length >= 1) {
      results.push({ courseName: item.course_name, count: item.count, score: shared.length, shared, sale_ids: item.sale_ids })
    }
  }
  return results.sort((a, b) => b.score - a.score)
}

function DataUploadsTab({ userEmail }) {
  const { categories, classroomCats } = useConfig()
  const [uploads, setUploads]   = useState([])
  const [queue, setQueue]       = useState([])
  const [loading, setLoading]   = useState(true)
  const [resolving, setResolving] = useState({})  // { id: categoryName | '__new__' }
  const [newCatForm, setNewCatForm] = useState({})  // { id: { name, type } }
  const [toast, setToast]       = useState({ msg: '', type: 'success' })

  // Resizable columns: [Date, Student, Product, CourseName, Count, MapToCategory, Action]
  const [colWidths, setColWidths] = useState([90, 130, 100, 220, 60, 230, 130])
  const [similarPopup, setSimilarPopup]   = useState(null)   // { item, resolvedCat, matches }
  const [popupChecked, setPopupChecked]   = useState([])     // array of checked courseName strings
  const [popupApplying, setPopupApplying] = useState(false)

  const flash = (msg, type = 'success') => {
    setToast({ msg, type })
    setTimeout(() => setToast({ msg: '', type: 'success' }), 3500)
  }

  const load = useCallback(async () => {
    setLoading(true)
    const [uploadsRes, nullSalesRes] = await Promise.all([
      supabase.from('raw_uploads').select('*').order('upload_date', { ascending: false }).limit(20),
      supabase.from('sales')
        .select('id, course_name, product, sale_date, student_name')
        .is('category', null)
        .not('course_name', 'is', null)
        .order('sale_date', { ascending: false })
        .limit(500),
    ])
    setUploads(uploadsRes.data || [])

    // Group by course_name — one queue item per unique offering, count = affected rows
    const rows = nullSalesRes.data || []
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
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  const resolveItem = async (item) => {
    const selectedCat = resolving[item.id]
    if (!selectedCat || selectedCat === '__new__') { flash('Select a category first', 'error'); return }

    const isAdmission = classroomCats.includes(selectedCat)
    const segs = extractKeywordSuggestions(item.course_name)
    const keyword1 = segs[0] || null
    const keyword2 = segs[1] || null

    try {
      await invokeEdgeFunction('admin-sales-ops', {
        headers: { 'x-action': 'resolve-category' },
        body: {
          sale_ids: item.sale_ids,
          category: selectedCat,
          is_admission: isAdmission,
          keyword1,
          keyword2
        }
      })
    } catch (err) {
      flash(err.message || err, 'error'); return
    }

    logAction(userEmail, 'category_resolved', { details: `Queue resolved: "${item.course_name}" → "${selectedCat}"` }, 'DATA')

    flash(`${item.count} row${item.count !== 1 ? 's' : ''} resolved for "${item.course_name}"`)
    invalidateSalesData()
    setResolving(r => { const n = { ...r }; delete n[item.id]; return n })
    load()
  }

  const addNewCatAndResolve = async (item) => {
    const form    = newCatForm[item.id] || {}
    const catName = (form.name || '').trim()
    if (!catName) { flash('Enter a category name', 'error'); return }
    const catType     = form.type || 'Classroom'

    const segs = extractKeywordSuggestions(item.course_name)
    const keyword1 = segs[0] || null
    const keyword2 = segs[1] || null

    try {
      await invokeEdgeFunction('admin-sales-ops', {
        headers: { 'x-action': 'resolve-category' },
        body: {
          sale_ids: item.sale_ids,
          new_category_name: catName,
          new_category_type: catType,
          keyword1,
          keyword2
        }
      })
    } catch (err) {
      flash(err.message || err, 'error'); return
    }

    logAction(userEmail, 'category_resolved', { details: `Queue resolved: "${item.course_name}" → "${catName}"` }, 'DATA')

    flash(`${item.count} row${item.count !== 1 ? 's' : ''} resolved for "${item.course_name}"`)
    invalidateSalesData()
    setNewCatForm(f => { const n = { ...f }; delete n[item.id]; return n })
    setResolving(r => { const n = { ...r }; delete n[item.id]; return n })
    load()
  }

  const dismissItem = (item) => {
    setQueue(q => q.filter(x => x.id !== item.id))
  }

  const handleResolveClick = (item) => {
    const selectedCat = resolving[item.id]
    if (!selectedCat || selectedCat === '__new__') { flash('Select a category first', 'error'); return }
    const otherItems = queue.filter(q => q.id !== item.id)
    const matches = findSimilarCourses(item.course_name, otherItems)
    if (matches.length > 0) {
      setSimilarPopup({ item, resolvedCat: selectedCat, matches })
      setPopupChecked(matches.map(m => m.courseName))
    } else {
      resolveItem(item)
    }
  }

  const handlePopupApply = async () => {
    const { item, resolvedCat, matches } = similarPopup
    const isAdmission = classroomCats.includes(resolvedCat)
    const toApply = matches.filter(m => popupChecked.includes(m.courseName))
    setPopupApplying(true)
    try {
      for (const m of toApply) {
        const segs = extractKeywordSuggestions(m.courseName)
        const keyword1 = segs[0] || null
        const keyword2 = segs[1] || null
        await invokeEdgeFunction('admin-sales-ops', {
          headers: { 'x-action': 'resolve-category' },
          body: {
            sale_ids: m.sale_ids,
            category: resolvedCat,
            is_admission: isAdmission,
            keyword1,
            keyword2
          }
        })
        logAction(userEmail, 'category_resolved', { details: `Queue resolved: "${m.courseName}" → "${resolvedCat}"` }, 'DATA')
      }
    } catch (err) {
      flash(err.message || err, 'error')
    } finally {
      setPopupApplying(false)
    }
    setSimilarPopup(null)
    setPopupChecked([])
    resolveItem(item)
  }

  const handlePopupSkip = () => {
    const capturedItem = similarPopup.item
    setSimilarPopup(null)
    setPopupChecked([])
    resolveItem(capturedItem)
  }

  // Column resize handler
  const startResize = (colIdx, e) => {
    e.preventDefault()
    const startX = e.clientX
    const startW = colWidths[colIdx]
    const onMove = me => setColWidths(ws => ws.map((w, i) => i === colIdx ? Math.max(50, startW + me.clientX - startX) : w))
    const onUp   = () => { document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp) }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  }

  const STATUS_BADGE = {
    complete: 'bg-emerald-100 text-emerald-700',
    partial:  'bg-amber-100 text-amber-700',
    error:    'bg-red-100 text-red-700',
  }

  const COLS = ['Date', 'Student', 'Product', 'Course Name', 'Count', 'Map to Category', 'Action']

  const distinctPendingCount = queue.length
  const totalAffectedRows    = queue.reduce((sum, q) => sum + q.count, 0)

  if (loading) return (
    <div className="flex items-center justify-center py-24">
      <div className="text-center">
        <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-sm text-gray-500">Loading upload data…</p>
      </div>
    </div>
  )

  return (
    <div className="space-y-6">
      <Toast msg={toast.msg} type={toast.type} />

      {/* ── Category Review Queue ─────────────────────────────────────── */}
      <SectionCard
        title={distinctPendingCount > 0 ? `Category Review Queue (${distinctPendingCount} pending)` : 'Category Review Queue'}
        subtitle="Sales rows where category is still null. Resolving one course name updates all matching rows."
        action={
          <div className="flex items-center gap-2">
            <button
              onClick={async () => {
                try {
                  const result = await invokeEdgeFunction('admin-sales-ops', {
                    headers: { 'x-action': 'apply-rules' },
                    body: {}
                  })
                  flash(`Auto-applied rules: ${result.updated_count || 0} rows categorized`)
                  invalidateSalesData()
                  load()
                } catch (e) {
                  flash(e.message || 'Failed to apply rules', 'error')
                }
              }}
              className="text-xs font-semibold bg-emerald-600 text-white px-4 py-2 rounded-lg hover:bg-emerald-700 transition-colors"
            >
              🔄 Apply Rules to Unresolved
            </button>
            <button onClick={load} className="text-xs text-gray-500 border border-gray-200 px-3 py-1.5 rounded-lg hover:bg-gray-50 transition-colors">
              ↻ Refresh
            </button>
          </div>
        }
      >
        {queue.length === 0 ? (
          <div className="text-center py-10">
            <p className="text-4xl mb-2">✅</p>
            <p className="text-sm font-semibold text-gray-700">All categories resolved</p>
            <p className="text-xs text-gray-400 mt-1">No pending items — upload data is fully mapped</p>
          </div>
        ) : (
          <>
            <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-2.5 mb-4">
              <p className="text-xs text-amber-800 font-semibold">
                ⚠️ {totalAffectedRows} sale{totalAffectedRows !== 1 ? 's' : ''} across {distinctPendingCount} course name{distinctPendingCount !== 1 ? 's' : ''} need category assignment.
                Revenue is in Supabase but <strong>category and is_admission are blank</strong> until resolved.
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
                        {/* Resize handle */}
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
                  {queue.map(item => {
                    const isNew = resolving[item.id] === '__new__'
                    const ncf   = newCatForm[item.id] || {}
                    return (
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
                              if (v !== '__new__') setNewCatForm(f => { const n = { ...f }; delete n[item.id]; return n })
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
                          {/* Inline new category form */}
                          {isNew && (
                            <div className="mt-1.5 space-y-1 bg-blue-50 border border-blue-200 rounded-lg p-2">
                              <input
                                placeholder="Category name"
                                value={ncf.name || ''}
                                onChange={e => setNewCatForm(f => ({ ...f, [item.id]: { ...ncf, name: e.target.value } }))}
                                className="w-full text-[10px] border border-gray-300 rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-blue-500"
                                autoFocus
                              />
                              <select
                                value={ncf.type || 'Classroom'}
                                onChange={e => setNewCatForm(f => ({ ...f, [item.id]: { ...ncf, type: e.target.value } }))}
                                className="w-full text-[10px] border border-gray-300 rounded px-2 py-1"
                              >
                                <option value="Classroom">Classroom (counts as admission)</option>
                                <option value="Non Classroom">Non Classroom</option>
                              </select>
                              <p className="text-[9px] text-blue-600">Product: <strong>{item.product}</strong> · will resolve all {item.count} row{item.count !== 1 ? 's' : ''} with this course name</p>
                              <button
                                onClick={() => addNewCatAndResolve(item)}
                                className="w-full text-[10px] bg-blue-600 hover:bg-blue-700 text-white py-1 rounded font-semibold transition-colors"
                              >
                                Add & Resolve All
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-3">
                          <div className="flex gap-1.5">
                            <button
                              onClick={() => handleResolveClick(item)}
                              disabled={!resolving[item.id] || isNew}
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
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </SectionCard>

      {/* ── Upload History ────────────────────────────────────────────── */}
      <SectionCard
        title="Upload History"
        subtitle="Last 20 data uploads from Google Sheets via Apps Script"
      >
        {uploads.length === 0 ? (
          <div className="text-center py-10">
            <p className="text-3xl mb-2">📭</p>
            <p className="text-sm font-semibold text-gray-700">No uploads yet</p>
            <p className="text-xs text-gray-400 mt-1">
              Run the Google Apps Script from your sheet to load FY 26-27 data.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50">
                  <th className="text-left py-2 px-3 text-gray-500 font-semibold">Uploaded At</th>
                  <th className="text-left py-2 px-3 text-gray-500 font-semibold">By</th>
                  <th className="text-left py-2 px-3 text-gray-500 font-semibold">FY</th>
                  <th className="text-right py-2 px-3 text-gray-500 font-semibold">Rows</th>
                  <th className="text-right py-2 px-3 text-gray-500 font-semibold">Inserted</th>
                  <th className="text-right py-2 px-3 text-gray-500 font-semibold">Skipped</th>
                  <th className="text-right py-2 px-3 text-gray-500 font-semibold">Issues</th>
                  <th className="text-left py-2 px-3 text-gray-500 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody>
                {uploads.map(u => (
                  <tr key={u.id} className="border-b border-gray-50 hover:bg-gray-50 transition-colors">
                    <td className="py-2 px-3 text-gray-600 whitespace-nowrap">
                      {new Date(u.uploaded_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td className="py-2 px-3 text-gray-600 max-w-[180px] truncate" title={u.uploaded_by}>{u.uploaded_by}</td>
                    <td className="py-2 px-3 text-gray-700 font-medium">{u.fy || '—'}</td>
                    <td className="py-2 px-3 text-right text-gray-800 font-semibold">{(u.row_count || 0).toLocaleString()}</td>
                    <td className="py-2 px-3 text-right text-emerald-700 font-semibold">{(u.inserted || 0).toLocaleString()}</td>
                    <td className="py-2 px-3 text-right text-gray-400">{(u.skipped || 0).toLocaleString()}</td>
                    <td className="py-2 px-3 text-right">
                      {(u.issues || 0) > 0
                        ? <span className="text-amber-600 font-semibold">{u.issues}</span>
                        : <span className="text-gray-300">—</span>}
                    </td>
                    <td className="py-2 px-3">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${STATUS_BADGE[u.status] || STATUS_BADGE.error}`}>
                        {u.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {/* ── Similarity popup ──────────────────────────────────────────── */}
      {similarPopup && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col">
            {/* Header */}
            <div className="px-6 py-4 border-b border-gray-100 flex-shrink-0">
              <h3 className="text-sm font-bold text-gray-900">Similar course names found</h3>
              <p className="text-xs text-gray-500 mt-0.5">
                Apply &ldquo;<strong>{similarPopup.resolvedCat}</strong>&rdquo; to these as well?
              </p>
            </div>

            {/* Checklist */}
            <div className="px-6 py-3 overflow-y-auto flex-1">
              <div className="flex justify-end mb-2">
                {popupChecked.length === similarPopup.matches.length ? (
                  <button onClick={() => setPopupChecked([])}
                    className="text-xs text-blue-600 hover:underline">
                    Deselect All
                  </button>
                ) : (
                  <button onClick={() => setPopupChecked(similarPopup.matches.map(m => m.courseName))}
                    className="text-xs text-blue-600 hover:underline">
                    Select All
                  </button>
                )}
              </div>
              <div className="space-y-1">
                {similarPopup.matches.map(match => (
                  <label key={match.courseName}
                    className="flex items-start gap-3 px-3 py-2.5 rounded-lg hover:bg-gray-50 cursor-pointer transition-colors">
                    <input
                      type="checkbox"
                      checked={popupChecked.includes(match.courseName)}
                      onChange={() => setPopupChecked(prev =>
                        prev.includes(match.courseName)
                          ? prev.filter(n => n !== match.courseName)
                          : [...prev, match.courseName]
                      )}
                      className="mt-0.5 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 flex-shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-medium text-gray-800"
                          title={match.courseName}>
                          {match.courseName.length > 60
                            ? match.courseName.slice(0, 60) + '…'
                            : match.courseName}
                        </span>
                        <span className="text-[10px] font-semibold bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded-full whitespace-nowrap flex-shrink-0">
                          {match.count} row{match.count !== 1 ? 's' : ''}
                        </span>
                      </div>
                      {match.shared?.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {match.shared.map(seg => (
                            <span key={seg}
                              className="text-[10px] bg-gray-200 text-gray-600 px-1.5 py-0.5 rounded">
                              {seg}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </label>
                ))}
              </div>
            </div>

            {/* Footer buttons */}
            <div className="px-6 py-4 border-t border-gray-100 flex gap-3 flex-shrink-0">
              <button
                onClick={handlePopupApply}
                disabled={popupChecked.length === 0 || popupApplying}
                className="flex-1 text-xs font-semibold bg-indigo-600 text-white py-2 rounded-xl hover:bg-indigo-700 disabled:opacity-40 transition-colors"
              >
                {popupApplying ? 'Applying…' : `Apply to Selected (${popupChecked.length})`}
              </button>
              <button
                onClick={handlePopupSkip}
                disabled={popupApplying}
                className="text-xs text-gray-600 border border-gray-200 px-4 py-2 rounded-xl hover:bg-gray-50 transition-colors font-medium disabled:opacity-40"
              >
                Skip, resolve only this one
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ════════════════════════════════════════════════════════════════
// SYSTEM LOGS TAB
// ════════════════════════════════════════════════════════════════
function SystemLogsTab() {
  const [systemLogs, setSystemLogs]   = useState([])
  const [logsLoading, setLogsLoading] = useState(false)
  const [actionFilter, setActionFilter]     = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [dateFilter, setDateFilter]         = useState('all')
  const [expanded, setExpanded]       = useState({})

  const fetchSystemLogs = async () => {
    setLogsLoading(true)
    const { data, error } = await supabase
      .from(TABLES.SYSTEM_LOGS)
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100)
    if (!error) setSystemLogs(data || [])
    setLogsLoading(false)
  }

  React.useEffect(() => { fetchSystemLogs() }, [])

  const fmtTs = ts => ts
    ? new Date(ts).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' })
    : '—'

  const actionBadge = (action) => {
    if (!action) return 'bg-gray-100 text-gray-500'
    if (action.startsWith('target_'))  return 'bg-blue-100 text-blue-700'
    if (action.startsWith('user_'))    return 'bg-purple-100 text-purple-700'
    if (action.startsWith('data_') || action === 'category_resolved' || action === 'sale_overridden')
      return 'bg-green-100 text-green-700'
    if (action.endsWith('_error'))     return 'bg-red-100 text-red-600'
    if (action === 'login' || action === 'logout') return 'bg-gray-100 text-gray-600'
    if (action.startsWith('reference_data_')) return 'bg-amber-100 text-amber-700'
    if (action === 'page_view' || action === 'page_leave') return 'bg-teal-100 text-teal-700'
    if (action === 'rules_auto_applied') return 'bg-emerald-100 text-emerald-700'
    return 'bg-gray-100 text-gray-500'
  }

  const categoryBadge = (cat) => {
    if (cat === 'SALE_REASSIGNMENT') return 'bg-orange-100 text-orange-700'
    if (cat === 'TARGET_UPDATE')     return 'bg-blue-100 text-blue-700'
    if (cat === 'USER_ACCESS')       return 'bg-purple-100 text-purple-700'
    if (cat === 'DATA_IMPORT')       return 'bg-green-100 text-green-700'
    if (cat === 'AUTH')              return 'bg-gray-100 text-gray-600'
    if (cat === 'ACTIVITY')          return 'bg-teal-100 text-teal-700'
    return 'bg-gray-100 text-gray-400'
  }

  const now = new Date()
  const filtered = systemLogs.filter(row => {
    if (actionFilter   && row.action_type !== actionFilter)   return false
    if (categoryFilter && row.category    !== categoryFilter) return false
    if (dateFilter !== 'all' && row.created_at) {
      const d = new Date(row.created_at)
      if (dateFilter === 'today' && d.toDateString() !== now.toDateString()) return false
      if (dateFilter === '7d'    && now - d > 7  * 86400000) return false
      if (dateFilter === '30d'   && now - d > 30 * 86400000) return false
    }
    return true
  })

  return (
    <div className="space-y-4">

      {/* Filter bar */}
      <div className="flex items-center gap-3 flex-wrap">
        <div>
          <label className="block text-[10px] font-semibold text-gray-500 uppercase tracking-wide mb-1">Category</label>
          <select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)} className={selectCls} style={{ width: 160 }}>
            <option value="">All Categories</option>
            <option value="SALE_REASSIGNMENT">Sale Reassignment</option>
            <option value="TARGET_UPDATE">Target Update</option>
            <option value="USER_ACCESS">User Access</option>
            <option value="DATA_IMPORT">Data Import</option>
            <option value="AUTH">Auth</option>
            <option value="ACTIVITY">Activity</option>
            <option value="GENERAL">General</option>
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-gray-500 uppercase tracking-wide mb-1">Action Type</label>
          <select value={actionFilter} onChange={e => setActionFilter(e.target.value)} className={selectCls} style={{ width: 180 }}>
            <option value="">All Actions</option>
            {Object.values(ACTION_TYPES).map(a => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-gray-500 uppercase tracking-wide mb-1">Date Range</label>
          <div className="flex border border-gray-200 rounded-lg overflow-hidden">
            {[['today','Today'],['7d','Last 7 days'],['30d','Last 30 days'],['all','All']].map(([val, lbl]) => (
              <button key={val} onClick={() => setDateFilter(val)}
                className={`px-2.5 py-1.5 text-xs font-medium transition-colors
                  ${dateFilter === val ? 'bg-gray-800 text-white' : 'text-gray-500 hover:bg-gray-50'}`}>
                {lbl}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-4">
          <button onClick={fetchSystemLogs} disabled={logsLoading}
            className="text-xs border border-gray-200 text-gray-500 hover:bg-gray-50 px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50">
            {logsLoading ? '↻ Loading…' : '↻ Refresh'}
          </button>
        </div>
      </div>

      {/* Table card */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-gray-800">System Logs</h3>
            <p className="text-xs text-gray-400 mt-0.5">User activity and admin actions across the platform</p>
          </div>
          <span className="text-xs text-gray-400">{filtered.length} record{filtered.length !== 1 ? 's' : ''}</span>
        </div>

        {logsLoading ? (
          <div className="py-12 text-center">
            <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
            <p className="text-xs text-gray-400">Loading system logs…</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-sm text-gray-400">No system activity logged yet.</p>
            <p className="text-xs text-gray-300 mt-1">Logs will appear here as users interact with the platform.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-gray-50 border-b border-gray-100">
                <tr>
                  <th className="text-left px-4 py-3 text-gray-500 font-semibold whitespace-nowrap">When</th>
                  <th className="text-left px-4 py-3 text-gray-500 font-semibold">User</th>
                  <th className="text-left px-4 py-3 text-gray-500 font-semibold">Action Type</th>
                  <th className="text-left px-4 py-3 text-gray-500 font-semibold">Category</th>
                  <th className="text-left px-4 py-3 text-gray-500 font-semibold">Page</th>
                  <th className="text-left px-4 py-3 text-gray-500 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {filtered.map(row => (
                  <tr key={row.id} className="hover:bg-gray-50/60 transition-colors">
                    <td className="px-4 py-2.5 text-gray-400 whitespace-nowrap">{fmtTs(row.created_at)}</td>
                    <td className="px-4 py-2.5 text-gray-600 max-w-[180px] truncate" title={row.user_email}>{row.user_email || '—'}</td>
                    <td className="px-4 py-2.5">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${actionBadge(row.action_type)}`}>
                        {row.action_type || '—'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${categoryBadge(row.category)}`}>
                        {row.category || 'GENERAL'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-gray-400 font-mono text-[11px]">{row.page_url || '—'}</td>
                    <td className="px-4 py-2.5">
                      {row.details && Object.keys(row.details).length > 0 ? (
                        <div>
                          <button
                            onClick={() => setExpanded(e => ({ ...e, [row.id]: !e[row.id] }))}
                            className="text-[10px] text-blue-600 hover:text-blue-800 border border-blue-100 hover:border-blue-300 px-2 py-0.5 rounded font-medium transition-colors">
                            {expanded[row.id] ? 'Hide' : 'View'}
                          </button>
                          {expanded[row.id] && (
                            <pre className="mt-1.5 bg-gray-50 rounded p-2 text-[10px] text-gray-600 whitespace-pre-wrap w-72 max-h-40 overflow-x-auto overflow-y-auto">
                              {JSON.stringify(row.details, null, 2)}
                            </pre>
                          )}
                        </div>
                      ) : (
                        <span className="text-gray-300">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

// ════════════════════════════════════════════════════════════════
// MAIN ADMIN PAGE
// ════════════════════════════════════════════════════════════════
export default function AdminPage() {
  const { user, isAdmin }         = useAuth()
  const config                    = useConfig()
  const [tab, setTab]             = useState(0)
  const [allCentres, setCentres]  = useState([])
  const [allProducts, setProducts] = useState([])
  const [allOnlineChannels, setOnlineChannels] = useState([])
  const [fyList, setFyList]       = useState([])
  const [loading, setLoading]     = useState(true)

  // Load centres, products, and FY list — each query is independent so one
  // failure does not prevent the others from loading.
  useEffect(() => {
    const load = async () => {
      // Centres — try with is_active filter first, fall back without if column missing
      const centresResult = await supabase.from('centres').select('name').eq('is_active', true).order('name')
      if (centresResult.error) {
        // Retry without the is_active filter (column may not exist in this DB)
        const fallback = await supabase.from('centres').select('name').order('name')
        setCentres((fallback.data || []).map(c => c.name))
        if (fallback.error) console.error('centres load failed:', fallback.error.message)
      } else {
        setCentres((centresResult.data || []).map(c => c.name))
      }

      // Products (for target management)
      const prodResult = await supabase.from('products').select('product_name').eq('is_active', true).order('product_name')
      if (prodResult.error || !prodResult.data?.length) {
        const fallback = await supabase.from('products').select('*').order('product_name')
        const rows = fallback.data || []
        setProducts(rows.map(r => r.product_name || r.name || '').filter(Boolean))
      } else {
        setProducts((prodResult.data || []).map(p => p.product_name))
      }

      // Online teams — fetched from online_teams table
      const onlineTeamsResult = await supabase
        .from('online_teams')
        .select('id, name')
        .eq('is_active', true)
        .order('name')
      if (onlineTeamsResult.error || !onlineTeamsResult.data?.length) {
        // Retry without is_active filter (column may not exist)
        const fallback = await supabase.from('online_teams').select('id, name').order('name')
        setOnlineChannels((fallback.data || []).map(r => r.name).filter(Boolean))
        if (fallback.error) console.error('online_teams load failed:', fallback.error.message)
      } else {
        setOnlineChannels((onlineTeamsResult.data || []).map(r => r.name).filter(Boolean))
      }

      // Financial years — table may not exist yet; show hardcoded fallback
      const fyResult = await supabase.from('financial_years').select('fy').order('fy', { ascending: false })
      if (fyResult.error) {
        console.warn('financial_years table not found — using default list')
        setFyList(['FY 26 - 27', 'FY 25 - 26', 'FY 24 - 25'])
      } else {
        // Normalize to "FY 25 - 26" format (spaces around dash) to match targets table storage
        const normFy = raw => {
          if (!raw) return ''
          const s = raw.startsWith('FY ') ? raw : `FY ${raw}`
          return s.replace(/(\d)\s*-\s*(\d)/g, '$1 - $2')
        }
        const list = (fyResult.data || []).map(r => normFy(r.fy)).filter(Boolean)
        setFyList(list.length ? list : ['FY 26 - 27', 'FY 25 - 26', 'FY 24 - 25'])
      }

      setLoading(false)
    }
    load()
  }, [])

  const TABS = [
    { label: 'User Management',   icon: '👥' },
    { label: 'Target Management', icon: '🎯' },
    { label: 'Change Log',        icon: '📋' },
    { label: 'Reference Data',    icon: '🗂️' },
    { label: 'Data Uploads',      icon: '📤' },
    { label: 'System Logs',        icon: '🪵' },
    { label: 'Sale Reassignment',  icon: '🔀' },
    { label: 'Admission Details',  icon: '📝' },
    { label: 'EMI Sync',           icon: '💳' },
    { label: 'Exception Resolver', icon: '⚡' },
  ]

  return (
    <div className="min-h-screen bg-slate-50">

      {/* Admin header */}
      <div className="bg-white border-b border-gray-100 px-4 md:px-6 py-3 md:py-4 sticky top-0 z-20 shadow-sm">
        <div className="max-w-screen-xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-base md:text-lg font-bold text-gray-900">Admin Panel</h1>
            <p className="text-xs text-gray-400 mt-0.5">
              Logged in as <strong className="text-gray-700">{user?.email}</strong>
              <span className="ml-2 text-[10px] font-bold bg-purple-100 text-purple-700 px-2 py-0.5 rounded-full">admin</span>
              {loading && <span className="ml-2 text-amber-500">· Loading…</span>}
            </p>
          </div>
        </div>
      </div>

      {/* ── Mobile: horizontal scrolling tab strip ── */}
      <div className="md:hidden bg-white border-b border-gray-100 px-2 py-1 flex gap-1 overflow-x-auto sticky top-[53px] z-10 shadow-sm">
        {TABS.map((t, i) => (
          <button key={i} onClick={() => setTab(i)}
            className={`flex-shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap
              ${tab === i ? 'bg-blue-600 text-white' : 'text-gray-500 hover:bg-gray-100'}`}>
            <span>{t.icon}</span>
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* Body: vertical sidebar + content — sidebar hidden on mobile */}
      <div className="max-w-screen-xl mx-auto px-3 md:px-6 py-4 md:py-6 flex gap-6 items-start">

        {/* ── Vertical sidebar — desktop only ── */}
        <nav className="hidden md:block w-52 flex-shrink-0 bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden sticky top-20">
          {TABS.map((t, i) => (
            <button key={i} onClick={() => setTab(i)}
              className={`w-full flex items-center gap-3 px-4 py-3.5 text-sm font-semibold border-l-4 transition-colors text-left
                ${tab === i
                  ? 'border-blue-600 bg-blue-50/60 text-blue-700'
                  : 'border-transparent text-gray-600 hover:bg-gray-50 hover:text-gray-800'}`}>
              <span className="text-base w-5 text-center">{t.icon}</span>
              <span>{t.label}</span>
            </button>
          ))}
        </nav>

        {/* ── Main content ── */}
        <div className="flex-1 min-w-0 overflow-x-hidden">
          {loading ? (
            <div className="flex items-center justify-center py-24">
              <div className="text-center">
                <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                <p className="text-sm text-gray-500">Loading…</p>
              </div>
            </div>
          ) : (
            <>
              {tab === 0 && <UserManagement allOfflineCentres={allCentres} allOnlineChannels={allOnlineChannels} />}
              {tab === 1 && <TargetManagement allCentres={allCentres} allProducts={allProducts} user={user} fyList={fyList} isAdmin={isAdmin} />}
              {tab === 2 && <ChangeLogTab fyList={fyList} />}
              {tab === 3 && (
                <ReferenceDataSection
                  allCentres={allCentres}
                  allOnlineChannels={allOnlineChannels}
                  userEmail={user?.email}
                  onDataChanged={() => { config.reload?.(); invalidateSalesData(); }}
                />
              )}
              {tab === 4 && <DataUploadsTab userEmail={user?.email} />}
              {tab === 5 && <SystemLogsTab />}
              {tab === 6 && <SaleReassignment fyList={fyList} userEmail={user?.email} />}
              {tab === 7 && <AdmissionDetailsTab />}
              {tab === 8 && <EmiSyncTab supabase={supabase} />}
              {tab === 9 && <ExceptionResolverTab userEmail={user?.email} />}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
