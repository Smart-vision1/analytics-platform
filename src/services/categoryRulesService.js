import { supabase, invokeEdgeFunction } from './supabaseClient'

// Display FY ("FY 26 - 27") → stored FY ("26-27")
const fyToStored = fy => fy.replace('FY ', '').replace(/ - /g, '-').replace(/ /g, '')

/**
 * Paginated sales fetch for the Admission Details tab.
 * Returns { data, count } where count is the exact total matching the filters.
 */
export async function fetchAdmissionPage({
  fy, month, centres = [], onlineTeams = [], product, page, pageSize,
}) {
  const storedFY = fyToStored(fy)
  let query = supabase
    .from('sales')
    .select(
      'id, student_user_id, student_name, centre_name, online_team, ' +
      'attribution_type, product, category, course_name, revenue, sale_date',
      { count: 'exact' }
    )
    .eq('fy', storedFY)
    .eq('month_name', month)
    .eq('product', product)
    .order('sale_date', { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1)

  if (centres.length > 0 && onlineTeams.length > 0) {
    query = query.or(
      `centre_name.in.(${centres.map(c => `"${c}"`).join(',')}),online_team.in.(${onlineTeams.map(t => `"${t}"`).join(',')})`
    )
  } else if (centres.length > 0) {
    query = query.in('centre_name', centres)
  } else if (onlineTeams.length > 0) {
    query = query.in('online_team', onlineTeams)
  }

  const { data, count, error } = await query
  if (error) throw new Error(error.message)
  return { data: data || [], count: count || 0 }
}

/**
 * Update the category of a single sales row.
 */
export async function updateSaleCategory(saleId, newCategory) {
  await invokeEdgeFunction('admin-sales-ops', {
    method: 'POST',
    headers: { 'x-action': 'resolve-category' },
    body: { saleId, category: newCategory }
  })
}

/**
 * Create or update a course_category_rules entry.
 */
export async function upsertCategoryRule({ keyword1, keyword2, category, confirmedBy }) {
  await invokeEdgeFunction('admin-sales-ops', {
    method: 'POST',
    headers: { 'x-action': 'resolve-category' },
    body: { keyword1, keyword2, category, confirmedBy }
  })
}


/**
 * Returns the total number of rows in course_category_rules.
 */
export async function fetchRulesCount() {
  const { count, error } = await supabase
    .from('course_category_rules')
    .select('*', { count: 'exact', head: true })
  if (error) throw new Error(error.message)
  return count || 0
}

/**
 * Splits a course_name by "|" and returns up to 5 usable keyword segments.
 * Filters out: too short (<3), too long (>80), batch-date patterns, pure 4-digit years.
 */
export function extractKeywordSuggestions(courseName) {
  if (!courseName) return []
  
  const segments = []
  
  // Split by | first (primary delimiter)
  courseName.split('|').forEach(part => {
    const trimmed = part.trim()
    if (!trimmed) return
    
    // Add the full segment if useful
    if (trimmed.length >= 3 && trimmed.length <= 80) {
      segments.push(trimmed)
    }
    
    // Also extract meaningful sub-tokens:
    // Years (2024, 2025, 2026, 2027, 2028)
    const years = trimmed.match(/\b(20\d{2})\b/g)
    if (years) years.forEach(y => segments.push(y))
    
    // Duration patterns (1 Year, 2 Year, 3 Year)
    const durations = trimmed.match(/\d+\s*[Yy]ear/g)
    if (durations) durations.forEach(d => segments.push(d))
    
    // Known product identifiers
    const knownTokens = ['IPMAT', 'CUET', 'CAT', 'CLAT', 'OLET', 'BBA', 'LLB', 'IPM',
      'Test Series', 'Crash Course', 'Batch Type A', 'Offline', 'Online', 'Hybrid',
      'Weekdays', 'Weekend', 'Live Classroom', 'Fast Track', 'Batch Type B']
    knownTokens.forEach(token => {
      if (trimmed.toLowerCase().includes(token.toLowerCase())) {
        segments.push(token)
      }
    })
  })
  
  // Deduplicate, filter noise
  return [...new Set(segments)]
    .filter(s => 
      s.length >= 2 &&
      !/^batch\s+\d+$/i.test(s) &&
      !/^by\s/i.test(s) &&
      !/^\(.*\)$/.test(s)  // skip pure parenthetical like "(Ashgrove Center)"
    )
    .slice(0, 12)  // allow more chips since we have more tokens now
}
