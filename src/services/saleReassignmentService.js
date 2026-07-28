import { supabase, invokeEdgeFunction } from './supabaseClient'
import { ACTION_TYPES, LOG_CATEGORIES } from '../utils/logger'

// Convert AdminPage FY display format "FY 25 - 26" → stored format "25-26"
const fyToStored = fy => fy.replace('FY ', '').replace(/ - /g, '-').replace(/ /g, '')

/**
 * Search sales rows by FY + month + student_user_id.
 * Returns all matching rows (student may have multiple products same month).
 */
export async function searchSales(fy, month, studentUserId) {
  const storedFy = fyToStored(fy)
  const { data, error } = await supabase
    .from('sales')
    .select('id, student_user_id, student_name, centre_name, online_team, product, category, revenue, mode, fy, month_name, attribution_type')
    .eq('fy', storedFy)
    .eq('month_name', month)
    .eq('student_user_id', parseInt(studentUserId.trim(), 10))
    .order('id')

  if (error) throw new Error(error.message)
  return data || []
}

/**
 * Reassign a single sales row to a new POS.
 * Delegates to secure admin-sales-ops Edge Function.
 */
export async function reassignSale({
  saleId,
  posType,
  newPosValue,
  oldPosValue,
  oldCentreName,
  oldOnlineTeam,
  oldAttributionType,
  studentUserId,
  reason,
  changedBy
}) {
  await invokeEdgeFunction('admin-sales-ops', {
    method: 'POST',
    headers: { 'x-action': 'reassign' },
    body: {
      saleId,
      posType,
      newPosValue,
      oldPosValue,
      oldCentreName,
      oldOnlineTeam,
      oldAttributionType,
      studentUserId,
      reason,
      changedBy
    }
  })
}


/**
 * Fetch all online team names from online_teams table (for the reassign dropdown).
 */
export async function fetchOnlineTeamNames() {
  const { data, error } = await supabase
    .from('online_teams')
    .select('name')
    .eq('is_active', true)
    .order('name')
  if (error) throw new Error(error.message)
  return (data || []).map(r => r.name).filter(Boolean)
}

/**
 * Fetch all offline centre names from centres table (for the reassign dropdown).
 */
export async function fetchCentreNames() {
  const { data, error } = await supabase
    .from('centres')
    .select('name')
    .eq('is_active', true)
    .order('name')
  if (error) throw new Error(error.message)
  return (data || []).map(r => r.name).filter(Boolean)
}
