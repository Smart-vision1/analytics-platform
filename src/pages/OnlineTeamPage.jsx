/**
 * OnlineTeamPage.jsx — Phase 2: Online HO Team Dashboard
 * Fix: FY stored as "25-26" not "25 - 26" — was causing ₹0 revenue
 * Groups by: online_team column (counsellor_email is empty for most rows)
 */
import React, { useState, useEffect, useMemo } from 'react'
import { supabase } from '../services/supabaseClient'
import { formatRevenue, formatARPU, FY_MONTHS } from '../utils/formatters'
import { useConfig } from '../context/ConfigContext'
import { useSalesData } from '../hooks/useSalesData'

// ── Constants ──────────────────────────────────────────────────────────────────
const PROD_COLOR = {
  'Product A Online':'#2563eb','Product B Online':'#7c3aed','Product C Online':'#0891b2',
  'PA-AT':'#059669','Product E':'#d97706','Product F':'#dc2626',
  'Product D':'#6366f1','Product A':'#1d4ed8','Product B':'#6d28d9',
  'Product C':'#0e7490','Product D':'#b45309',
}
const MONTH_JS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']

const fmtR   = v => formatRevenue(v, true)
const fmtN   = v => v ? v.toLocaleString('en-IN') : '—'
const fmtPct = (a,b) => b>0?`${((a-b)/b*100).toFixed(1)}%`:'—'

// ── CRITICAL FIX: Convert display FY → Supabase stored FY ─────────────────────
// Display: "FY 25 - 26" → Stored: "25-26"
const toStoredFY  = fy => fy.replace('FY ','').replace(' - ','-')
const toPrevFY    = fy => { const [a,b]=toStoredFY(fy).split('-').map(Number); return `${a-1}-${b-1}` }
const toDisplayFY = s  => { const [a,b]=(s||'').split('-'); return `FY ${a} - ${b}` }

// ── Helpers ────────────────────────────────────────────────────────────────────
function GrowthBadge({ curr, prev }) {
  if (!prev || prev===0) return <span className="text-gray-300 text-xs">—</span>
  const g=((curr-prev)/prev)*100
  return <span className={`text-xs font-bold ${g>=0?'text-emerald-600':'text-red-500'}`}>{g>=0?'↑':'↓'}{Math.abs(g).toFixed(1)}%</span>
}

// Identify counsellor from row — online_team is the key field (counsellor_email is empty)
const getCounsellor = r => r.centre || r.online_team || r.counsellor_ref || r.counsellor_email || 'Unknown'

const isAdmissionRow = (row, classroomCats) => classroomCats.has((row.category || '').trim().toLowerCase())

function aggregateRows(rows, classroomCats) {
  const revenue    = rows.reduce((s,r)=>s+(parseFloat(r.revenue)||0),0)
  const admissions = rows.filter(r => isAdmissionRow(r, classroomCats)).length
  const byProduct  = {}
  rows.forEach(r=>{
    const p=r.product||'Other'
    if(!byProduct[p]) byProduct[p]={revenue:0,admissions:0}
    byProduct[p].revenue   += parseFloat(r.revenue)||0
    if(isAdmissionRow(r, classroomCats)) byProduct[p].admissions++
  })
  return {revenue,admissions,byProduct}
}

function monthLabel(dateStr) {
  const d = new Date(dateStr)
  return isNaN(d) ? '' : MONTH_JS[d.getMonth()]
}

// ── Product Dot ───────────────────────────────────────────────────────────────
function ProductDot({ product }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="w-2 h-2 rounded-full flex-shrink-0" style={{background:PROD_COLOR[product]||'#94a3b8'}}/>
      <span>{product}</span>
    </span>
  )
}

// ── Counsellor Card ───────────────────────────────────────────────────────────
function CounsellorCard({ name, data, prevData, rank }) {
  const [open, setOpen] = useState(false)
  const arpu = data.admissions>0?Math.round(data.revenue/data.admissions):0
  const prods = Object.entries(data.byProduct).sort((a,b)=>b[1].revenue-a[1].revenue).filter(([,v])=>v.revenue>0)

  return (
    <div className={`border rounded-xl overflow-hidden mb-2 ${open?'border-indigo-200':'border-gray-100'}`}>
      <button onClick={()=>setOpen(o=>!o)}
        className={`w-full flex items-center justify-between px-4 py-3 text-left hover:bg-gray-50/50 transition-colors ${open?'bg-indigo-50/30':''}`}>
        <div className="flex items-center gap-3 min-w-0">
          <span className={`text-xs font-bold w-6 h-6 flex-shrink-0 flex items-center justify-center rounded-full ${rank<=3?'bg-amber-100 text-amber-700':'bg-gray-100 text-gray-400'}`}>{rank}</span>
          <span className="text-sm font-semibold text-gray-800 truncate">{name}</span>
        </div>
        <div className="flex items-center gap-6 flex-shrink-0">
          <div className="text-right">
            <p className="text-sm font-bold text-gray-800">{fmtR(data.revenue)}</p>
            <GrowthBadge curr={data.revenue} prev={prevData?.revenue||0}/>
          </div>
          <div className="text-right hidden md:block">
            <p className="text-xs text-gray-600">{fmtN(data.admissions)} adm</p>
            <p className="text-xs text-gray-400">{arpu>0?formatARPU(arpu):''}</p>
          </div>
          <span className={`text-gray-300 text-xs transition-transform ${open?'rotate-180':''}`}>▾</span>
        </div>
      </button>
      {open && prods.length>0 && (
        <div className="border-t border-indigo-100 px-4 pb-3 pt-2 bg-indigo-50/20">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
            {prods.map(([prod,v])=>(
              <div key={prod} className="flex items-center justify-between py-1 px-2 rounded-lg bg-white/70 border border-gray-100">
                <ProductDot product={prod}/>
                <div className="text-right">
                  <span className="text-xs font-semibold text-gray-700 ml-4">{fmtR(v.revenue)}</span>
                  {v.admissions>0&&<span className="text-[10px] text-gray-400 ml-2">{v.admissions} adm</span>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// ── Monthly Trend ─────────────────────────────────────────────────────────────
function MonthlyTrend({ salesData, prevData, fy, classroomCats }) {
  const fyMonthStart = toStoredFY(fy).startsWith('2') ? parseInt(toStoredFY(fy).split('-')[0]) : 0
  const trend = useMemo(()=>FY_MONTHS.map(m=>{
    const curr=salesData.filter(r=>r.monthLabel===m)
    const prev=prevData.filter(r=>r.monthLabel===m)
    return {
      month:m,
      revenue:curr.reduce((s,r)=>s+(parseFloat(r.revenue)||0),0),
      prevRevenue:prev.reduce((s,r)=>s+(parseFloat(r.revenue)||0),0),
      admissions: curr.filter(r => isAdmissionRow(r, classroomCats)).length,
    }
  }),[salesData,prevData, classroomCats])

  const maxRev = Math.max(...trend.map(d=>Math.max(d.revenue,d.prevRevenue)),1)

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
      <h3 className="text-sm font-bold text-gray-800 mb-4">Monthly Revenue Trend</h3>
      <div className="relative">
        {/* Bars */}
        <div className="flex items-end gap-1" style={{height:120}}>
          {trend.map(d=>(
            <div key={d.month} className="flex-1 flex flex-col items-center justify-end gap-0.5" style={{height:120}}>
              <div className="w-full flex flex-col items-center justify-end relative" style={{height:100}}>
                {d.prevRevenue>0&&<div className="w-full rounded-t-sm bg-indigo-100" style={{height:`${(d.prevRevenue/maxRev)*92}px`,position:'absolute',bottom:0,left:0}}/>}
                {d.revenue>0&&<div className="w-full rounded-t-sm bg-indigo-500 z-10 relative" style={{height:`${(d.revenue/maxRev)*92}px`,position:'absolute',bottom:0,left:0}}/>}
              </div>
              <span className="text-[9px] text-gray-400 mt-1">{d.month}</span>
            </div>
          ))}
        </div>
        {/* Value labels for non-zero months */}
        <div className="flex gap-1 mt-1">
          {trend.map(d=>(
            <div key={d.month} className="flex-1 text-center">
              {d.revenue>0&&<p className="text-[8px] font-bold text-indigo-600">{(d.revenue/1e5).toFixed(0)}L</p>}
              {d.revenue>0&&d.prevRevenue>0&&(
                <p className={`text-[8px] font-bold ${d.revenue>=d.prevRevenue?'text-emerald-500':'text-red-400'}`}>
                  {d.revenue>=d.prevRevenue?'↑':'↓'}{Math.abs(((d.revenue-d.prevRevenue)/d.prevRevenue)*100).toFixed(0)}%
                </p>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="flex gap-4 mt-3 text-xs text-gray-400">
        <span className="flex items-center gap-1.5"><span className="w-3 h-2 bg-indigo-500 rounded-sm inline-block"/>This FY</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-2 bg-indigo-100 rounded-sm inline-block"/>Prev FY</span>
      </div>
    </div>
  )
}

// ── Product Mix ───────────────────────────────────────────────────────────────
function ProductMixView({ salesData }) {
  const { classroomCats } = useConfig()
  const classroomCatsSet = useMemo(() => new Set((classroomCats || []).map(c => c.trim().toLowerCase())), [classroomCats])
  const mix = useMemo(()=>{
    const map={}
    salesData.forEach(r=>{
      const p=r.product||'Other'
      if(!map[p]) map[p]={revenue:0,admissions:0}
      map[p].revenue+=parseFloat(r.revenue)||0
      if(isAdmissionRow(r, classroomCatsSet)) map[p].admissions++
    })
    const total=Object.values(map).reduce((s,v)=>s+v.revenue,0)
    return Object.entries(map).map(([p,v])=>({product:p,...v,share:total>0?(v.revenue/total*100).toFixed(1):0}))
      .sort((a,b)=>b.revenue-a.revenue)
  },[salesData])

  const total = mix.reduce((s,p)=>s+p.revenue,0)

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
      <h3 className="text-sm font-bold text-gray-800 mb-1">Product Mix</h3>
      <p className="text-xs text-gray-400 mb-4">Online sales by product</p>
      <div className="space-y-3">
        {mix.filter(p=>p.revenue>0).map(p=>(
          <div key={p.product}>
            <div className="flex items-center justify-between mb-1">
              <ProductDot product={p.product}/>
              <div className="flex items-center gap-3">
                <span className="text-xs font-bold text-gray-800">{fmtR(p.revenue)}</span>
                <span className="text-xs text-gray-400 w-10 text-right">{p.share}%</span>
              </div>
            </div>
            <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
              <div className="h-full rounded-full transition-all" style={{width:`${p.share}%`,background:PROD_COLOR[p.product]||'#94a3b8'}}/>
            </div>
            {p.admissions>0&&<p className="text-[10px] text-gray-400 mt-0.5">{p.admissions} admissions · ARPU: {p.admissions>0?formatARPU(Math.round(p.revenue/p.admissions)):'—'}</p>}
          </div>
        ))}
      </div>
    </div>
  )
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function OnlineTeamPage() {
  const { classroomCats, financialYears } = useConfig()
  const classroomCatsSet = useMemo(() => new Set((classroomCats || []).map(c => c.trim().toLowerCase())), [classroomCats])
  const safeCatsSet = useMemo(() => {
    if (!classroomCatsSet) return new Set()
    if (classroomCatsSet instanceof Set) return classroomCatsSet
    return new Set(Array.isArray(classroomCatsSet) ? classroomCatsSet : [])
  }, [classroomCatsSet])
  const defaultFY = (financialYears || [])[0] || 'FY 26 - 27'
  const [fy, setFY] = useState(defaultFY)
  const [months,  setMonths]  = useState([])           // empty = all months
  const [view,    setView]    = useState('leaderboard') // leaderboard | trend | products
  const [selectedTeams, setSelectedTeams] = useState([])

  // useSalesData provides RBAC-filtered + cached data for all FYs
  const { rawData, loading, error } = useSalesData({})

  // Online teams metadata — fetched once for team pill buttons only
  const [teams, setTeams] = useState([])
  useEffect(() => {
    supabase
      .from('online_teams')
      .select('*')
      .eq('is_active', true)
      .order('name')
      .then(({ data }) => {
        if (!data) return
        // Show only teams that appear in actual RBAC-filtered data
        const visibleNames = new Set(
          (rawData || [])
            .filter(r => r.cocoFofo === 'Online')
            .map(r => r.centre)
        )
        setTeams(data.filter(t => visibleNames.has(t.name)))
      })
  }, [rawData])

  // Derive prev FY display string from selected FY
  const prevFYDisplay = useMemo(() => {
    const m = fy?.match(/FY (\d{2}) - (\d{2})/)
    if (!m) return null
    return `FY ${parseInt(m[1])-1} - ${parseInt(m[2])-1}`
  }, [fy])

  // Filter rawData for online rows by selected FY
  const sales = useMemo(() =>
    (rawData || []).filter(r =>
      r.cocoFofo === 'Online' && r.financialYear === fy
    )
  , [rawData, fy])

  // Previous FY online rows
  const prev = useMemo(() =>
    prevFYDisplay
      ? (rawData || []).filter(r =>
          r.cocoFofo === 'Online' && r.financialYear === prevFYDisplay
        )
      : []
  , [rawData, prevFYDisplay])

  // Apply month filter
  const filteredSales = useMemo(()=>
    months.length===0 ? sales : sales.filter(r=>months.includes(r.monthLabel))
  ,[sales,months])

  const filteredPrev = useMemo(()=>
    months.length===0 ? prev : prev.filter(r=>months.includes(r.monthLabel))
  ,[prev,months])

  // Aggregate totals
  const current  = useMemo(()=>aggregateRows(filteredSales, safeCatsSet),[filteredSales, safeCatsSet])
  const previous = useMemo(()=>aggregateRows(filteredPrev, safeCatsSet),[filteredPrev, safeCatsSet])
  const arpu     = current.admissions>0 ? Math.round(current.revenue/current.admissions) : 0
  const prevArpu = previous.admissions>0 ? Math.round(previous.revenue/previous.admissions) : 0

  // Counsellor leaderboard — group by online_team (key field)
  const counsellorList = useMemo(()=>{
    const map={}
    filteredSales.forEach(r=>{
      const key = getCounsellor(r)
      if(!map[key]) map[key]={name:key,revenue:0,admissions:0,byProduct:{}}
      map[key].revenue+=parseFloat(r.revenue)||0
      if(isAdmissionRow(r, safeCatsSet)) map[key].admissions++
      const p=r.product||'Other'
      if(!map[key].byProduct[p]) map[key].byProduct[p]={revenue:0,admissions:0}
      map[key].byProduct[p].revenue+=parseFloat(r.revenue)||0
      if(isAdmissionRow(r, safeCatsSet)) map[key].byProduct[p].admissions++
    })
    const prevMap={}
    filteredPrev.forEach(r=>{
      const key=getCounsellor(r)
      if(!prevMap[key]) prevMap[key]={revenue:0,admissions:0}
      prevMap[key].revenue+=parseFloat(r.revenue)||0
      if(isAdmissionRow(r, safeCatsSet)) prevMap[key].admissions++
    })
    const allCounsellors = Object.values(map)
      .map(c=>({...c,prevRevenue:prevMap[c.name]?.revenue||0,prevAdmissions:prevMap[c.name]?.admissions||0}))
      .sort((a,b)=>b.revenue-a.revenue)
    return selectedTeams.length === 0
      ? allCounsellors
      : allCounsellors.filter(c => selectedTeams.includes(c.name))
  },[filteredSales,filteredPrev, safeCatsSet, selectedTeams])

  const activeCounsellors = counsellorList.filter(c=>c.revenue>0).length

  // Month picker
  const toggleMonth = m => setMonths(prev => prev.includes(m) ? prev.filter(x=>x!==m) : [...prev,m])

  return (
    <div className="p-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h2 className="text-base font-bold text-gray-800">Online HO Team</h2>
          <p className="text-xs text-gray-400 mt-0.5">
            {sales.length.toLocaleString()} online sales records
            {months.length>0 && <span className="ml-2 text-indigo-600 font-semibold">Months: {months.join(', ')}</span>}
            {selectedTeams.length>0 && <span className="ml-2 text-indigo-600 font-semibold">Teams: {selectedTeams.map(t=>t.replace(' Online','')).join(', ')}</span>}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {/* Team filter pills */}
          <div className="w-full flex items-center gap-2 flex-wrap mb-1">
            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Teams:</span>
            <button
              onClick={() => setSelectedTeams([])}
              className={`px-2 py-1 text-[10px] font-bold rounded-md transition-all
                ${selectedTeams.length === 0
                  ? 'bg-indigo-600 text-white'
                  : 'bg-gray-100 text-gray-500 hover:bg-gray-200'}`}>
              All Teams
            </button>
            {teams.filter(t => t.is_active).map(t => (
              <button key={t.name}
                onClick={() => setSelectedTeams(prev =>
                  prev.includes(t.name)
                    ? prev.filter(x => x !== t.name)
                    : [...prev, t.name]
                )}
                className={`px-2 py-1 text-[10px] font-bold rounded-md transition-all
                  ${selectedTeams.includes(t.name)
                    ? 'bg-indigo-600 text-white'
                    : 'bg-gray-100 text-gray-500 hover:bg-gray-200'}`}>
                {t.name.replace(' Online', '')}
              </button>
            ))}
          </div>
          {/* Month quick filters */}
          <div className="flex gap-1 flex-wrap">
            {FY_MONTHS.map(m=>(
              <button key={m} onClick={()=>toggleMonth(m)}
                className={`px-2 py-1 text-[10px] font-bold rounded-md transition-all ${months.includes(m)?'bg-indigo-600 text-white':'bg-gray-100 text-gray-500 hover:bg-gray-200'}`}>
                {m}
              </button>
            ))}
            {months.length>0&&<button onClick={()=>setMonths([])} className="px-2 py-1 text-[10px] font-bold text-red-500 bg-red-50 rounded-md">×Clear</button>}
          </div>
          <select value={fy} onChange={e=>setFY(e.target.value)}
            className="text-xs border border-gray-200 rounded-lg px-3 py-1.5 bg-white text-gray-700 font-semibold">
            {(financialYears||[]).map(f=><option key={f} value={f}>{f}</option>)}
          </select>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-24">
          <div className="text-center">
            <div className="w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto mb-3"/>
            <p className="text-sm text-gray-500">Loading online team data…</p>
            <p className="text-xs text-gray-400 mt-1">May take a moment (18k+ rows)</p>
          </div>
        </div>
      ) : error ? (
        <div className="bg-red-50 border border-red-200 rounded-xl p-5 text-center">
          <p className="text-red-700 font-semibold mb-1">Failed to load</p>
          <p className="text-sm text-red-500">{error}</p>
        </div>
      ) : (
        <>
          {/* KPI Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
            {[
              {label:'Online Revenue',     val:fmtR(current.revenue),         sub:<GrowthBadge curr={current.revenue} prev={previous.revenue}/>,     dot:'bg-indigo-500'},
              {label:'Admissions',         val:fmtN(current.admissions),      sub:<GrowthBadge curr={current.admissions} prev={previous.admissions}/>, dot:'bg-violet-500'},
              {label:'ARPU',               val:arpu > 0 ? formatARPU(arpu) : '—', sub:<GrowthBadge curr={arpu} prev={prevArpu}/>,                      dot:'bg-emerald-500'},
              {label:'Active Counsellors', val:activeCounsellors.toString(),  sub:<span className="text-xs text-gray-400">{counsellorList.length} total</span>, dot:'bg-amber-500'},
            ].map(({label,val,sub,dot})=>(
              <div key={label} className="bg-white rounded-xl border border-gray-100 shadow-sm px-5 py-4">
                <div className="flex items-center gap-2 mb-1">
                  <div className={`w-2 h-2 rounded-full ${dot}`}/>
                  <p className="text-xs text-gray-400 font-medium">{label}</p>
                </div>
                <p className="text-xl font-bold text-gray-800">{val}</p>
                <div className="mt-0.5">{sub}</div>
              </div>
            ))}
          </div>

          {/* No data warning */}
          {current.revenue === 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-5 py-3 mb-4">
              <p className="text-amber-800 font-semibold text-sm">⚠️ No revenue data for {fy}</p>
              <p className="text-amber-600 text-xs mt-0.5">
                Fetched {sales.length} online rows. Check if <code className="bg-amber-100 px-1 rounded">revenue</code> column is populated in Supabase for this FY.
                Run: <code className="bg-amber-100 px-1 rounded">SELECT COUNT(*), SUM(revenue) FROM sales WHERE fy='{toStoredFY(fy)}' AND attribution_type='Online';</code>
              </p>
            </div>
          )}

          {/* View tabs */}
          <div className="flex gap-2 mb-4">
            {[['leaderboard','🏆 Counsellors'],['products','📦 Products'],['trend','📈 Monthly']].map(([v,l])=>(
              <button key={v} onClick={()=>setView(v)}
                className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-all ${view===v?'bg-indigo-600 text-white border-indigo-600 shadow-sm':'bg-white text-gray-500 border-gray-200 hover:border-gray-300'}`}>
                {l}
              </button>
            ))}
          </div>

          {/* Leaderboard */}
          {view==='leaderboard' && (
            <div>
              {teams.length===0&&counsellorList.length>0&&(
                <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-2 mb-3 text-xs text-blue-700">
                  ℹ️ Counsellor hierarchy not yet configured. Contact admin to set up team structure → TL → Counsellor hierarchy
                </div>
              )}
              <div>
                {counsellorList.filter(c=>c.revenue>0).map((c,i)=>(
                  <CounsellorCard key={c.name} name={c.name} data={c} prevData={{revenue:c.prevRevenue,admissions:c.prevAdmissions}} rank={i+1}/>
                ))}
                {counsellorList.filter(c=>c.revenue===0).length>0&&(
                  <details className="mt-3">
                    <summary className="text-xs text-gray-400 cursor-pointer hover:text-gray-600">
                      + {counsellorList.filter(c=>c.revenue===0).length} counsellors with ₹0 revenue
                    </summary>
                    <div className="mt-2 space-y-1">
                      {counsellorList.filter(c=>c.revenue===0).map(c=>(
                        <div key={c.name} className="flex items-center justify-between px-4 py-2 bg-gray-50 rounded-lg text-xs text-gray-400">
                          <span>{c.name}</span><span>₹0</span>
                        </div>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            </div>
          )}

          {/* Products */}
          {view==='products' && <ProductMixView salesData={filteredSales}/>}

          {/* Monthly Trend */}
          {view==='trend' && <MonthlyTrend salesData={sales} prevData={prev} fy={fy} classroomCats={safeCatsSet}/>}
        </>
      )}
    </div>
  )
}
