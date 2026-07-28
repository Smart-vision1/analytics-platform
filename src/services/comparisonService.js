import { supabase } from './supabaseClient'

const fyToStored = fy => fy.replace('FY ', '').replace(/ - /g, '-').replace(/ /g, '')

export async function fetchComparisonData({ fyLeft, fyRight, centres, products, categories, months, days, modes }) {
  const { data, error } = await supabase.rpc('get_comparison_data', {
    p_fy_left: fyToStored(fyLeft),
    p_fy_right: fyToStored(fyRight),
    p_centres: centres?.length ? centres : null,
    p_products: products?.length ? products : null,
    p_categories: categories?.length ? categories : null,
    p_months: months?.length ? months : null,
    p_days: days?.length ? days.map(Number) : null,
    p_modes: modes?.length ? modes : null,
  })
  if (error) throw new Error(error.message)
  return data || []
}

export async function fetchPeriodSummary({ fy, centres, products, categories, months, days, modes }) {
  const { data, error } = await supabase.rpc('get_period_summary', {
    p_fy: fyToStored(fy),
    p_centres: centres?.length ? centres : null,
    p_products: products?.length ? products : null,
    p_categories: categories?.length ? categories : null,
    p_months: months?.length ? months : null,
    p_days: days?.length ? days.map(Number) : null,
    p_modes: modes?.length ? modes : null,
  })
  if (error) throw new Error(error.message)
  return data || []
}

export async function fetchFilterOptions() {
  const [centresRes, productsRes, categoriesRes] = await Promise.all([
    supabase.from('centres').select('name').eq('is_active', true).order('name'),
    supabase.from('products').select('product_name').eq('is_active', true).order('product_name'),
    supabase.from('categories').select('name').order('name'),
  ])
  return {
    centres: (centresRes.data || []).map(r => r.name),
    products: (productsRes.data || []).map(r => r.product_name),
    categories: (categoriesRes.data || []).map(r => r.name),
  }
}
