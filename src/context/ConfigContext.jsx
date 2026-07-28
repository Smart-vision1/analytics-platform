/**
 * ConfigContext.jsx
 * Loads ALL reference data from Supabase ONCE on app start.
 * Every filter pill, every dropdown reads from here. No hardcoded arrays.
 */
import React, { createContext, useContext, useState, useEffect } from 'react'
import { supabase } from '../services/supabaseClient'

const ConfigContext = createContext(null)
export function useConfig() {
  const ctx = useContext(ConfigContext)
  if (!ctx) throw new Error('useConfig must be inside ConfigProvider')
  return ctx
}

const QUARTER_MONTHS = { Q1:['Apr','May','Jun'], Q2:['Jul','Aug','Sep'], Q3:['Oct','Nov','Dec'], Q4:['Jan','Feb','Mar'] }
const FY_MONTHS = ['Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec','Jan','Feb','Mar']

// Always compute current FY from today's date — independent of DB's is_current flag.
// April (month 3) starts the new FY: Apr 2026 → FY 26 - 27.
function computeCurrentFYFromDate() {
  const now   = new Date()
  const month = now.getMonth()          // 0-indexed; April = 3
  const year  = now.getFullYear()
  const start = month >= 3 ? year : year - 1
  const s     = String(start).slice(-2)
  const e     = String(start + 1).slice(-2)
  return `FY ${s} - ${e}`
}

const FALLBACK = {
  financialYears: ['FY 26 - 27','FY 25 - 26','FY 24 - 25'],
  currentFY: computeCurrentFYFromDate(),
  centres: [], centresData: [],
  products: [], offlineProducts: ['Product A','Product B','Product C','Product D'], onlineProducts: [],
  categories: [],
  classroomCats: ['Tier 1','Tier 2','Tier 3','Tier 4','OLET','Crash Course','3 Year LLB','IPMAT 28','IPMAT 27','IPMAT 26','IPMAT 25','IPMAT 24','Fast Track','CUET','CAT 27','CAT 26','CAT 25','CAT 24'],
  nonClassroomCats: ['Admit Sure','Admit SURE','Others','Test Series'],
  modes: ['Hybrid','Online'],
  attributionTypes: ['COCO','FOFO','Online'],
  quarters: ['Q1','Q2','Q3','Q4'],
  quarterMonths: QUARTER_MONTHS,
  fyMonths: FY_MONTHS,
  cityGroups: { Meridian:['Meridian Central','Meridian Westgate','Meridian Parkside','Meridian Northfield','Meridian Southgate'], Coastal:['Coastal Harbor','Coastal Westpoint','Coastal Midtown','Coastal Bayview','Coastal Eastside'], Crestview:['Crestview (North)','Crestview (West)','Crestview (East)'] },
  loaded: true,
}

export function ConfigProvider({ children }) {
  const [config, setConfig] = useState(null)
  const [booting, setBooting] = useState(true)

  async function load() {
    try {
      const [fys, ctrs, prods, cats, mds, types, city] = await Promise.all([
        supabase.from('financial_years').select('fy,display_name,is_current').eq('is_active', true).order('fy',{ascending:false}),
        supabase.from('centres').select('name,centre_type,city_group,zone,is_active').eq('is_active',true).order('name'),
        supabase.from('products').select('product_name,channel,is_active').eq('is_active',true).order('product_name'),
        supabase.from('categories').select('name,category_type,is_active').eq('is_active',true).order('name'),
        supabase.from('modes').select('name,label'),
        supabase.from('attribution_types').select('name,label').eq('is_active',true),
        supabase.from('city_groups').select('group_name,centre_name').order('group_name'),
      ])

      // FY
      const fyRows = fys.data || []
      const financialYears = fyRows.map(r => r.display_name || ('FY ' + r.fy.replace(/-/,'- ').replace(/^FY /,'')))
        .filter(Boolean)
      // Primary: date-based computation (always correct regardless of DB is_current flag).
      // Fallback: first FY in the list if the date-computed FY isn't in the DB yet.
      const dateBasedFY = computeCurrentFYFromDate()
      const currentFY   = financialYears.includes(dateBasedFY)
        ? dateBasedFY
        : (financialYears[0] || dateBasedFY)

      // Centres
      const centresData    = ctrs.data || []
      const centres        = centresData.map(r => r.name)
      // Products
      const prodRows       = prods.data || []
      const products       = prodRows.map(r => r.product_name)
      const offlineProducts= prodRows.filter(r => r.channel === 'offline').map(r => r.product_name)
      const onlineProducts = prodRows.filter(r => r.channel === 'online').map(r => r.product_name)
      // Deduplicated base product names for the Product filter
      // Strips " Online" suffix to group Product E + Product E Online → Product E
      const baseProductNames = [...new Set(products.map(p => p.replace(/ Online$/, '').replace(' After College', '')))]
        .sort()

      // Categories
      const catRows        = cats.data || []
      const categories     = catRows.map(r => r.name)
      const classroomCats  = catRows
        .filter(c => c.category_type === 'Classroom' && c.is_active)
        .map(c => c.name)
      const nonClassroomCats = catRows
        .filter(c => c.category_type === 'Non-Classroom' && c.is_active)
        .map(c => c.name)

      // Modes & types
      const modes            = (mds.data || []).length   > 0 ? (mds.data||[]).map(r=>r.name) : FALLBACK.modes
      const attributionTypes = (types.data||[]).length   > 0 ? (types.data||[]).map(r=>r.name) : FALLBACK.attributionTypes

      // City groups
      const cityGroups = {}
      ;(city.data||[]).forEach(r => {
        if (!cityGroups[r.group_name]) cityGroups[r.group_name] = []
        cityGroups[r.group_name].push(r.centre_name)
      })
      if (!Object.keys(cityGroups).length) Object.assign(cityGroups, FALLBACK.cityGroups)

      setConfig({ financialYears, currentFY, centres, centresData, products, offlineProducts, onlineProducts, baseProductNames, categories, classroomCats, nonClassroomCats, modes, attributionTypes, quarters:['Q1','Q2','Q3','Q4'], quarterMonths:QUARTER_MONTHS, fyMonths:FY_MONTHS, cityGroups, loaded:true })
    } catch(e) {
      console.error('[ConfigContext]', e)
      setConfig({ ...FALLBACK, _error: e.message })
    } finally {
      setBooting(false)
    }
  }

  useEffect(() => { load() }, [])

  if (booting) return (
    <div style={{display:'flex',alignItems:'center',justifyContent:'center',height:'100vh',flexDirection:'column',gap:12}}>
      <style>{`@keyframes sp{to{transform:rotate(360deg)}}`}</style>
      <div style={{width:28,height:28,border:'2px solid #2563eb',borderTopColor:'transparent',borderRadius:'50%',animation:'sp .8s linear infinite'}}/>
      <span style={{fontSize:12,color:'#6b7280'}}>Loading app configuration…</span>
    </div>
  )

  return <ConfigContext.Provider value={{...config, reload:load}}>{children}</ConfigContext.Provider>
}
