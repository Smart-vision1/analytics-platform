import React, { useState, useEffect, useCallback, useRef } from 'react'
import { supabase, invokeEdgeFunction } from '../../services/supabaseClient'
import { logAction } from '../../utils/logger'
import { Toast, Label, Field, Err, SectionCard, inputCls, MultiCheckList } from './AdminFormUI'

/**
 * Custom City Groups CRUD Management component.
 * Manages groupings of centers for regional calculations.
 * Uses real deletion and delete-then-insert updates.
 *
 * Props:
 * @param {Array<string>} allCentres - List of offline center names.
 * @param {string} userEmail - Email of active admin.
 */
export default function CityGroupsCrud({ allCentres = [], userEmail, afterSaveExtra }) {
  const [groupedGroups, setGroupedGroups] = useState({})
  const [loading, setLoading] = useState(true)
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editGroupName, setEditGroupName] = useState(null) // null for new, string for original group_name when editing
  const [groupName, setGroupName] = useState('')
  const [selectedCentres, setSelectedCentres] = useState([])
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState(null) // group name to delete
  const [toast, setToast] = useState({ msg: '', type: 'success' })
  const formRef = useRef(null)

  const flash = (msg, type = 'success') => {
    setToast({ msg, type })
    setTimeout(() => setToast({ msg: '', type: 'success' }), 3500)
  }

  const loadData = useCallback(async () => {
    setLoading(true)
    const { data, error } = await supabase
      .from('city_groups')
      .select('*')
      .order('group_name')

    if (error) {
      flash(`Failed to load city groups: ${error.message}`, 'error')
    } else {
      // Group client-side: { groupName: [centreName, ...] }
      const grouped = {}
      ;(data || []).forEach(row => {
        if (!grouped[row.group_name]) {
          grouped[row.group_name] = []
        }
        if (row.centre_name) {
          grouped[row.group_name].push(row.centre_name)
        }
      })
      setGroupedGroups(grouped)
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  const openNew = () => {
    setGroupName('')
    setSelectedCentres([])
    setErrors({})
    setEditGroupName(null)
    setIsFormOpen(true)
  }

  const openEdit = (gName, centresList) => {
    setGroupName(gName)
    setSelectedCentres(centresList || [])
    setErrors({})
    setEditGroupName(gName)
    setIsFormOpen(true)
    setTimeout(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }

  const handleCancel = () => {
    setIsFormOpen(false)
    setErrors({})
  }

  const validate = () => {
    const e = {}
    if (!groupName.trim()) {
      e.groupName = 'Group Name is required'
    }
    if (selectedCentres.length === 0) {
      e.centres = 'Select at least one centre'
    }
    return e
  }

  const handleSave = async () => {
    const e = validate()
    if (Object.keys(e).length) {
      setErrors(e)
      return
    }
    setSaving(true)

    const trimmedName = groupName.trim()

    try {
      await invokeEdgeFunction('admin-reference-data?table=city_groups', {
        method: 'POST',
        body: {
          group_name: trimmedName,
          centre_names: selectedCentres,
          edit_group_name: editGroupName || undefined
        }
      })

      flash(editGroupName ? 'Successfully updated group' : 'Successfully added group')
      setIsFormOpen(false)
      loadData()
      afterSaveExtra?.()
    } catch (err) {
      flash(err.message || 'An unexpected error occurred', 'error')
    }
    setSaving(false)
  }

  const handleDelete = async (gName) => {
    try {
      await invokeEdgeFunction('admin-reference-data?table=city_groups', {
        method: 'DELETE',
        body: { group_name: gName }
      })
      flash(`Deleted group "${gName}"`)
      setDeleteConfirm(null)
      loadData()
      afterSaveExtra?.()
    } catch (err) {
      flash(`Failed to delete group: ${err.message}`, 'error')
    }
  }

  return (
    <SectionCard
      title="City Groups"
      subtitle="Group centres for regional roll-up views — used in Daily Monitor"
      action={
        <button
          onClick={openNew}
          className="text-xs bg-blue-600 hover:bg-blue-700 text-white px-4 py-1.5 rounded-lg font-semibold transition-colors"
        >
          + Add Group
        </button>
      }
    >
      {/* Delete Confirmation Modal */}
      {deleteConfirm && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-sm w-full">
            <p className="text-base font-bold text-gray-900 mb-2">Delete group?</p>
            <p className="text-sm text-gray-500 mb-1">
              Delete group <strong className="text-gray-800">'{deleteConfirm.name}'</strong>?
            </p>
            <p className="text-xs text-gray-500 mb-5">
              This removes the grouping for {deleteConfirm.count} centre{deleteConfirm.count !== 1 ? 's' : ''} — the centres themselves are not affected, only how they're rolled up.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => handleDelete(deleteConfirm.name)}
                className="flex-1 text-sm bg-red-600 hover:bg-red-700 text-white py-2 rounded-lg font-semibold transition-colors"
              >
                Yes, Delete
              </button>
              <button
                onClick={() => setDeleteConfirm(null)}
                className="flex-1 text-sm border border-gray-200 text-gray-600 hover:bg-gray-50 py-2 rounded-lg font-medium transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Form */}
      {isFormOpen && (
        <div ref={formRef} className="mb-6 bg-blue-50 border border-blue-200 rounded-xl p-5">
          <p className="text-sm font-bold text-blue-800 mb-4">
            {editGroupName ? `Edit City Group` : `Add New City Group`}
          </p>

          <div className="space-y-4 mb-4">
            <Field className="max-w-md">
              <Label required>Group Name</Label>
              <input
                type="text"
                value={groupName}
                onChange={e => setGroupName(e.target.value)}
                placeholder="e.g. North Region, Madhya Pradesh"
                className={inputCls(errors.groupName)}
              />
              <Err msg={errors.groupName} />
            </Field>

            <Field>
              <Label required>Member Centres</Label>
              <div className="flex justify-end gap-3 mb-2">
                <button
                  type="button"
                  onClick={() => setSelectedCentres(allCentres)}
                  className="text-xs text-blue-600 hover:underline font-medium"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedCentres([])}
                  className="text-xs text-blue-600 hover:underline font-medium"
                >
                  Clear
                </button>
              </div>
              <MultiCheckList
                options={allCentres}
                selected={selectedCentres}
                onChange={setSelectedCentres}
              />
              <Err msg={errors.centres} />
            </Field>
          </div>

          <div className="flex gap-2">
            <button
              onClick={handleSave}
              disabled={saving}
              className="text-xs bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-5 py-2 rounded-lg font-semibold transition-colors"
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button
              onClick={handleCancel}
              className="text-xs text-gray-600 hover:bg-gray-100 px-4 py-2 rounded-lg font-medium border border-gray-200 transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Group List View */}
      {loading ? (
        <div className="py-10 text-center text-sm text-gray-400">Loading city groups…</div>
      ) : Object.keys(groupedGroups).length === 0 ? (
        <div className="py-10 text-center text-sm text-gray-400">No city groups yet</div>
      ) : (
        <div className="divide-y divide-gray-100 border border-gray-200 rounded-2xl overflow-hidden bg-white">
          {Object.entries(groupedGroups).map(([gName, centres]) => (
            <div key={gName} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-slate-50/50 transition-colors">
              <div>
                <h4 className="text-sm font-bold text-gray-800">{gName}</h4>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {centres.map(c => (
                    <span key={c} className="text-[10px] font-semibold bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full border border-blue-100">
                      {c}
                    </span>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => openEdit(gName, centres)}
                  className="text-[10px] text-blue-600 hover:text-blue-800 font-semibold border border-blue-100 hover:border-blue-300 px-2.5 py-1 rounded-lg transition-colors bg-white"
                >
                  Edit
                </button>
                <button
                  onClick={() => setDeleteConfirm({ name: gName, count: centres.length })}
                  className="text-[10px] text-red-500 hover:text-red-700 font-semibold border border-red-100 hover:border-red-300 px-2.5 py-1 rounded-lg transition-colors bg-white"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      <Toast msg={toast.msg} type={toast.type} />
    </SectionCard>
  )
}
