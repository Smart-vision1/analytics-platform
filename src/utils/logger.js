import { invokeEdgeFunction } from '../services/supabaseClient'
import { TABLES } from '../constants/dbConstants'

/**
 * Fire-and-forget system logger.
 * Never throws — failures are silently swallowed so they
 * never break the calling feature.
 */
export async function logAction(userEmail, actionType, details = {}, category = 'GENERAL') {
  try {
    await invokeEdgeFunction('system-log', {
      method: 'POST',
      body: {
        action_type: actionType,
        page_url:    window?.location?.pathname || null,
        details:     details,
        category:    category,
      }
    })
  } catch {
    // intentionally silent — logging must never break the app
  }
}


export const ACTION_TYPES = {
  // Admin actions
  TARGET_SAVED:      'target_saved',
  TARGET_DELETED:    'target_deleted',
  USER_CREATED:      'user_created',
  USER_UPDATED:      'user_updated',
  USER_DEACTIVATED:  'user_deactivated',
  // Data actions
  DATA_UPLOADED:     'data_uploaded',
  CATEGORY_RESOLVED: 'category_resolved',
  SALE_OVERRIDDEN:   'sale_overridden',
  RULES_AUTO_APPLIED: 'rules_auto_applied',
  // Sale reassignment
  SALE_REASSIGNED:   'sale_reassigned',
  // Reference data actions
  REFERENCE_DATA_CREATED:  'reference_data_created',
  REFERENCE_DATA_UPDATED:  'reference_data_updated',
  REFERENCE_DATA_TOGGLED:  'reference_data_toggled',
  REFERENCE_DATA_DELETED:  'reference_data_deleted',
  // Activity tracking
  PAGE_VIEW:               'page_view',
  PAGE_LEAVE:              'page_leave',
  // Auth actions
  LOGIN:             'login',
  LOGOUT:            'logout',
  // Errors
  FETCH_ERROR:       'fetch_error',
  SAVE_ERROR:        'save_error',
}

export const LOG_CATEGORIES = {
  SALE_REASSIGNMENT: 'SALE_REASSIGNMENT',
  TARGET_UPDATE:     'TARGET_UPDATE',
  USER_ACCESS:       'USER_ACCESS',
  DATA_IMPORT:       'DATA_IMPORT',
  AUTH:              'AUTH',
  GENERAL:           'GENERAL',
  ACTIVITY:          'ACTIVITY',
}
