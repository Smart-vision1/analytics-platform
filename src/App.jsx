import React from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useIsAuthenticated } from '@azure/msal-react'
import { AuthProvider, useAuth } from './hooks/useAuth'
import { ConfigProvider } from './context/ConfigContext'
import Layout from './components/Layout'
import LoginPage from './pages/LoginPage'
import DashboardPage from './pages/DashboardPage'
import AdminPage from './pages/AdminPage'
import DailyMonitorPage from './pages/DailyMonitorPage'
import AnalysisPage from './pages/AnalysisPage'
import OnlineTeamPage from './pages/OnlineTeamPage'
import DataDiagnostic from './pages/DataDiagnostic'
// import PlaygroundPage from './pages/PlaygroundPage' // TODO: uncomment when playground is ready

function AuthGate({ children }) {
  const isAuthenticated = useIsAuthenticated()
  const { loading, error, isAllowed, user } = useAuth()
  if (!isAuthenticated) return <Navigate to="/login" replace />
  if (loading) return <FullPageSpinner message="Verifying access…" />
  if (error)   return <ErrorPage message={error} />
  if (!isAllowed) return <DeniedPage user={user} />
  return children
}

function AdminGate({ children }) {
  const { isAdmin, loading } = useAuth()
  if (loading) return <FullPageSpinner message="Checking permissions…" />
  if (!isAdmin) return <Navigate to="/" replace />
  return children
}

// Redirects to "/" if the user has explicit page restrictions that exclude this path
function PageGate({ path, children }) {
  const { allowedPages, isAdmin, loading } = useAuth()
  if (loading) return <FullPageSpinner message="Checking permissions…" />
  // Admin and users with no page restrictions see everything
  if (isAdmin || allowedPages.length === 0) return children
  if (!allowedPages.includes(path)) return <Navigate to="/" replace />
  return children
}

function FullPageSpinner({ message = 'Loading…' }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50">
      <div className="text-center">
        <div className="w-10 h-10 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        <p className="text-sm text-gray-500 font-medium">{message}</p>
      </div>
    </div>
  )
}

function DeniedPage({ user }) {
  const { logout } = useAuth()
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50">
      <div className="text-center max-w-sm">
        <p className="text-5xl mb-5">🚫</p>
        <h2 className="text-xl font-bold text-gray-900 mb-2">Access Denied</h2>
        <p className="text-gray-500 text-sm mb-1">
          {user?.email ? <><strong>{user.email}</strong> is not authorised.</> : 'Your account does not have access.'}
        </p>
        <p className="text-gray-400 text-xs mt-3 mb-6">Contact your administrator.</p>
        <button onClick={logout} className="px-4 py-2 bg-blue-600 text-white text-sm rounded hover:bg-blue-700">Go to Login</button>
      </div>
    </div>
  )
}

function ErrorPage({ message }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50">
      <div className="text-center max-w-sm">
        <p className="text-5xl mb-5">⚠️</p>
        <h2 className="text-xl font-bold text-gray-900 mb-2">Access Check Failed</h2>
        <p className="text-gray-500 text-sm">{message}</p>
        <button onClick={() => window.location.reload()} className="mt-4 text-xs text-blue-600 hover:underline">Retry</button>
      </div>
    </div>
  )
}

export default function App() {
  const isAuthenticated = useIsAuthenticated()
  return (
    <ConfigProvider>
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={isAuthenticated ? <Navigate to="/" replace /> : <LoginPage />} />
          <Route path="/" element={<AuthGate><Layout /></AuthGate>}>
            <Route index element={<PageGate path="/"><DashboardPage /></PageGate>} />
            <Route path="daily-monitor" element={<PageGate path="/daily-monitor"><DailyMonitorPage /></PageGate>} />
            <Route path="analysis" element={<PageGate path="/analysis"><AnalysisPage /></PageGate>} />
            <Route path="online-team" element={<PageGate path="/online-team"><OnlineTeamPage /></PageGate>} />
            {/* <Route path="playground" element={<PageGate path="/playground"><PlaygroundPage /></PageGate>} /> */}
            <Route path="admin" element={<AdminGate><AdminPage /></AdminGate>} />
            <Route path="diagnostic" element={<AdminGate><DataDiagnostic /></AdminGate>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
    </ConfigProvider>
  )
}
