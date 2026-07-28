import { MONTHS } from '../constants/dbConstants'

// Format revenue as ₹ Cr or ₹ L — handles negative values correctly
export function formatRevenue(value, short = false) {
  if (value === null || value === undefined || isNaN(value)) return '—'
  const abs = Math.abs(value)
  const sign = value < 0 ? '-' : ''
  if (short) {
    if (abs >= 1e7) return `${sign}₹${(abs / 1e7).toFixed(2)} Cr`
    if (abs >= 1e5) return `${sign}₹${(abs / 1e5).toFixed(1)} L`
    if (abs >= 1e3) return `${sign}₹${(abs / 1e3).toFixed(1)}K`
    return `${sign}₹${abs.toLocaleString('en-IN')}`
  }
  return `${sign}₹${abs.toLocaleString('en-IN')}`
}

export function formatCr(value) {
  if (value === null || value === undefined || isNaN(value)) return '—'
  const abs = Math.abs(value)
  const sign = value < 0 ? '-' : ''
  return `${sign}₹${(abs / 1e7).toFixed(2)} Cr`
}

export function formatLakh(value) {
  if (value === null || value === undefined || isNaN(value)) return '—'
  const abs = Math.abs(value)
  const sign = value < 0 ? '-' : ''
  return `${sign}₹${(abs / 1e5).toFixed(1)}L`
}

export function formatNumber(value) {
  if (!value && value !== 0) return '—'
  return value.toLocaleString('en-IN')
}

export function formatPercent(value, decimals = 1) {
  if (!value && value !== 0) return '—'
  return `${value.toFixed(decimals)}%`
}

export function formatGrowth(current, previous) {
  if (!previous || previous === 0) return null
  return ((current - previous) / previous * 100).toFixed(1)
}

// Axis label formatter for charts
export function axisRevenue(value) {
  const abs = Math.abs(value)
  const sign = value < 0 ? '-' : ''
  if (abs >= 1e7) return `${sign}${(abs / 1e7).toFixed(1)}Cr`
  if (abs >= 1e5) return `${sign}${(abs / 1e5).toFixed(0)}L`
  return value
}

// Financial year month order: Apr → Mar
export const FY_MONTHS = MONTHS

export const NON_CLASSROOM_CATEGORIES = new Set([
  'Admit Sure','Admit SURE','Others','Test Series'
])

export function getCourseType(category) {
  if (!category) return 'Classroom'
  const trimmed = category.trim()
  if (NON_CLASSROOM_CATEGORIES.has(trimmed)) return 'Non Classroom'
  return 'Classroom'
}

export function formatARPU(value) {
  if (value === null || value === undefined || isNaN(value)) return '—'
  const abs = Math.abs(value)
  const sign = value < 0 ? '-' : ''
  if (abs >= 1e5) return `${sign}₹${(abs / 1e5).toFixed(1)}L`
  if (abs >= 1e3) return `${sign}₹${(abs / 1e3).toFixed(1)}K`
  return `${sign}₹${abs.toLocaleString('en-IN')}`
}

export function absoluteTitle(value) {
  if (value == null || isNaN(value)) return ''
  return `₹${Math.round(value).toLocaleString('en-IN')}`
}

