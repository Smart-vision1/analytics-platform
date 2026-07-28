import axios from 'axios'
import { FY_MONTHS, getCourseType } from '../utils/formatters'

const SHEET_ID = import.meta.env.VITE_SHEET_ID
const API_KEY = import.meta.env.VITE_GOOGLE_SHEETS_API_KEY
const SHEET_NAME = 'Main Data'

export async function fetchSheetData() {
  // Get sheet dimensions first
  const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}?key=${API_KEY}&fields=sheets.properties`
  const meta = await axios.get(metaUrl)
  const sheet = meta.data.sheets?.find(s => s.properties.title === SHEET_NAME)

  let range = SHEET_NAME
  if (sheet) {
    const { rowCount, columnCount } = sheet.properties.gridProperties
    range = `${SHEET_NAME}!A1:${colLetter(columnCount)}${rowCount}`
    console.log(`Sheet "${SHEET_NAME}": ${rowCount} rows x ${columnCount} cols`)
  }

  // FORMATTED_VALUE = dates as strings (not serial numbers), numbers as formatted
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${encodeURIComponent(range)}?key=${API_KEY}&valueRenderOption=FORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`
  const res = await axios.get(url)
  const rows = res.data.values || []

  if (rows.length < 2) {
    console.warn('No data returned. Check sheet tab is named exactly: Main Data')
    return []
  }

  // Find header row - skip blank top rows
  let headerRowIdx = 0
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    if (rows[i].filter(c => c?.toString().trim()).length >= 3) {
      headerRowIdx = i; break
    }
  }

  const headers = rows[headerRowIdx]
  console.log('Headers at row', headerRowIdx + 1, ':', headers.filter(Boolean))

  const parsed = rows.slice(headerRowIdx + 1)
    .map(row => parseRow(headers, row))
    .filter(r => r !== null)

  console.log(`Parsed ${parsed.length} rows`)
  if (parsed.length > 0) console.log('Sample:', parsed[0])
  else console.warn('Zero rows parsed. Raw sample:', rows[headerRowIdx + 1])
  return parsed
}

function colLetter(n) {
  let s = ''
  while (n > 0) {
    const r = (n - 1) % 26
    s = String.fromCharCode(65 + r) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}

function get(headers, row, ...names) {
  for (const name of names) {
    const idx = headers.findIndex(h =>
      h?.toString().trim().toLowerCase().replace(/\s+/g, ' ') ===
      name.toLowerCase().replace(/\s+/g, ' ')
    )
    if (idx >= 0) return (row[idx] || '').toString().trim()
  }
  return ''
}

function parseRow(headers, row) {
  const g = (...n) => get(headers, row, ...n)

  const revenueRaw = g('Revenue', 'revenue', 'Rev', 'Amount')
  const countRaw   = g('Count', 'count', 'Admission Count', 'Admissions')
  const monthRaw   = g('Month', 'Months with date', 'month', 'Date', 'Sale Date')

  const revenue = parseFloat(revenueRaw.replace(/,/g, '')) || 0
  const count   = parseInt(countRaw) || 0
  const month   = parseFlexDate(monthRaw)
  if (!month) return null

  return {
    financialYear: normalizeFY(g('Financial Year', 'FY', 'financial year')),
    quarter:  g('Quarters', 'Quarter', 'quarter'),
    month,
    monthLabel: month.toLocaleDateString('en-US', { month: 'short' }),
    monthYear:  month.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
    centre:   g('CENTRE', 'Centre', 'centre', 'Center'),
    pos:      g('POS', 'pos', 'Point of Sale'),
    cocoFofo: g('COPO/FOFO', 'COCO/FOFO', 'Type', 'Centre Type'),
    product:  g('Product', 'product', 'Product Name').replace(/^\s+/, ''),
    category: g('Category', 'Category ', 'category', 'Course Category'),
    mode:     g('Mode', 'mode', 'Delivery Mode'),
    revenue,
    count,
    examYear: g('Exam Year', 'exam year', 'Exam Year '),
  }
}

function normalizeFY(raw) {
  if (!raw) return ''
  if (/^FY \d{2} - \d{2}$/.test(raw)) return raw
  const m1 = raw.match(/FY\s*(\d{2})\s*[-–]\s*(\d{2})/i)
  if (m1) return `FY ${m1[1]} - ${m1[2]}`
  const m2 = raw.match(/(\d{4})\s*[-–]\s*(\d{2,4})/)
  if (m2) return `FY ${m2[1].slice(-2)} - ${m2[2].slice(-2)}`
  return raw
}

function parseFlexDate(raw) {
  if (!raw) return null
  const s = raw.toString().trim()
  if (!s) return null

  // ISO / standard
  let d = new Date(s)
  if (!isNaN(d) && d.getFullYear() > 2000) return d

  // DD/MM/YYYY
  const dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (dmy) {
    d = new Date(parseInt(dmy[3]), parseInt(dmy[2]) - 1, parseInt(dmy[1]))
    if (!isNaN(d)) return d
  }

  // "April 2025" or "Apr 2025"
  const mY = s.match(/^([A-Za-z]+)\s+(\d{4})$/)
  if (mY) { d = new Date(`${mY[1]} 1, ${mY[2]}`); if (!isNaN(d)) return d }

  // Google Sheets serial number
  const serial = parseFloat(s)
  if (!isNaN(serial) && serial > 40000 && serial < 60000) {
    return new Date(Math.round((serial - 25569) * 86400 * 1000))
  }
  return null
}

export function applyFilters(data, filters = {}) {
  return data.filter(row => {
    if (filters.fy && filters.fy !== 'All' && row.financialYear !== filters.fy) return false
    if (filters.quarter && filters.quarter !== 'All' && row.quarter !== filters.quarter) return false
    if (filters.months && filters.months.length > 0 && !filters.months.includes(row.monthLabel)) return false
    if (filters.products && filters.products.length > 0) {
      const rowProd = (row.product || '').toLowerCase()
      if (!filters.products.some(p => rowProd === p.toLowerCase().trim())) return false
    }
    if (filters.mode && filters.mode !== 'All' && row.mode !== filters.mode) return false
    if (filters.examYear && filters.examYear !== 'All' && row.examYear !== filters.examYear) return false
    // classroomType is handled entirely in useSheetData — not here.
    if (filters.category && filters.category !== 'All' && row.category !== filters.category) return false
    if (filters.cocoFofos && filters.cocoFofos.length > 0 && !filters.cocoFofos.includes(row.cocoFofo)) return false
    if (filters.centres && filters.centres.length > 0) {
      if (row.cocoFofo === 'Online') {
        // For online rows: match by product name (POS = online product channel)
        if (!filters.centres.includes(row.product)) return false
      } else {
        // For offline rows: match by centre name as before
        if (!filters.centres.includes(row.centre)) return false
      }
    }
    return true
  })
}

export function computeKPIs(data) {
  const totalRevenue = data.reduce((s, r) => s + r.revenue, 0)
  const totalCount   = data.reduce((s, r) => s + r.count, 0)
  const arpu = totalCount > 0 ? Math.round(totalRevenue / totalCount) : 0
  const activeCentres = new Set(data.map(r => r.centre)).size
  return { totalRevenue, totalCount, arpu, activeCentres }
}

export function computeMonthlyTrend(data, compareData = [], classroomCats = []) {
  const catsSet = new Set(classroomCats.map(n => (n || '').trim()))
  const build = rows => {
    const map = {}
    rows.forEach(r => {
      const m = r.monthLabel
      if (!map[m]) map[m] = { revenue: 0, count: 0, admissions: 0 }
      map[m].revenue += r.revenue
      map[m].count   += r.count
      if (catsSet.has((r.category || '').trim())) map[m].admissions += r.count
    })
    return map
  }
  const current = build(data)
  const compare = build(compareData)
  return FY_MONTHS.map(m => ({
    month:          m,
    revenue:        current[m]?.revenue    || 0,
    prevRevenue:    compare[m]?.revenue    || 0,
    count:          current[m]?.count      || 0,
    admissions:     current[m]?.admissions || 0,
    prevAdmissions: compare[m]?.admissions || 0,
  }))
}

export function computeProductMix(data) {
  const map = {}
  data.forEach(r => {
    if (!map[r.product]) map[r.product] = { revenue: 0, count: 0 }
    map[r.product].revenue += r.revenue
    map[r.product].count   += r.count
  })
  const total = Object.values(map).reduce((s, v) => s + v.revenue, 0)
  return Object.entries(map)
    .map(([product, v]) => ({ product, ...v, share: total > 0 ? (v.revenue / total * 100).toFixed(1) : 0 }))
    .sort((a, b) => b.revenue - a.revenue)
}

export function computeCentreLeaderboard(data, compareData = [], classroomCats = []) {
  const catsSet = new Set(classroomCats.map(n => (n || '').trim()))
  // Process ALL POS rows (offline + online) — CentreLeaderboard splits by cocoFofo
  const map = {}
  data.forEach(r => {
    if (!map[r.centre]) map[r.centre] = {
      revenue: 0, count: 0, classroomCount: 0,
      hybridRevenue: 0, hybridCount: 0,
      onlineRevenue: 0, onlineCount: 0,
      pos: r.pos, type: r.cocoFofo, cocoFofo: r.cocoFofo, products: {}
    }
    const c = map[r.centre]
    c.revenue += r.revenue
    c.count   += r.count
    if (catsSet.has((r.category || '').trim())) c.classroomCount += r.count
    if (r.mode === 'Hybrid') { c.hybridRevenue += r.revenue; c.hybridCount += r.count }
    else                     { c.onlineRevenue += r.revenue; c.onlineCount += r.count }

    const p = r.product || 'Other'
    if (!c.products[p]) c.products[p] = { revenue: 0, count: 0, hybridRevenue: 0, onlineRevenue: 0, categories: {} }
    c.products[p].revenue += r.revenue
    c.products[p].count   += r.count
    if (r.mode === 'Hybrid') c.products[p].hybridRevenue += r.revenue
    else                     c.products[p].onlineRevenue += r.revenue

    const cat = r.category || 'Others'
    if (!c.products[p].categories[cat]) c.products[p].categories[cat] = { revenue: 0, count: 0, hybridRevenue: 0, hybridCount: 0, onlineRevenue: 0, onlineCount: 0 }
    c.products[p].categories[cat].revenue += r.revenue
    c.products[p].categories[cat].count   += r.count
    if (r.mode === 'Hybrid') { c.products[p].categories[cat].hybridRevenue += r.revenue; c.products[p].categories[cat].hybridCount += r.count }
    else                     { c.products[p].categories[cat].onlineRevenue += r.revenue; c.products[p].categories[cat].onlineCount += r.count }
  })

  const compareMap = {}
  compareData.forEach(r => {
    if (!compareMap[r.centre]) compareMap[r.centre] = { revenue: 0, count: 0, classroomCount: 0, arpu: 0, products: {} }
    compareMap[r.centre].revenue += r.revenue
    compareMap[r.centre].count   += r.count
    if (catsSet.has((r.category||'').trim())) compareMap[r.centre].classroomCount += r.count
    const p = r.product || 'Other'
    if (!compareMap[r.centre].products[p]) compareMap[r.centre].products[p] = { revenue: 0, count: 0, categories: {} }
    compareMap[r.centre].products[p].revenue += r.revenue
    compareMap[r.centre].products[p].count   += r.count
    const cat = r.category || 'Others'
    if (!compareMap[r.centre].products[p].categories[cat])
      compareMap[r.centre].products[p].categories[cat] = { revenue: 0, count: 0 }
    compareMap[r.centre].products[p].categories[cat].revenue += r.revenue
    compareMap[r.centre].products[p].categories[cat].count   += r.count
  })
  Object.values(compareMap).forEach(v => { v.arpu = v.classroomCount > 0 ? Math.round(v.revenue / v.classroomCount) : 0 })

  const total = Object.values(map).reduce((s, v) => s + v.revenue, 0)

  return Object.entries(map)
    .map(([centre, v]) => {
      const prev = compareMap[centre] || { revenue: 0, count: 0, classroomCount: 0, arpu: 0 }
      const arpu = v.classroomCount > 0 ? Math.round(v.revenue / v.classroomCount) : 0
      const growthRev  = prev.revenue > 0 ? ((v.revenue - prev.revenue) / prev.revenue * 100).toFixed(1) : null
      const growthCnt  = prev.count   > 0 ? ((v.count   - prev.count)   / prev.count   * 100).toFixed(1) : null
      const growthArpu = prev.arpu    > 0 ? ((arpu      - prev.arpu)    / prev.arpu    * 100).toFixed(1) : null
      return {
        centre,
        pos:     v.pos,
        type:    v.type,
        cocoFofo: v.cocoFofo,
        revenue: v.revenue,
        count:   v.count,
        classroomCount: v.classroomCount,
        hybridRevenue: v.hybridRevenue, hybridCount: v.hybridCount,
        onlineRevenue: v.onlineRevenue, onlineCount: v.onlineCount,
        arpu,
        share:     total > 0 ? (v.revenue / total * 100).toFixed(1) : 0,
        growthRev, growthCnt, growthArpu,
        growth: growthRev,
        prevRevenue: prev.revenue,
        prevCount:   prev.count,
        prevArpu:    prev.arpu,
        products: Object.entries(v.products).map(([product, pv]) => {
          const pp = (prev.products || {})[product] || { revenue: 0, count: 0, categories: {} }
          return {
            product,
            revenue: pv.revenue,
            count:   pv.count,
            hybridRevenue: pv.hybridRevenue,
            onlineRevenue: pv.onlineRevenue,
            arpu: pv.count > 0 ? Math.round(pv.revenue / pv.count) : 0,
            prevRevenue: pp.revenue,
            prevCount:   pp.count,
            growthRev: pp.revenue > 0 ? ((pv.revenue - pp.revenue) / pp.revenue * 100).toFixed(1) : null,
            growthCnt: pp.count   > 0 ? ((pv.count   - pp.count)   / pp.count   * 100).toFixed(1) : null,
            categories: Object.entries(pv.categories).map(([cat, cv]) => {
              const pc = (pp.categories || {})[cat] || { revenue: 0 }
              return {
                category:      cat,
                revenue:       cv.revenue,
                count:         cv.count,
                hybridRevenue: cv.hybridRevenue || 0,
                hybridCount:   cv.hybridCount   || 0,
                onlineRevenue: cv.onlineRevenue || 0,
                onlineCount:   cv.onlineCount   || 0,
                courseType:    getCourseType(cat),
                prevRevenue:   pc.revenue,
              }
            }).sort((a, b) => b.revenue - a.revenue),
          }
        }).sort((a, b) => b.revenue - a.revenue),
      }
    })
    .sort((a, b) => b.revenue - a.revenue)
}

export function computeModeSplit(data) {
  const map = {}
  data.forEach(r => {
    if (!map[r.mode]) map[r.mode] = { revenue: 0, count: 0 }
    map[r.mode].revenue += r.revenue
    map[r.mode].count   += r.count
  })
  const total = Object.values(map).reduce((s, v) => s + v.revenue, 0)
  return Object.entries(map).map(([mode, v]) => ({
    mode, ...v, share: total > 0 ? (v.revenue / total * 100).toFixed(1) : 0,
  }))
}

export function computeTypeSplit(data) {
  const map = {}
  data.forEach(r => {
    const k = r.cocoFofo || 'Unknown'
    if (!map[k]) map[k] = { revenue: 0, count: 0 }
    map[k].revenue += r.revenue
    map[k].count   += r.count
  })
  return Object.entries(map).map(([type, v]) => ({ type, ...v }))
}

export function getFilterOptions(data) {
  const monthsInData = new Set(data.map(r => r.monthLabel).filter(Boolean))
  const orderedMonths = FY_MONTHS.filter(m => monthsInData.has(m))

  const examYears = [...new Set(data.map(r => r.examYear))]
    .filter(y => y && y !== '0' && y !== 'NaN' && parseFloat(y) > 2000)
    .sort()

  return {
    financialYears: [...new Set(data.map(r => r.financialYear))].filter(Boolean).sort().reverse(),
    products:   [...new Set(data.map(r => r.product))].filter(Boolean).sort(),
    quarters:   ['Q1', 'Q2', 'Q3', 'Q4'],
    months:     orderedMonths,
    modes:      ['Hybrid', 'Online'],
    examYears,
    categories: [...new Set(data.map(r => r.category))].filter(Boolean).sort(),
    cocoFofo:   ['COCO', 'FOFO', 'Online'],
    centres:    [...new Set(data.filter(r => r.cocoFofo !== 'Online').map(r => r.centre))].filter(Boolean).sort(),
  }
}

// ── Fetch Targets from Google Sheet "Targets" tab ─────────────────────────
// Sheet columns: FY | Month | Centre | Product | Target
// FY format in sheet: "26 - 27" → normalised to "FY 26 - 27"
// Month format: "April 26" or "April 2026" → "Apr"

const MONTH_NAME_MAP = {
  january:'Jan', february:'Feb', march:'Mar', april:'Apr',
  may:'May', june:'Jun', july:'Jul', august:'Aug',
  september:'Sep', october:'Oct', november:'Nov', december:'Dec',
}

function parseSheetMonth(raw) {
  if (!raw) return null
  const first = raw.toString().trim().split(/[\s,]+/)[0].toLowerCase()
  return MONTH_NAME_MAP[first] || null
}

function parseSheetFY(raw) {
  if (!raw) return null
  const s = raw.toString().trim()
  if (/^FY /i.test(s)) return s.replace(/^FY\s*/i, 'FY ')
  // "26 - 27" or "2026 - 2027"
  const m = s.match(/(\d{2,4})\s*[-–]\s*(\d{2,4})/)
  if (m) {
    const a = m[1].slice(-2), b = m[2].slice(-2)
    return `FY ${a} - ${b}`
  }
  return null
}

let _targetSheetCache = null
let _targetSheetPromise = null

export async function fetchTargetsFromSheet() {
  if (_targetSheetCache) return _targetSheetCache
  if (_targetSheetPromise) return _targetSheetPromise

  _targetSheetPromise = (async () => {
    try {
      const TAB = 'Targets'
      const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}?key=${API_KEY}&fields=sheets.properties`
      const meta = await axios.get(metaUrl)
      const sheet = meta.data.sheets?.find(s => s.properties.title === TAB)
      if (!sheet) { console.warn('No "Targets" tab found'); return null }

      const { rowCount, columnCount } = sheet.properties.gridProperties
      const range = `${TAB}!A1:${colLetter(columnCount)}${Math.min(rowCount, 5000)}`
      const url = `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${encodeURIComponent(range)}?key=${API_KEY}&valueRenderOption=FORMATTED_VALUE`
      const res = await axios.get(url)
      const rows = res.data.values || []
      if (rows.length < 2) return null

      // Detect header row (skip blank top rows)
      let headerIdx = 0
      for (let i = 0; i < Math.min(rows.length, 5); i++) {
        if (rows[i].filter(c => c?.toString().trim()).length >= 3) { headerIdx = i; break }
      }
      const headers = rows[headerIdx].map(h => h?.toString().trim().toLowerCase())

      const col = (...names) => {
        for (const n of names) {
          const i = headers.findIndex(h => h === n || h.includes(n))
          if (i >= 0) return i
        }
        return -1
      }

      const fyIdx      = col('fy', 'financial year', 'financialyear')
      const monthIdx   = col('month')
      const centreIdx  = col('centre', 'center')
      const productIdx = col('product')
      const targetIdx  = col('target')

      if ([fyIdx, monthIdx, centreIdx, productIdx, targetIdx].some(i => i < 0)) {
        console.warn('Targets sheet missing required columns. Found:', headers)
        return null
      }

      const result = {}
      rows.slice(headerIdx + 1).forEach(row => {
        const fy      = parseSheetFY(row[fyIdx])
        const month   = parseSheetMonth(row[monthIdx])
        const centre  = row[centreIdx]?.toString().trim()
        const product = row[productIdx]?.toString().trim()
        const target  = parseFloat(row[targetIdx]?.toString().replace(/,/g, '')) || 0

        if (!fy || !month || !centre || !product) return

        if (!result[fy]) result[fy] = { overall: { annual:0, months:{} }, centres:{}, changeLog:[] }
        if (!result[fy].centres[centre]) result[fy].centres[centre] = { locked:false, months:{} }
        if (!result[fy].centres[centre].months[month]) result[fy].centres[centre].months[month] = { products:{} }
        result[fy].centres[centre].months[month].products[product] = target
      })

      console.log('Targets loaded from sheet:', Object.keys(result))
      _targetSheetCache = result
      return result
    } catch (err) {
      console.error('fetchTargetsFromSheet error:', err)
      return null
    }
  })()

  return _targetSheetPromise
}
