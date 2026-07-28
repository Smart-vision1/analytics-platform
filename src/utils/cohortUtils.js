/**
 * cohortUtils.js
 * ──────────────
 * Cohort/batch classification engine.
 *
 * LE:  Achievers = 2-Year | Warriors + Fighters = 1-Year | others = Crash Course / Other
 * IPM: Derived from exam_year + purchase month (per IPM Definition schedule)
 * CAT: category name maps to cohort label
 * CUET: single cohort
 */

// ── EARLY months in a FY (Apr→Sep) vs LATE months (Oct→Mar) ──────────────
const EARLY_MONTHS = new Set(['Apr','May','Jun','Jul','Aug','Sep'])

/**
 * IPM Definition Engine
 * Given examYear (e.g. "2026") and monthLabel (e.g. "Apr")
 * Returns: '2-Year' | '1-Year' | 'Crash Course' | 'Unknown'
 */
export function getIPMType(examYear, monthLabel) {
  const yr = parseInt(examYear)
  if (!yr || yr < 2024) return 'Unknown'
  const early = EARLY_MONTHS.has(monthLabel)
  if (yr <= 2024) return 'Crash Course'
  if (yr === 2025) return early ? '1-Year' : 'Crash Course'
  if (yr === 2026) return early ? '2-Year' : '1-Year'
  if (yr >= 2027) return '2-Year'
  return 'Unknown'
}

/**
 * Get cohort display label for a sales row
 * Returns: { group, type, label, color, bgColor }
 */
export function getCohortInfo(row) {
  const cat = (row.category || '').trim()
  const prod = (row.product || '').toLowerCase()
  const catL = cat.toLowerCase()

  // ── Product A ────────────────────────────────────────────────────────
  if (prod.includes('legal edge') || prod === 'le') {
    if (catL === 'achievers')
      return { group:'LE', type:'2-Year', label:'Achievers (2yr)', color:'#2563eb', bg:'bg-blue-50 text-blue-700' }
    if (catL === 'warriors')
      return { group:'LE', type:'1-Year', label:'Warriors (1yr)', color:'#7c3aed', bg:'bg-purple-50 text-purple-700' }
    if (catL === 'fighters')
      return { group:'LE', type:'1-Year', label:'Fighters (1yr)', color:'#9333ea', bg:'bg-purple-50 text-purple-600' }
    if (catL === 'olets')
      return { group:'LE', type:'1-Year', label:'Olets (1yr)', color:'#0891b2', bg:'bg-cyan-50 text-cyan-700' }
    if (catL === '3 year llb')
      return { group:'LE', type:'3-Year', label:'3 Year LLB', color:'#0d9488', bg:'bg-teal-50 text-teal-700' }
    if (catL === 'sureshot & fast' || catL === 'crash course')
      return { group:'LE', type:'Crash Course', label:'LE Crash Course', color:'#ea580c', bg:'bg-orange-50 text-orange-700' }
    return { group:'LE', type:'Other', label: cat || 'LE Other', color:'#6b7280', bg:'bg-gray-50 text-gray-600' }
  }

  // ── Product B ────────────────────────────────────────────────────────────
  if (prod.includes('ipm') || prod.includes('sg-ipm') || prod.includes('sg ipm')) {
    const ipmType = getIPMType(row.examYear, row.monthLabel)
    if (ipmType === '2-Year') return { group:'IPM', type:'2-Year', label:'IPM 2yr', color:'#7c3aed', bg:'bg-purple-50 text-purple-700' }
    if (ipmType === '1-Year') return { group:'IPM', type:'1-Year', label:'IPM 1yr', color:'#8b5cf6', bg:'bg-violet-50 text-violet-700' }
    if (ipmType === 'Crash Course') return { group:'IPM', type:'Crash Course', label:'IPM CC', color:'#d97706', bg:'bg-amber-50 text-amber-700' }
    // Fallback: use category name
    if (catL.includes('2 yr') || catL.includes('2yr')) return { group:'IPM', type:'2-Year', label:'IPM 2yr', color:'#7c3aed', bg:'bg-purple-50 text-purple-700' }
    if (catL.includes('1 yr') || catL.includes('1yr') || catL.includes('1 year')) return { group:'IPM', type:'1-Year', label:'IPM 1yr', color:'#8b5cf6', bg:'bg-violet-50 text-violet-700' }
    if (catL.includes('crash')) return { group:'IPM', type:'Crash Course', label:'IPM CC', color:'#d97706', bg:'bg-amber-50 text-amber-700' }
    return { group:'IPM', type:'Other', label: cat || 'IPM Other', color:'#6b7280', bg:'bg-gray-50 text-gray-600' }
  }

  // ── Product D ────────────────────────────────────────────────────────────
  if (prod.includes('cat') || prod.includes('sg-cat') || prod.includes('sg cat')) {
    if (catL.includes('crash')) return { group:'CAT', type:'Crash Course', label:'CAT CC', color:'#d97706', bg:'bg-amber-50 text-amber-700' }
    if (catL === 'cat-a' || catL === 'cat a') return { group:'CAT', type:'Regular', label:'CAT-A', color:'#0891b2', bg:'bg-cyan-50 text-cyan-700' }
    if (catL === 'cat-b' || catL === 'cat b') return { group:'CAT', type:'Regular', label:'CAT-B', color:'#0e7490', bg:'bg-cyan-50 text-cyan-800' }
    if (catL === 'cat-c' || catL === 'cat c') return { group:'CAT', type:'Regular', label:'CAT-C', color:'#155e75', bg:'bg-cyan-50 text-cyan-900' }
    return { group:'CAT', type:'Other', label: cat || 'CAT Other', color:'#6b7280', bg:'bg-gray-50 text-gray-600' }
  }

  // ── Product C ───────────────────────────────────────────────────────────
  if (prod.includes('cuet') || prod.includes('sg-cuet') || prod.includes('sg cuet')) {
    return { group:'CUET', type:'Regular', label: cat || 'CUET', color:'#0891b2', bg:'bg-cyan-50 text-cyan-700' }
  }

  // ── Fallback ──────────────────────────────────────────────────────────
  return { group:'Other', type:'Other', label: cat || 'Other', color:'#6b7280', bg:'bg-gray-50 text-gray-600' }
}

/**
 * Group rows by cohort and aggregate revenue + admissions
 * Returns sorted array of cohort summaries
 */
export function aggregateByCohort(rows, classroomCats = new Set()) {
  const map = {}
  rows.forEach(r => {
    const info = getCohortInfo(r)
    const key = info.label
    if (!map[key]) map[key] = { ...info, revenue:0, admissions:0, count:0, prevRevenue:0, prevAdmissions:0 }
    map[key].revenue += r.revenue
    map[key].count   += r.count
    if (classroomCats.has((r.category||'').trim().toLowerCase())) map[key].admissions += r.count
  })
  // Sort by group order then revenue
  const groupOrder = { LE:0, IPM:1, CAT:2, CUET:3, Other:4 }
  return Object.values(map).sort((a,b) => {
    const gd = (groupOrder[a.group]??9) - (groupOrder[b.group]??9)
    if (gd !== 0) return gd
    return b.revenue - a.revenue
  })
}

// Programme type summary (for KPI cards)
export function getProgrammeTypeSplit(rows) {
  const split = { '2-Year':{ revenue:0, count:0 }, '1-Year':{ revenue:0, count:0 }, 'Crash Course':{ revenue:0, count:0 }, 'Other':{ revenue:0, count:0 } }
  rows.forEach(r => {
    const { type } = getCohortInfo(r)
    const key = ['2-Year','1-Year','Crash Course'].includes(type) ? type : 'Other'
    split[key].revenue += r.revenue
    split[key].count   += r.count
  })
  return split
}
