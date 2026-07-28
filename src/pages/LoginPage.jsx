import React, { useState } from 'react'
import { useMsal } from '@azure/msal-react'
import { loginRequest } from '../authConfig'

export default function LoginPage() {
  const { instance } = useMsal()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const handleLogin = async () => {
    setLoading(true)
    setError(null)
    try {
      await instance.loginPopup(loginRequest)
    } catch (e) {
      if (e.errorCode !== 'user_cancelled') {
        setError('Sign-in failed. Please try again.')
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        {/* Logo / Brand */}
        <div className="text-center mb-10">
          <div className="inline-flex items-center justify-center w-14 h-14 bg-blue-600 rounded-2xl mb-4">
            <span className="text-white text-2xl font-bold">TR</span>
          </div>
          <h1 className="text-white text-2xl font-bold">Sales Analytics</h1>
          <p className="text-slate-400 text-sm mt-1">Sales Intelligence Platform</p>
        </div>

        {/* Card */}
        <div className="bg-slate-800 rounded-2xl p-8 border border-slate-700">
          <h2 className="text-white font-semibold text-lg mb-1">Welcome back</h2>
          <p className="text-slate-400 text-sm mb-8">Sign in with your organisation account to continue</p>

          {error && (
            <div className="bg-red-900/30 border border-red-700 text-red-300 text-sm rounded-lg p-3 mb-5">
              {error}
            </div>
          )}

          <button
            onClick={handleLogin}
            disabled={loading}
            className="w-full flex items-center justify-center gap-3 bg-white hover:bg-gray-100 disabled:opacity-60 text-gray-800 font-medium py-3 px-4 rounded-xl transition-colors"
          >
            {loading ? (
              <div className="w-5 h-5 border-2 border-gray-400 border-t-transparent rounded-full animate-spin" />
            ) : (
              <MicrosoftIcon />
            )}
            {loading ? 'Signing in...' : 'Sign in with Microsoft'}
          </button>

          <p className="text-slate-500 text-xs text-center mt-6">
            Access restricted to @example.com accounts
          </p>
        </div>

        <p className="text-slate-600 text-xs text-center mt-6">
          © {new Date().getFullYear()} Internal use only.
        </p>
      </div>
    </div>
  )
}

function MicrosoftIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 21 21" fill="none">
      <rect x="1" y="1" width="9" height="9" fill="#f25022"/>
      <rect x="11" y="1" width="9" height="9" fill="#7fba00"/>
      <rect x="1" y="11" width="9" height="9" fill="#00a4ef"/>
      <rect x="11" y="11" width="9" height="9" fill="#ffb900"/>
    </svg>
  )
}
