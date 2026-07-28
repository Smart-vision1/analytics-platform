// ── Target Service v3 — 3-level hierarchy ─────────────────────────────────
// Structure:
// {
//   "FY 25 - 26": {
//     overall: { annual: 800000000, months: { Apr: 65000000, ... } },
//     centres: {
//       "Northgate": {
//         locked: false,
//         months: {
//           "Apr": {
//             products: { "Product A": 5500000, "Product B": 1800000, ... }
//           }
//         }
//       }
//     },
//     changeLog: [ { ts, type, month, centre, product, from, to, note, by } ]
//   }
// }

import { MONTHS as FY_MONTHS } from '../constants/dbConstants'

const KEY = 'tr_targets_v3'
const OLD_KEYS = ['tr_targets_v2', 'tr_targets_v1', 'tr_targets']
const PRODUCTS  = ['Product A','Product B','Product C','Product D']

const DEFAULT_TARGETS = {
  'FY 24 - 25': { overall: { annual: 0, months: {} }, centres: {}, changeLog: [] },
  'FY 25 - 26': { overall: { annual: 80e7, months: {} }, centres: {}, changeLog: [] },
  'FY 26 - 27': { overall: { annual: 120e7, months: {} }, centres: {}, changeLog: [] },
}

// ── Base read/write ────────────────────────────────────────────────────────
export function getAllTargets() {
  // Try current key first
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && Object.keys(parsed).length > 0) return parsed
    }
  } catch {}

  // Try to migrate from older keys
  for (const oldKey of OLD_KEYS) {
    try {
      const raw = localStorage.getItem(oldKey)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && Object.keys(parsed).length > 0) {
          // Migrate: save under new key
          localStorage.setItem(KEY, raw)
          console.log(`Migrated targets from ${oldKey} to ${KEY}`)
          return parsed
        }
      }
    } catch {}
  }

  return JSON.parse(JSON.stringify(DEFAULT_TARGETS))
}

export function saveTargets(data) {
  localStorage.setItem(KEY, JSON.stringify(data))
  return data
}

function ensure(all, fy, centre = null) {
  if (!all[fy]) all[fy] = { overall: { annual: 0, months: {} }, centres: {}, changeLog: [] }
  if (!all[fy].overall) all[fy].overall = { annual: 0, months: {} }
  if (!all[fy].changeLog) all[fy].changeLog = []
  if (centre) {
    if (!all[fy].centres[centre]) all[fy].centres[centre] = { locked: false, months: {} }
  }
}

function log(all, fy, entry) {
  if (!all[fy].changeLog) all[fy].changeLog = []
  all[fy].changeLog.unshift({ ts: new Date().toISOString(), ...entry })
  // Keep only last 100 entries
  all[fy].changeLog = all[fy].changeLog.slice(0, 100)
}

// ── Computed helpers ───────────────────────────────────────────────────────
export function getCentreMonthTotal(centreData, month) {
  const prods = centreData?.months?.[month]?.products || {}
  return Object.values(prods).reduce((s, v) => s + (parseFloat(v) || 0), 0)
}

export function getCentreAnnualTotal(centreData) {
  return FY_MONTHS.reduce((s, m) => s + getCentreMonthTotal(centreData, m), 0)
}

export function getAllCentresMonthTotal(fyData, month) {
  return Object.values(fyData?.centres || {}).reduce(
    (s, cd) => s + getCentreMonthTotal(cd, month), 0
  )
}

export function getOverallMonthlyAllocated(fyData) {
  return Object.values(fyData?.overall?.months || {}).reduce((s, v) => s + (v || 0), 0)
}

// ── Level 1: Overall targets ───────────────────────────────────────────────
export function setOverallAnnual(fy, value) {
  const all = getAllTargets(); ensure(all, fy)
  const prev = all[fy].overall.annual
  all[fy].overall.annual = parseFloat(value) || 0
  log(all, fy, { type: 'overall_annual', from: prev, to: all[fy].overall.annual })
  return saveTargets(all)
}

export function setOverallMonth(fy, month, value) {
  const all = getAllTargets(); ensure(all, fy)
  const prev = all[fy].overall.months[month] || 0
  all[fy].overall.months[month] = parseFloat(value) || 0
  log(all, fy, { type: 'overall_month', month, from: prev, to: all[fy].overall.months[month] })
  return saveTargets(all)
}

// ── Level 2: Centre monthly product targets ────────────────────────────────
export function setCentreMonthProduct(fy, centre, month, product, value, note = '') {
  const all = getAllTargets(); ensure(all, fy, centre)
  if (!all[fy].centres[centre].months[month]) all[fy].centres[centre].months[month] = { products: {} }
  const prev = all[fy].centres[centre].months[month].products[product] || 0
  all[fy].centres[centre].months[month].products[product] = parseFloat(value) || 0
  log(all, fy, { type: 'centre_product', month, centre, product, from: prev, to: parseFloat(value) || 0, note })
  return saveTargets(all)
}

export function setCentreMonthAllProducts(fy, centre, month, products, note = '') {
  const all = getAllTargets(); ensure(all, fy, centre)
  const prev = all[fy].centres[centre].months[month] || { products: {} }
  all[fy].centres[centre].months[month] = { products: { ...products } }
  log(all, fy, { type: 'centre_month', month, centre, from: Object.values(prev.products||{}).reduce((s,v)=>s+v,0), to: Object.values(products).reduce((s,v)=>s+(parseFloat(v)||0),0), note })
  return saveTargets(all)
}

// ── Level 3: Lock/Unlock centre ────────────────────────────────────────────
export function lockCentre(fy, centre, lock, note = '') {
  const all = getAllTargets(); ensure(all, fy, centre)
  all[fy].centres[centre].locked = lock
  log(all, fy, { type: lock ? 'lock' : 'unlock', centre, note })
  return saveTargets(all)
}

// ── Dashboard: get target based on active filters ──────────────────────────
export function getTargetForFilter(filters) {
  const all = getAllTargets()
  const fyData = all[filters?.fy]
  if (!fyData) return null
  const { month, quarter, centres: selCentres } = filters || {}

  const Q_MONTHS = { Q1:['Apr','May','Jun'], Q2:['Jul','Aug','Sep'], Q3:['Oct','Nov','Dec'], Q4:['Jan','Feb','Mar'] }

  if (selCentres?.length === 1) {
    const cd = fyData.centres?.[selCentres[0]]
    if (!cd) return null
    if (month && month !== 'All') return getCentreMonthTotal(cd, month) || null
    if (quarter && quarter !== 'All') return (Q_MONTHS[quarter]||[]).reduce((s,m)=>s+getCentreMonthTotal(cd,m),0) || null
    return getCentreAnnualTotal(cd) || null
  }

  if (month && month !== 'All') {
    const centreTotal = getAllCentresMonthTotal(fyData, month)
    if (centreTotal > 0) return centreTotal
    return fyData.overall?.months?.[month] || null
  }
  if (quarter && quarter !== 'All') {
    const t = (Q_MONTHS[quarter]||[]).reduce((s,m)=>s+getAllCentresMonthTotal(fyData,m),0)
    return t > 0 ? t : null
  }
  return fyData.overall?.annual || null
}

// ── CSV/Excel import ────────────────────────────────────────────────────────
// Expected CSV: FY, Centre, Month, Product A, Product B, Product C, Product D
export function importCentreTargetsCSV(csvText) {
  const lines = csvText.split('\n').filter(l => l.trim())
  const all = getAllTargets()
  let imported = 0, errors = []

  lines.forEach((line, i) => {
    if (i === 0) return // skip header
    const parts = line.split(',').map(p => p.trim().replace(/["\r]/g,''))
    if (parts.length < 4) { errors.push(`Row ${i+1}: need FY,Centre,Month,amounts`); return }
    const [fy, centre, month, ...amounts] = parts
    if (!fy || !centre || !month) { errors.push(`Row ${i+1}: missing required fields`); return }
    ensure(all, fy, centre)
    if (!all[fy].centres[centre].months[month]) all[fy].centres[centre].months[month] = { products: {} }
    PRODUCTS.forEach((p, idx) => {
      const v = parseFloat(amounts[idx]?.replace(/[₹,\s]/g,'') || 0)
      if (!isNaN(v) && v >= 0) all[fy].centres[centre].months[month].products[p] = v
    })
    imported++
  })
  saveTargets(all)
  return { imported, errors }
}
