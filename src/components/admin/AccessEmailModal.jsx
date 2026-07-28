import React, { useState } from 'react'
import { sendAccessEmail } from '../../services/emailService'

/**
 * AccessEmailModal component.
 * Prompts the user to send an automated access email to a newly created user or skip it.
 *
 * Props:
 * @param {object} user - Newly created user's data payload.
 * @param {function} onClose - Closes the modal.
 * @param {function} onSent - Success callback handling outcome of sendAccessEmail.
 * @param {object} msalInstance - Active MSAL PublicClientApplication instance.
 * @param {object} account - Active user account for token retrieval.
 */
export default function AccessEmailModal({ user, onClose, onSent, msalInstance, account }) {
  const [extraCc, setExtraCc] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState(null)

  const handleSend = async () => {
    setError(null)
    setSending(true)

    const payload = {
      toEmail: user.email,
      toName: user.full_name,
      role: user.role,
      centresUnrestricted: user.centresUnrestricted,
      assignedCentres: user.assignedCentres,
      teamsUnrestricted: user.teamsUnrestricted,
      assignedTeams: user.assignedTeams,
      assignedPages: user.assignedPages,
      extraCc: extraCc.trim() || null
    }

    const result = await sendAccessEmail(msalInstance, account, payload)
    setSending(false)
    if (result.success) {
      onSent(result)
      onClose()
    } else {
      setError(result.error || 'Failed to send email.')
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-sm w-full">
        <p className="text-base font-bold text-gray-900 mb-2">Send access email to {user.full_name}?</p>
        <p className="text-sm text-gray-500 mb-4">
          This will send a welcome email to <strong className="text-gray-800">{user.email}</strong> detailing their access credentials and roles.
        </p>

        <div className="mb-5">
          <label className="block text-xs font-semibold text-gray-600 mb-1">
            Add a Relationship Manager to CC (optional)
          </label>
          <input
            type="email"
            value={extraCc}
            onChange={(e) => setExtraCc(e.target.value)}
            disabled={sending}
            placeholder="rm@example.com"
            className="w-full text-xs border border-gray-200 bg-white rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 hover:border-gray-300 transition-colors"
          />
        </div>

        {error && (
          <div className="mb-4 text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg p-2.5">
            <strong>Error:</strong> {error}
          </div>
        )}

        <div className="flex gap-3">
          <button
            onClick={handleSend}
            disabled={sending}
            className="flex-1 text-sm bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white py-2 rounded-lg font-semibold transition-colors"
          >
            {sending ? 'Sending…' : 'Send Email'}
          </button>
          <button
            onClick={onClose}
            disabled={sending}
            className="flex-1 text-sm border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-50 py-2 rounded-lg font-medium transition-colors"
          >
            Skip
          </button>
        </div>
      </div>
    </div>
  )
}
