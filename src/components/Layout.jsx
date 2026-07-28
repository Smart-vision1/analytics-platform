import React, { useState, useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import Sidebar from './Sidebar'
import { useAuth } from '../hooks/useAuth'
import { useActivityTracker } from '../hooks/useActivityTracker'

const PAGE_TITLES = {
  '/':              { title: 'Sales Dashboard',     subtitle: 'Revenue & Performance Overview' },
  '/admin':         { title: 'Admin Panel',          subtitle: 'Targets, Users & Configuration' },
  '/daily-monitor': { title: 'Daily Monitor',        subtitle: 'Target Pacing · Revenue Tracking' },
  '/analysis':      { title: 'Deep Analysis',        subtitle: 'Year-on-Year · Product Trends · Centre Insights' },
  '/online-team':   { title: 'Online HO Team',       subtitle: 'PD → TL → Counsellor Performance' },
  '/diagnostic':    { title: 'System Diagnostics',   subtitle: 'Health checks · Pipeline · Data quality' },
  '/playground':    { title: 'Playground',           subtitle: 'Build Your Own Analysis' },
  '/ai':            { title: 'AI Assistant',         subtitle: 'Ask Anything About Your Data' },
}

export default function Layout() {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()
  const { user } = useAuth()
  useActivityTracker(user)
  const page = PAGE_TITLES[location.pathname] || PAGE_TITLES['/']

  // Close mobile drawer on route change
  useEffect(() => { setMobileOpen(false) }, [location.pathname])

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">
      {/* Mobile backdrop overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-20 md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <Sidebar
        collapsed={collapsed}
        setCollapsed={setCollapsed}
        mobileOpen={mobileOpen}
        setMobileOpen={setMobileOpen}
      />

      {/* Main content — on mobile takes full width; on md+ respects sidebar width */}
      <div className={`flex-1 flex flex-col overflow-hidden transition-all duration-300 ${collapsed ? 'md:ml-16' : 'md:ml-56'}`}>
        <header
          className="sticky top-0 z-10 bg-white border-b border-gray-100 px-4 md:px-6 flex items-center"
          style={{ minHeight: '54px', boxShadow: '0 1px 3px 0 rgb(0 0 0 / 0.04)' }}>
          {/* Hamburger — visible on mobile only */}
          <button
            className="md:hidden mr-3 w-8 h-8 flex items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 transition-colors flex-shrink-0"
            onClick={() => setMobileOpen(o => !o)}
            aria-label="Open menu">
            <span className="text-lg leading-none">☰</span>
          </button>

          <div className="flex-1 min-w-0 flex items-center gap-3">
            <div className="w-1 h-8 bg-blue-600 rounded-full flex-shrink-0 hidden md:block" />
            <div>
              <h1 className="text-[15px] font-bold text-gray-900 leading-tight">{page.title}</h1>
              <p className="text-xs text-gray-400 leading-tight hidden sm:block">{page.subtitle}</p>
            </div>
          </div>
          <div id="header-controls" className="flex items-center gap-2" />
        </header>
        <main className="flex-1 overflow-y-auto overflow-x-hidden">
          <Outlet context={{ collapsed }} />
        </main>
      </div>
    </div>
  )
}
