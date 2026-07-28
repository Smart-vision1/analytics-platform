import React from 'react'
import { NavLink } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
// import { FlaskConical } from 'lucide-react' // TODO: uncomment when playground is ready

const NAV_MAIN = [
  { path: '/',              icon: '▦', label: 'Dashboard'     },
  { path: '/daily-monitor', icon: '⊙', label: 'Daily Monitor' },
  { path: '/analysis',      icon: '◎', label: 'Analysis'     },
  // { path: '/playground',    icon: <FlaskConical className="w-4 h-4 inline-block" />, label: 'Playground' }, // TODO: uncomment when ready
  { path: '/online-team',   icon: '🌐', label: 'Online Team'  },
  { path: '/ai',            icon: '✦', label: 'AI Assistant',  soon: true },
]

export default function Sidebar({ collapsed, setCollapsed, mobileOpen, setMobileOpen }) {
  const { user, isAdmin, allowedPages, logout } = useAuth()
  const initial = user?.full_name?.charAt(0) || '?'
  const name    = user?.full_name || 'User'
  const email   = user?.email || ''

  // Show all nav items for admin or users with no page restrictions;
  // otherwise show only explicitly allowed pages (+ soon items which have no real route)
  const visibleNav = NAV_MAIN.filter(item =>
    item.soon || isAdmin || allowedPages.length === 0 || allowedPages.includes(item.path)
  )

  return (
    <aside className={`
      fixed top-0 left-0 h-screen z-30 flex flex-col
      bg-slate-900 border-r border-slate-800/80
      transition-all duration-300 ease-in-out
      ${collapsed ? 'w-16' : 'w-56'}
      ${mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
    `} style={{ boxShadow: '4px 0 24px 0 rgb(0 0 0 / 0.12)' }}>

      {/* Brand */}
      <div className={`flex items-center border-b border-slate-800/80 flex-shrink-0
        ${collapsed ? 'justify-center py-4' : 'px-4 py-4 gap-3'}`}>
        {!collapsed ? (
          <>
            <div className="w-7 h-7 bg-blue-600 rounded-lg flex items-center justify-center text-white text-xs font-bold flex-shrink-0 shadow-lg shadow-blue-600/30">TR</div>
            <div className="min-w-0">
              <p className="text-white font-bold text-sm leading-tight">Analytics</p>
              <p className="text-slate-500 text-xs">Sales Intelligence</p>
            </div>
            {/* Close button — mobile only */}
            <button
              className="md:hidden ml-auto text-slate-400 hover:text-white text-xl leading-none flex-shrink-0"
              onClick={() => setMobileOpen(false)}
              aria-label="Close menu">
              ×
            </button>
          </>
        ) : (
          <div className="w-7 h-7 bg-blue-600 rounded-lg flex items-center justify-center text-white text-xs font-bold shadow-lg shadow-blue-600/30">TR</div>
        )}
      </div>

      {/* Collapse toggle — desktop only */}
      <button onClick={() => setCollapsed(c => !c)}
        className="hidden md:flex absolute -right-3 top-[18px] w-6 h-6 bg-slate-800 hover:bg-blue-600 border border-slate-700 hover:border-blue-500 rounded-full items-center justify-center text-slate-400 hover:text-white transition-all z-40"
        style={{ boxShadow: '0 2px 8px 0 rgb(0 0 0 / 0.25)' }}>
        <span className="text-xs" style={{ transform: collapsed ? 'scaleX(-1)' : 'none', display: 'inline-block' }}>‹</span>
      </button>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto overflow-x-hidden py-4 px-2 space-y-0.5">
        {!collapsed && <p className="text-slate-600 text-xs font-semibold px-2 mb-2 uppercase tracking-widest">Main</p>}
        {visibleNav.map(item => <NavItem key={item.path} {...item} collapsed={collapsed} />)}

        {/* Admin Section */}
        {isAdmin && (
          <>
            <div className={collapsed ? 'border-t border-slate-800 my-3' : 'mt-6'} />
            {!collapsed && <p className="text-slate-600 text-xs font-semibold px-2 mb-2 uppercase tracking-widest">Settings</p>}
            <NavItem path="/admin"      icon="⚙"  label="Admin Panel"  collapsed={collapsed} />
            <NavItem path="/diagnostic" icon="🩺" label="Diagnostics"  collapsed={collapsed} />
          </>
        )}
      </nav>

      {/* User */}
      <div className={`border-t border-slate-800/80 flex-shrink-0 ${collapsed ? 'px-2 py-3' : 'px-3 py-3'}`}>
        {collapsed ? (
          <div className="flex flex-col items-center gap-2">
            <div className="w-7 h-7 bg-blue-700 rounded-full flex items-center justify-center text-white text-xs font-bold" title={name}>{initial}</div>
            <button onClick={logout} className="text-slate-500 hover:text-red-400 text-sm transition-colors" title="Sign out">↪</button>
          </div>
        ) : (
          <div className="flex items-center gap-2.5 px-1">
            <div className="w-7 h-7 bg-blue-700 rounded-full flex items-center justify-center text-white text-xs font-bold flex-shrink-0">{initial}</div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <p className="text-white text-xs font-semibold truncate">{name}</p>
                {user?.role && (
                  <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full flex-shrink-0 ${
                    user.role === 'admin' ? 'bg-purple-500/30 text-purple-300' : 'bg-slate-700 text-slate-400'
                  }`}>{user.role}</span>
                )}
              </div>
              <p className="text-slate-500 text-xs truncate">{email}</p>
            </div>
            <button onClick={logout} title="Sign out" className="text-slate-500 hover:text-red-400 text-lg transition-colors flex-shrink-0">↪</button>
          </div>
        )}
      </div>
    </aside>
  )
}

function NavItem({ path, icon, label, soon, collapsed }) {
  if (soon) return (
    <div className={`flex items-center rounded-xl opacity-35 cursor-not-allowed
      ${collapsed ? 'justify-center p-2.5' : 'gap-3 px-3 py-2.5'} text-slate-500`}
      title={collapsed ? label : ''}>
      <span className="text-base flex-shrink-0">{icon}</span>
      {!collapsed && (
        <>
          <span className="text-sm font-medium flex-1">{label}</span>
          <span className="text-[10px] bg-slate-800 text-slate-500 px-1.5 py-0.5 rounded font-semibold">SOON</span>
        </>
      )}
    </div>
  )
  return (
    <NavLink to={path} end className={({ isActive }) =>
      `flex items-center rounded-xl transition-all cursor-pointer
       ${collapsed ? 'justify-center p-2.5' : 'gap-3 px-3 py-2.5'}
       ${isActive ? 'bg-blue-600 text-white shadow-md shadow-blue-600/20' : 'text-slate-400 hover:text-white hover:bg-slate-700/60'}`}>
      <span className="text-base flex-shrink-0" title={collapsed ? label : ''}>{icon}</span>
      {!collapsed && <span className="text-sm font-medium">{label}</span>}
    </NavLink>
  )
}
