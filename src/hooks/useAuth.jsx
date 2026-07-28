import React, { createContext, useContext, useState, useEffect, useCallback } from 'react'
import { useMsal, useIsAuthenticated } from '@azure/msal-react'
import { supabase } from '../services/supabaseClient'

const AuthContext = createContext({
  user: null,
  loading: true,
  error: null,
  isAdmin: false,
  isAllowed: false,
  allowedCentres: [],
  allowedProducts: [],
  allowedTeams: [],
  allowedPages: [],
  canSeeAll: false,
  centresUnrestricted: true,
  teamsUnrestricted: true,
  refresh: () => {},
  logout: () => {},
})

export function useAuth() {
  return useContext(AuthContext)
}

export function AuthProvider({ children }) {
  const isAuthenticated = useIsAuthenticated()
  const { accounts, instance } = useMsal()
  const account = accounts[0]

  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const logout = useCallback(() => {
    setUser(null)
    try { localStorage.clear() } catch(e) {}
    try { sessionStorage.clear() } catch(e) {}
    try {
      instance.logoutRedirect({
        postLogoutRedirectUri: window.location.origin + '/login'
      })
    } catch(e) {
      window.location.href = window.location.origin + '/login'
    }
  }, [instance])

  const fetchUser = useCallback(async () => {
    if (!isAuthenticated || !account) {
      setUser(null)
      setLoading(false)
      return
    }

    const email = (account.username || '').toLowerCase().trim()
    setLoading(true)
    setError(null)

    try {
      // Single query — select * so missing columns (e.g. assigned_pages not yet migrated)
      // don't cause a PostgREST 400 that would lock everyone out.
      const { data, error: userErr } = await supabase
        .from('app_users')
        .select('*')
        .eq('email', email)
        .single()

      if (userErr || !data) {
        setUser({ email, role: null, full_name: account.name, is_active: false, denied: true })
      } else if (!data.is_active) {
        setUser({ ...data, denied: true })
      } else {
        const isAdmin   = data.role === 'admin'
        const canSeeAll = isAdmin || data.role === 'executive'

        // Read explicit unrestricted flags from app_users.
        // Admins/executives always see everything regardless.
        const centresUnrestricted = isAdmin
          ? true
          : (data.centres_unrestricted !== false)  // null/undefined = true (safe default)
        const teamsUnrestricted = isAdmin
          ? true
          : (data.teams_unrestricted !== false)

        // Fetch centre and team access from normalized tables
        const [centreRes, teamRes] = await Promise.all([
          supabase.from('user_centre_access').select('centre_name').eq('user_email', email),
          supabase.from('user_team_access').select('team_name').eq('user_email', email),
        ])
        const allowedCentres = isAdmin ? [] : (centreRes.data || []).map(r => r.centre_name)
        const allowedTeams   = isAdmin ? [] : (teamRes.data   || []).map(r => r.team_name)
        // Pages: empty = all pages visible; non-empty = only listed pages
        const allowedPages   = isAdmin ? [] : (data.assigned_pages || [])

        setUser({
          ...data,
          denied: false,
          allowedCentres,
          allowedProducts: [],  // derived from POS assignment, not a separate field
          allowedTeams,
          allowedPages,
          isAdmin,
          canSeeAll,
          centresUnrestricted,
          teamsUnrestricted,
        })
      }
    } catch (err) {
      console.error('Auth check failed:', err)
      setError('Could not verify access. Please try again.')
      setUser(null)
    } finally {
      setLoading(false)
    }
  }, [isAuthenticated, account])

  useEffect(() => {
    fetchUser()
  }, [fetchUser])

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        error,
        isAdmin:         user?.role === 'admin' && !user?.denied,
        isAllowed:       !!user && !user?.denied,
        allowedCentres:  user?.allowedCentres  || [],
        allowedProducts: user?.allowedProducts || [],
        allowedTeams:    user?.allowedTeams    || [],
        allowedPages:    user?.allowedPages    || [],
        canSeeAll:            user?.canSeeAll            || false,
        centresUnrestricted:  user?.centresUnrestricted  ?? true,
        teamsUnrestricted:    user?.teamsUnrestricted    ?? true,
        refresh: fetchUser,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
