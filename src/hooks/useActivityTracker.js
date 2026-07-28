import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { logAction, ACTION_TYPES, LOG_CATEGORIES } from '../utils/logger'

const PAGE_NAMES = {
  '/':              'Dashboard',
  '/daily-monitor': 'Daily Monitor',
  '/analysis':      'Analysis',
  '/online-team':   'Online Team',
  '/admin':         'Admin Panel',
  '/diagnostic':    'Diagnostics',
}

export function useActivityTracker(user) {
  const location = useLocation()
  const enteredAt = useRef(null)
  const prevPath  = useRef(null)

  useEffect(() => {
    if (!user?.email) return

    const path = location.pathname
    const pageName = PAGE_NAMES[path] || path

    // Log leave for previous page
    if (prevPath.current && enteredAt.current) {
      const duration = Math.round((Date.now() - enteredAt.current) / 1000)
      const prevName = PAGE_NAMES[prevPath.current] || prevPath.current
      logAction(user.email, ACTION_TYPES.PAGE_LEAVE, {
        page: prevPath.current,
        page_name: prevName,
        duration_seconds: duration,
      }, LOG_CATEGORIES.ACTIVITY)
    }

    // Log view for new page
    logAction(user.email, ACTION_TYPES.PAGE_VIEW, {
      page: path,
      page_name: pageName,
    }, LOG_CATEGORIES.ACTIVITY)

    enteredAt.current = Date.now()
    prevPath.current  = path

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        const duration = Math.round((Date.now() - enteredAt.current) / 1000)
        logAction(user.email, ACTION_TYPES.PAGE_LEAVE, {
          page: path,
          page_name: pageName,
          duration_seconds: duration,
          exit: 'tab_hidden',
        }, LOG_CATEGORIES.ACTIVITY)
      } else if (document.visibilityState === 'visible') {
        enteredAt.current = Date.now()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [location.pathname, user?.email])
}
