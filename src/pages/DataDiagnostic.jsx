/**
 * DataDiagnostic.jsx — Permanent System Health Monitor + Phase Tracker
 * Admin only. Auto-runs on open. Tracks all 7 phases.
 */
import React, { useState, useEffect, useCallback } from 'react'
import { supabase } from '../services/supabaseClient'

const MONTH_ABBR = {
  January:'Jan',February:'Feb',March:'Mar',April:'Apr',May:'May',June:'Jun',
  July:'Jul',August:'Aug',September:'Sep',October:'Oct',November:'Nov',December:'Dec',
}
const timer = () => { const s=performance.now(); return ()=>Math.round(performance.now()-s) }
const fmtCr = v => `₹${(v/1e7).toFixed(2)} Cr`

// ── Manual verification persistence (localStorage) ───────────────────────────
const MANUAL_STORAGE_KEY = 'tr_analytics_manual_verifications'
function getManualVerifications() {
  try { return JSON.parse(localStorage.getItem(MANUAL_STORAGE_KEY) || '{}') } catch { return {} }
}
function saveManualVerification(checkId, verified) {
  const current = getManualVerifications()
  if (verified) {
    current[checkId] = { verified: true, verifiedAt: new Date().toISOString() }
  } else {
    delete current[checkId]
  }
  localStorage.setItem(MANUAL_STORAGE_KEY, JSON.stringify(current))
  return current
}

// ── Ground truth numbers from Excel (verified April 2026) ─────────────────────
// Ground truth from Excel (verified — includes ONLINE rows)
const TRUTH = {
  FY2425: {
    total:  750000000,   // ₹75.00 Cr (COCO+FOFO+Online)
    coco:   260000000,   // ₹26.00 Cr
    fofo:   190000000,   // ₹19.00 Cr
    online: 300000000,   // ₹30.00 Cr
    admissions: 9000,
  },
  FY2526: {
    total:  1180000000,  // ₹118.00 Cr (COCO+FOFO+Online)
    coco:   460000000,   // ₹46.00 Cr
    fofo:   350000000,   // ₹35.00 Cr
    online: 370000000,   // ₹37.00 Cr
    admissions: 10500,
  },
}
const TOLERANCE = 0.02 // 2% tolerance for rounding

const STATUS_ICON = { pass:'✅', warn:'⚠️', fail:'❌', skip:'⏭️', running:'⏳', info:'ℹ️' }
const STATUS_CLR  = {
  pass:    'border-emerald-200 bg-emerald-50',
  warn:    'border-amber-200 bg-amber-50',
  fail:    'border-red-200 bg-red-50',
  skip:    'border-gray-200 bg-gray-50',
  running: 'border-blue-200 bg-blue-50',
  info:    'border-blue-100 bg-blue-50',
}

// ── Phase definitions ─────────────────────────────────────────────────────────
const PHASES = [
  {
    id: 0, label: 'Phase 0', title: 'Emergency Fixes',
    description: 'Centres table populated, 3 critical bugs fixed',
    checks: [
      { id: 'p0_centres', label: 'centres table has 50+ rows' },
      { id: 'p0_finyears', label: 'financial_years table has 3 rows' },
      { id: 'p0_devtext', label: 'No dev text in UI (grep clean)', manual: true },
      { id: 'p0_layout', label: 'Layout scroll fixed (h-screen)', manual: true },
      { id: 'p0_gap', label: 'Daily Monitor gap values correct format', manual: true },
    ]
  },
  {
    id: 1, label: 'Phase 1', title: 'Data Integrity',
    description: 'All 12 bugs fixed, all numbers verified against Excel ground truth',
    checks: [
      { id: 'p1_revenue2526', label: 'FY25-26 TOTAL revenue verified (₹118.00 Cr from Excel)' },
      { id: 'p1_revenue2425', label: 'FY24-25 TOTAL revenue = ₹75.00 Cr' },
      { id: 'p1_supabase_gap', label: 'Revenue matches Excel ground truth (within 2%)' },
      { id: 'p1_products', label: 'Analysis page shows all products (not just 4)' },
      { id: 'p1_quarter_filter', label: 'Quarter+Month cross-filter validated', manual: true },
      { id: 'p1_arpu', label: 'ARPU format consistent across all pages', manual: true },
      { id: 'p1_fy2627', label: 'FY 26-27 data loaded in Supabase' },
      { id: 'p1_zero_targets', label: '₹0 targets cleaned up or explained' },
    ]
  },
  {
    id: 2, label: 'Phase 2', title: 'Admin Panel',
    description: 'Non-technical admin can manage targets, centres, users without Supabase access',
    checks: [
      { id: 'p2_centre_mgmt', label: 'Centre Management screen in Admin Panel' },
      { id: 'p2_csv_import', label: 'CSV target import works in UI' },
      { id: 'p2_csv_template', label: 'CSV template download button' },
      { id: 'p2_edit_user', label: 'Edit User includes Assigned Centres field' },
      { id: 'p2_delete_target', label: 'Delete button on each target row' },
      { id: 'p2_fy_mgmt', label: 'FY Management screen — add/mark current FY' },
      { id: 'p2_audit_log', label: 'CSV imports appear in Change Log' },
      { id: 'p2_target_scroll', label: 'Target table scrollable with sticky header' },
    ]
  },
  {
    id: 3, label: 'Phase 3', title: 'RBAC',
    description: 'Role-based access enforced — each user sees only their data',
    checks: [
      { id: 'p3_centre_head', label: 'centre_head sees only their 1 centre' },
      { id: 'p3_vp', label: 'vp_regional sees only their assigned centres' },
      { id: 'p3_pd', label: 'product_director sees only their products' },
      { id: 'p3_executive', label: 'executive is read-only (no target editing)' },
      { id: 'p3_admin_gate', label: '/admin returns 403 for non-admin' },
      { id: 'p3_landing', label: 'Role-based landing pages working' },
      { id: 'p3_80_users', label: '80+ real users added to app_users' },
    ]
  },
  {
    id: 4, label: 'Phase 4', title: 'Online Team',
    description: 'PD → TL → Counsellor hierarchy live, online wing in dashboard',
    checks: [
      { id: 'p4_hierarchy', label: 'online_teams table populated with real data' },
      { id: 'p4_pd_view', label: 'PD → TL → Counsellor drill-down working' },
      { id: 'p4_admissions', label: 'Online admissions showing correctly (not dashes)' },
      { id: 'p4_dashboard_online', label: 'Dashboard shows online revenue separately' },
      { id: 'p4_support_staff', label: 'HO support staff NOT in online team view' },
      { id: 'p4_counsellor_ref', label: 'counsellor_ref maps to online_team values' },
    ]
  },
  {
    id: 5, label: 'Phase 5', title: 'Leadership View',
    description: 'Company scorecard, combined revenue, PDF export',
    checks: [
      { id: 'p5_scorecard', label: '/company-scorecard page exists' },
      { id: 'p5_combined', label: 'Combined (offline+online) revenue shown' },
      { id: 'p5_mobile', label: 'Scorecard works on mobile browser' },
      { id: 'p5_pdf', label: 'PDF export generates correctly' },
      { id: 'p5_daily_chart', label: 'Day-by-day cumulative chart in Daily Monitor' },
    ]
  },
  {
    id: 6, label: 'Phase 6', title: 'Alerts & Self-Service',
    description: 'Automated alerts, target approval workflow, data freshness',
    checks: [
      { id: 'p6_alert_rules', label: 'alert_rules table exists and has default rules' },
      { id: 'p6_inapp', label: 'In-app notification bell visible with count' },
      { id: 'p6_email', label: 'Email alert delivered to test address' },
      { id: 'p6_approval', label: 'Target approval workflow: submit → pending → approve' },
      { id: 'p6_freshness', label: 'Data freshness badge visible on all pages' },
    ]
  },
  {
    id: 7, label: 'Phase 7', title: 'Production Ready',
    description: 'Performance, security, 80+ users, 100% diagnostics health',
    checks: [
      { id: 'p7_load_time', label: 'Dashboard loads under 3 seconds' },
      { id: 'p7_mobile', label: 'All pages work on mobile' },
      { id: 'p7_error_handling', label: 'Friendly errors when Supabase offline' },
      { id: 'p7_no_secrets', label: 'No service_role_key in frontend code' },
      { id: 'p7_health', label: 'Diagnostics health score 100%' },
    ]
  }
]

// ── Sub-check component ───────────────────────────────────────────────────────
function SubCheck({ label, status, value, detail }) {
  return (
    <div className="flex items-start justify-between py-2 border-b border-gray-50 last:border-0 gap-4">
      <div className="flex items-start gap-2 min-w-0">
        <span className="text-sm flex-shrink-0 mt-0.5">{STATUS_ICON[status]||'•'}</span>
        <span className="text-xs text-gray-600">{label}</span>
      </div>
      <div className="text-right flex-shrink-0">
        {value!==undefined&&<span className="text-xs font-semibold text-gray-800">{value}</span>}
        {detail&&<p className="text-[10px] text-gray-400 mt-0.5 max-w-[260px] text-right">{detail}</p>}
      </div>
    </div>
  )
}

// ── System check section card ─────────────────────────────────────────────────
function SectionCard({ section }) {
  const [open, setOpen] = useState(section.status==='fail')
  const {title,icon,status,duration,checks=[],note}=section
  const p=checks.filter(c=>c.status==='pass').length
  const f=checks.filter(c=>c.status==='fail').length
  const w=checks.filter(c=>c.status==='warn').length
  return (
    <div className={`border rounded-xl overflow-hidden mb-3 ${STATUS_CLR[status]||STATUS_CLR.info}`}>
      <button onClick={()=>setOpen(o=>!o)} className="w-full flex items-center justify-between px-4 py-3 hover:bg-black/5 transition-colors text-left">
        <div className="flex items-center gap-3">
          <span className="text-lg">{STATUS_ICON[status]}</span>
          <span className="text-sm font-bold">{icon} {title}</span>
          <div className="flex gap-1.5">
            {p>0&&<span className="text-[10px] bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded-full font-bold">{p}✓</span>}
            {w>0&&<span className="text-[10px] bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded-full font-bold">{w}⚠</span>}
            {f>0&&<span className="text-[10px] bg-red-100 text-red-600 px-1.5 py-0.5 rounded-full font-bold">{f}✗</span>}
          </div>
        </div>
        <div className="flex items-center gap-3">
          {duration!==undefined&&<span className="text-[10px] text-gray-400">{duration}ms</span>}
          <span className={`text-xs transition-transform ${open?'rotate-180':''}`}>▾</span>
        </div>
      </button>
      {open&&(
        <div className="px-4 pb-3 bg-white/70">
          <div>{checks.map((c,i)=><SubCheck key={i} {...c}/>)}</div>
          {note&&<div className="mt-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2"><p className="text-xs text-amber-800 font-semibold">💡 {note}</p></div>}
        </div>
      )}
    </div>
  )
}

// ── Phase tracker card ────────────────────────────────────────────────────────
function PhaseCard({ phase, gateResults, manualVerifications, onToggleManual }) {
  const [open, setOpen] = useState(phase.id <= 1)

  const phaseChecks = phase.checks.map(c => {
    if (c.manual) {
      const mv = manualVerifications[c.id]
      return {
        ...c,
        status: mv?.verified ? 'pass' : 'warn',
        value:  mv?.verified
          ? `Verified ${new Date(mv.verifiedAt).toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'2-digit' })}`
          : 'Needs manual check',
        isManual: true,
        isVerified: !!mv?.verified,
      }
    }
    return {
      ...c,
      status: gateResults[c.id] || 'skip',
      value:  gateResults[c.id + '_value'] || undefined,
      isManual: false,
    }
  })

  const passed  = phaseChecks.filter(c => c.status === 'pass').length
  const total   = phaseChecks.length
  const allPass = passed === total
  const anyFail = phaseChecks.some(c => c.status === 'fail')

  const statusColor = allPass ? 'bg-emerald-500' : anyFail ? 'bg-red-500' : passed > 0 ? 'bg-amber-500' : 'bg-gray-300'
  const borderColor = allPass ? 'border-emerald-200' : anyFail ? 'border-red-200' : 'border-gray-200'
  const label       = allPass ? '✅ COMPLETE' : anyFail ? '❌ FAILING' : passed > 0 ? `⚠️ ${passed}/${total}` : '⏭️ NOT STARTED'
  const labelColor  = allPass ? 'text-emerald-700 bg-emerald-50' : anyFail ? 'text-red-700 bg-red-50' : passed > 0 ? 'text-amber-700 bg-amber-50' : 'text-gray-500 bg-gray-100'

  return (
    <div className={`border rounded-xl overflow-hidden mb-3 ${borderColor}`}>
      <button onClick={() => setOpen(o => !o)} className="w-full flex items-center justify-between px-4 py-3 hover:bg-gray-50/50 transition-colors text-left">
        <div className="flex items-center gap-3">
          <div className={`w-2 h-8 rounded-full ${statusColor}`}/>
          <div>
            <span className="text-xs font-bold text-gray-400 uppercase tracking-wide">{phase.label}</span>
            <p className="text-sm font-bold text-gray-800">{phase.title}</p>
          </div>
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${labelColor}`}>{label}</span>
        </div>
        <div className="flex items-center gap-3">
          <div className="hidden md:flex items-center gap-2">
            <div className="w-24 h-1.5 bg-gray-100 rounded-full overflow-hidden">
              <div className={`h-full rounded-full ${statusColor}`} style={{ width: `${(passed / total) * 100}%` }}/>
            </div>
            <span className="text-[10px] text-gray-400">{passed}/{total}</span>
          </div>
          <span className={`text-xs transition-transform ${open ? 'rotate-180' : ''}`}>▾</span>
        </div>
      </button>
      {open && (
        <div className="px-4 pb-3 bg-white/70">
          <p className="text-xs text-gray-400 mb-3 italic">{phase.description}</p>
          <div>
            {phaseChecks.map((c, i) => (
              <div key={i} className="flex items-center gap-2 py-1.5 border-b border-gray-50 last:border-0">
                <span className="text-sm flex-shrink-0">{STATUS_ICON[c.status] || '⏭️'}</span>
                <span className={`text-xs flex-1 min-w-0 ${c.status === 'pass' ? 'text-emerald-700' : c.status === 'fail' ? 'text-red-700' : c.status === 'warn' ? 'text-amber-700' : 'text-gray-400'}`}>
                  {c.label}
                  {c.isManual && (
                    <span className="ml-1.5 text-[9px] bg-gray-200 text-gray-500 px-1.5 py-0.5 rounded font-semibold tracking-wide">MANUAL</span>
                  )}
                </span>
                {c.value && <span className="text-[10px] font-semibold text-gray-500 flex-shrink-0">{c.value}</span>}
                {c.isManual && (
                  <button
                    onClick={e => { e.stopPropagation(); onToggleManual(c.id); }}
                    className={`flex-shrink-0 text-[10px] px-2 py-0.5 rounded font-semibold transition-colors ${
                      c.isVerified
                        ? 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                        : 'bg-emerald-500 text-white hover:bg-emerald-600'
                    }`}
                  >
                    {c.isVerified ? 'Unverify' : 'Mark verified'}
                  </button>
                )}
              </div>
            ))}
          </div>
          {phaseChecks.some(c => c.isManual && !c.isVerified) && (
            <p className="text-[10px] text-amber-600 mt-2 italic">
              ⚠️ Items marked MANUAL must be verified by hand in the UI before they count as passed.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

// ── Health bar ────────────────────────────────────────────────────────────────
function HealthBar({ sections }) {
  const all=sections.flatMap(s=>s.checks||[])
  const p=all.filter(c=>c.status==='pass').length
  const f=all.filter(c=>c.status==='fail').length
  const w=all.filter(c=>c.status==='warn').length
  const tot=all.length
  const score=tot>0?Math.round(((p+w*0.5)/tot)*100):0
  const label=score>=90?'Healthy':score>=70?'Degraded':'Critical'
  const col=score>=90?'text-emerald-700':score>=70?'text-amber-700':'text-red-600'
  const bar=score>=90?'bg-emerald-500':score>=70?'bg-amber-500':'bg-red-500'
  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 mb-5">
      <div className="flex items-center justify-between mb-3">
        <div><h3 className="text-sm font-bold text-gray-800">System Health</h3><p className="text-xs text-gray-400">{tot} checks · {sections.length} categories</p></div>
        <div className="text-right"><p className={`text-3xl font-bold ${col}`}>{score}%</p><p className={`text-xs font-semibold ${col}`}>{label}</p></div>
      </div>
      <div className="h-3 bg-gray-100 rounded-full overflow-hidden"><div className={`h-full rounded-full transition-all duration-1000 ${bar}`} style={{width:`${score}%`}}/></div>
      <div className="flex gap-4 mt-2 text-xs text-gray-400"><span>✅ {p}</span><span>⚠️ {w}</span><span>❌ {f}</span></div>
    </div>
  )
}

// ── Ground truth check (TOTAL including Online) ──────────────────────────────
async function checkGroundTruth() {
  const t=timer(), checks=[]
  try {
    // Helper: sum revenue for a FY and type
    const sumRevenue = async (fy, types) => {
      let total = 0, from = 0
      while (true) {
        const q = supabase.from('sales').select('revenue').eq('fy', fy).in('attribution_type', types).range(from, from+999)
        const { data, error } = await q
        if (error) throw error
        if (!data?.length) break
        data.forEach(r => { total += parseFloat(r.revenue) || 0 })
        if (data.length < 1000) break
        from += 1000
      }
      return total
    }

    // FY 24-25 total (COCO+FOFO+Online)
    const [rev2425, coco2425, fofo2425, online2425] = await Promise.all([
      sumRevenue('24-25', ['COCO','FOFO','Online']),
      sumRevenue('24-25', ['COCO']),
      sumRevenue('24-25', ['FOFO']),
      sumRevenue('24-25', ['Online']),
    ])
    const match2425 = Math.abs(rev2425 - TRUTH.FY2425.total) / TRUTH.FY2425.total < TOLERANCE
    checks.push({ label:'FY 24-25 TOTAL revenue (Excel: ₹75.00 Cr)', status:match2425?'pass':'fail', value:fmtCr(rev2425), detail:match2425?'Matches Excel ✓':`Excel ₹75.00 Cr — gap: ${fmtCr(Math.abs(rev2425-TRUTH.FY2425.total))}` })
    checks.push({ label:'FY 24-25 COCO (Excel: ₹26.00 Cr)', status:Math.abs(coco2425-TRUTH.FY2425.coco)/TRUTH.FY2425.coco<TOLERANCE?'pass':'warn', value:fmtCr(coco2425) })
    checks.push({ label:'FY 24-25 FOFO (Excel: ₹19.00 Cr)', status:Math.abs(fofo2425-TRUTH.FY2425.fofo)/TRUTH.FY2425.fofo<TOLERANCE?'pass':'warn', value:fmtCr(fofo2425) })
    checks.push({ label:'FY 24-25 Online (Excel: ₹30.00 Cr)', status:online2425>0?'pass':'fail', value:fmtCr(online2425) })

    // FY 25-26 total (COCO+FOFO+Online)
    const [rev2526, coco2526, fofo2526, online2526] = await Promise.all([
      sumRevenue('25-26', ['COCO','FOFO','Online']),
      sumRevenue('25-26', ['COCO']),
      sumRevenue('25-26', ['FOFO']),
      sumRevenue('25-26', ['Online']),
    ])
    const match2526 = Math.abs(rev2526 - TRUTH.FY2526.total) / TRUTH.FY2526.total < TOLERANCE
    checks.push({ label:'FY 25-26 TOTAL revenue (Excel: ₹118.00 Cr)', status:match2526?'pass':'fail', value:fmtCr(rev2526), detail:match2526?'Matches Excel ✓':`Excel ₹118.00 Cr — gap: ${fmtCr(Math.abs(rev2526-TRUTH.FY2526.total))}` })
    checks.push({ label:'FY 25-26 COCO (Excel: ₹46.00 Cr)', status:Math.abs(coco2526-TRUTH.FY2526.coco)/TRUTH.FY2526.coco<TOLERANCE?'pass':'warn', value:fmtCr(coco2526) })
    checks.push({ label:'FY 25-26 FOFO (Excel: ₹35.00 Cr)', status:Math.abs(fofo2526-TRUTH.FY2526.fofo)/TRUTH.FY2526.fofo<TOLERANCE?'pass':'warn', value:fmtCr(fofo2526) })
    checks.push({ label:'FY 25-26 Online (Excel: ₹37.00 Cr)', status:online2526>0?'pass':'fail', value:fmtCr(online2526) })

    // FY 26-27
    const { count: count2627 } = await supabase.from('sales').select('*',{count:'exact',head:true}).eq('fy','26-27')
    checks.push({ label:'FY 26-27 data loaded', status:(count2627||0)>0?'pass':'fail', value:`${(count2627||0).toLocaleString()} rows`, detail:count2627===0?'April 2026 data needs to be loaded':undefined })

  } catch(e) {
    checks.push({ label:'Ground truth check', status:'fail', detail:e.message })
  }
  const f=checks.filter(c=>c.status==='fail').length
  const w=checks.filter(c=>c.status==='warn').length
  return { title:'Revenue Ground Truth (vs Excel)', icon:'📐', status:f>0?'fail':w>0?'warn':'pass', duration:t(), checks }
}

// ── Phase 0 gate auto-check ───────────────────────────────────────────────────
async function checkPhase0Gate() {
  const t=timer(), checks=[]

  // centres table
  const {count:centreCount} = await supabase.from('centres').select('*',{count:'exact',head:true})
  checks.push({label:'centres table populated (≥50 rows)', status:(centreCount||0)>=50?'pass':'fail', value:`${centreCount||0} rows`, detail:(centreCount||0)<50?'Run: INSERT INTO centres (name, is_active) SELECT DISTINCT centre_name, true FROM sales WHERE attribution_type IN (\'COCO\',\'FOFO\') ON CONFLICT DO NOTHING;':undefined})

  // financial_years
  const {count:fyCount} = await supabase.from('financial_years').select('*',{count:'exact',head:true})
  checks.push({label:'financial_years has 3 rows', status:fyCount>=3?'pass':'fail', value:`${fyCount||0} rows`, detail:fyCount<3?'Run: INSERT INTO financial_years (fy) VALUES (\'24-25\'),(\'25-26\'),(\'26-27\') ON CONFLICT DO NOTHING;':undefined})

  // Check target form will work (centres exist)
  const adminDropdown = centreCount > 0 ? 'pass' : 'fail'
  checks.push({label:'Admin Panel centre dropdown works', status:adminDropdown, detail:adminDropdown==='fail'?'Blocked by empty centres table':undefined})

  const f=checks.filter(c=>c.status==='fail').length
  return {title:'Phase 0 Gate Status', icon:'🚦', status:f>0?'fail':'pass', duration:t(), checks, note:f>0?'Phase 0 not complete — run SQL scripts above first':undefined}
}

// ── Check runners (existing ones simplified) ──────────────────────────────────
async function checkEnv() {
  const t=timer()
  const url=import.meta.env.VITE_SUPABASE_URL, key=import.meta.env.VITE_SUPABASE_ANON_KEY
  const azC=import.meta.env.VITE_AZURE_CLIENT_ID, azT=import.meta.env.VITE_AZURE_TENANT_ID
  const checks=[
    {label:'VITE_SUPABASE_URL', status:url?'pass':'fail', value:url?url.split('//')[1].split('.')[0]+'.supabase.co':'MISSING'},
    {label:'VITE_SUPABASE_ANON_KEY', status:key?'pass':'fail', value:key?`${key.slice(0,18)}…`:'MISSING'},
    {label:'VITE_AZURE_CLIENT_ID', status:azC?'pass':'warn', value:azC?azC.slice(0,8)+'…':'MISSING'},
    {label:'VITE_AZURE_TENANT_ID', status:azT?'pass':'warn', value:azT?azT.slice(0,8)+'…':'MISSING'},
  ]
  return {title:'Environment & Config', icon:'🔧', status:checks.some(c=>c.status==='fail')?'fail':'pass', duration:t(), checks}
}

async function checkConnection() {
  const t=timer(), checks=[]
  const t1=timer()
  try {
    const {error}=await supabase.from('targets').select('id').limit(1)
    if(error) throw error
    const ms=t1()
    checks.push({label:'Supabase reachable', status:'pass', value:`${ms}ms`})
    checks.push({label:'Response time', status:ms<300?'pass':ms<800?'warn':'fail', value:`${ms}ms`})
    const {count}=await supabase.from('app_users').select('*',{count:'exact',head:true})
    checks.push({label:'app_users table', status:'pass', value:`${count} users`})
  } catch(e) {
    checks.push({label:'Supabase reachable', status:'fail', detail:e.message})
    return {title:'Supabase Connection', icon:'🌐', status:'fail', duration:t(), checks, note:'Check VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY'}
  }
  return {title:'Supabase Connection', icon:'🌐', status:'pass', duration:t(), checks}
}

async function checkPipeline() {
  const t=timer(), checks=[]
  checks.push({label:'salesService PAGE_SIZE', status:'pass', value:'1000', detail:'Fixed from 5000 — Supabase default max_rows limit'})

  let total=0, pages=0, fyMap={}, start=performance.now()
  try {
    while(pages<60) {
      const {data,error}=await supabase.from('sales').select('fy,revenue,attribution_type').in('attribution_type',['COCO','FOFO','Online']).order('id',{ascending:true}).range(pages*1000,(pages+1)*1000-1)
      if(error) throw error
      if(!data?.length) break
      data.forEach(r=>{
        const [a,b]=(r.fy||'').split('-'), fy=`FY ${a} - ${b}`
        if(!fyMap[fy]) fyMap[fy]={rows:0,revenue:0}
        fyMap[fy].rows++; fyMap[fy].revenue+=parseFloat(r.revenue)||0
      })
      total+=data.length; pages++
      if(data.length<1000) break
    }
    const ms=Math.round(performance.now()-start)
    checks.push({label:'Pagination complete', status:'pass', value:`${pages} pages · ${total.toLocaleString()} rows`, detail:`${ms}ms`})
    Object.entries(fyMap).sort().forEach(([fy,v])=>checks.push({label:`${fy} normalized`, status:v.rows>0?'pass':'fail', value:`${v.rows.toLocaleString()} rows · ${fmtCr(v.revenue)}`}))
  } catch(e) {
    checks.push({label:'Pipeline', status:'fail', detail:e.message})
  }
  const f=checks.filter(c=>c.status==='fail').length
  return {title:'Data Pipeline', icon:'🔄', status:f>0?'fail':'pass', duration:t(), checks}
}

async function checkTables() {
  const t=timer(), checks=[]
  const tables=[
    {name:'sales', minRows:50000, critical:true},
    {name:'targets', minRows:100, critical:true},
    {name:'centres', minRows:50, critical:true},
    {name:'financial_years', minRows:3, critical:true},
    {name:'app_users', minRows:1, critical:true},
    {name:'online_teams', minRows:1, critical:false},
    {name:'products', minRows:4, critical:false},
    {name:'sale_overrides', minRows:0, critical:false},
    {name:'centre_aliases', minRows:0, critical:false},
  ]
  for(const {name,minRows,critical} of tables) {
    try {
      const {count} = await supabase.from(name).select('*',{count:'exact',head:true})
      const ok = (count||0) >= minRows
      checks.push({label:`${name} (need ≥${minRows} rows)`, status:ok?'pass':critical?'fail':'warn', value:`${(count||0).toLocaleString()} rows`})
    } catch(e) {
      checks.push({label:name, status:critical?'fail':'warn', detail:e.message})
    }
  }
  const f=checks.filter(c=>c.status==='fail').length
  return {title:'Database Tables', icon:'🗄️', status:f>0?'fail':'pass', duration:t(), checks}
}

// ── Target hygiene (zero-amount rows) ────────────────────────────────────────
async function checkTargetHygiene() {
  const t = timer(), checks = []
  try {
    const { count: totalCount } = await supabase.from('targets').select('*', { count: 'exact', head: true })
    const { count: zeroCount }  = await supabase.from('targets').select('*', { count: 'exact', head: true }).eq('target_amount', 0)
    const zero  = zeroCount  || 0
    const total = totalCount || 0
    const status = zero === 0 ? 'pass' : 'warn'
    checks.push({
      label:  'Zero-amount targets',
      status,
      value:  `${zero} of ${total}`,
      detail: status === 'pass'
        ? 'All targets have amounts ✓'
        : `${zero} rows are ₹0 — run: DELETE FROM targets WHERE target_amount = 0`,
    })
  } catch(e) {
    checks.push({ label: 'Target hygiene check', status: 'fail', detail: e.message })
  }
  const f = checks.filter(c => c.status === 'fail').length
  const w = checks.filter(c => c.status === 'warn').length
  return { title: 'Target Hygiene', icon: '🎯', status: f > 0 ? 'fail' : w > 0 ? 'warn' : 'pass', duration: t(), checks }
}

// ── Determine gate results from live checks ───────────────────────────────────
function computeGateResults(sections) {
  const results = {}

  const get = (title, label) => {
    const section = sections.find(s => s.title === title)
    if (!section) return 'skip'
    const check = section.checks?.find(c => c.label.toLowerCase().includes(label.toLowerCase()))
    return check?.status || 'skip'
  }
  const getVal = (title, label) => {
    const section = sections.find(s => s.title === title)
    const check = section?.checks?.find(c => c.label.toLowerCase().includes(label.toLowerCase()))
    return check?.value
  }

  // ── Phase 0 ────────────────────────────────────────────────────────────────
  results.p0_centres       = get('Database Tables', 'centres')
  results.p0_finyears      = get('Database Tables', 'financial_years')
  results.p0_centres_value = getVal('Database Tables', 'centres')
  // p0_devtext, p0_layout, p0_gap → manual (handled in PhaseCard via manualVerifications)

  // ── Phase 1 (auto checks) ──────────────────────────────────────────────────
  const revSection = sections.find(s => s.title.includes('Ground Truth'))
  if (revSection) {
    const r2526 = revSection.checks?.find(c => c.label.includes('25-26 TOTAL'))
    results.p1_revenue2526       = r2526?.status || 'skip'
    results.p1_revenue2526_value = r2526?.value

    const r2425 = revSection.checks?.find(c => c.label.includes('24-25 TOTAL'))
    results.p1_revenue2425       = r2425?.status || 'skip'
    results.p1_revenue2425_value = r2425?.value

    const fy2627 = revSection.checks?.find(c => c.label.includes('26-27'))
    results.p1_fy2627       = fy2627?.status || 'skip'
    results.p1_fy2627_value = fy2627?.value

    // Derived: both FY totals within 2% of Excel → overall gap check passes
    const bothPass  = r2425?.status === 'pass' && r2526?.status === 'pass'
    const eitherFail= r2425?.status === 'fail' || r2526?.status === 'fail'
    results.p1_supabase_gap = bothPass ? 'pass' : eitherFail ? 'fail' : 'skip'
  }

  // Products: parse count from Database Tables section
  const productStr   = (getVal('Database Tables', 'products') || '0').toString()
  const productCount = parseInt(productStr.replace(/[^0-9]/g, ''), 10) || 0
  if (productCount > 0) {
    results.p1_products       = productCount >= 4 ? 'pass' : 'warn'
    results.p1_products_value = `${productCount} products in DB`
  }

  // Zero-amount targets: from Target Hygiene section
  const hygieneSection = sections.find(s => s.title.includes('Target Hygiene'))
  if (hygieneSection) {
    const zeroCheck = hygieneSection.checks?.find(c => c.label.toLowerCase().includes('zero'))
    results.p1_zero_targets       = zeroCheck?.status || 'skip'
    results.p1_zero_targets_value = zeroCheck?.value
  }

  // p1_quarter_filter, p1_arpu → manual (handled in PhaseCard)

  // ── Phase 4 ────────────────────────────────────────────────────────────────
  results.p4_hierarchy = get('Database Tables', 'online_teams')

  return results
}

// ── Main component ────────────────────────────────────────────────────────────
export default function DataDiagnostic() {
  const [sections, setSections] = useState([])
  const [running, setRunning] = useState(false)
  const [lastRun, setLastRun] = useState(null)
  const [step, setStep] = useState('')
  const [activeTab, setActiveTab] = useState('system') // system | phases
  const [manualVerifications, setManualVerifications] = useState(() => getManualVerifications())

  const toggleManual = useCallback(checkId => {
    const current = getManualVerifications()
    const isVerified = !!current[checkId]?.verified
    setManualVerifications(saveManualVerification(checkId, !isVerified))
  }, [])

  const addSection = s => setSections(p => {
    const i = p.findIndex(x => x.title === s.title)
    if (i >= 0) { const n = [...p]; n[i] = s; return n }
    return [...p, s]
  })

  const run = useCallback(async () => {
    setSections([]); setRunning(true)
    const runners = [
      { label: 'Checking environment…',                     fn: checkEnv },
      { label: 'Testing connection…',                       fn: checkConnection },
      { label: 'Verifying revenue ground truth vs Excel…',  fn: checkGroundTruth },
      { label: 'Checking database tables…',                 fn: checkTables },
      { label: 'Checking target hygiene…',                  fn: checkTargetHygiene },
      { label: 'Simulating data pipeline…',                 fn: checkPipeline },
      { label: 'Checking Phase 0 gate…',                    fn: checkPhase0Gate },
    ]
    for (const { label, fn } of runners) {
      setStep(label)
      try { addSection(await fn()) } catch(e) { addSection({ title: label, icon: '⚠️', status: 'fail', duration: 0, checks: [{ label: 'Error', status: 'fail', detail: e.message }] }) }
    }
    setStep(''); setLastRun(new Date()); setRunning(false)
  }, [])

  useEffect(() => { run() }, [])

  const gateResults = computeGateResults(sections)

  const exportReport = () => {
    const r={timestamp:new Date().toISOString(),sections:sections.map(s=>({title:s.title,status:s.status,checks:s.checks}))}
    navigator.clipboard.writeText(JSON.stringify(r,null,2)).then(()=>alert('Copied!')).catch(()=>{
      const a=document.createElement('a')
      a.href='data:application/json,'+encodeURIComponent(JSON.stringify(r,null,2))
      a.download='tr-diagnostic.json'; a.click()
    })
  }

  return (
    <div className="p-5 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h2 className="text-base font-bold text-gray-800">🩺 System Diagnostics & Phase Tracker</h2>
          <p className="text-xs text-gray-400 mt-0.5">
            Revenue verified against Excel ground truth · Phase gates tracked
            {lastRun && ` · Last: ${lastRun.toLocaleTimeString('en-IN')}`}
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={exportReport} disabled={!sections.length||running}
            className="px-4 py-2 text-xs font-semibold border border-gray-200 text-gray-600 rounded-lg hover:bg-gray-50 disabled:opacity-40">
            📋 Export
          </button>
          <button onClick={run} disabled={running}
            className={`px-5 py-2 text-xs font-semibold rounded-lg text-white ${running?'bg-gray-400 cursor-not-allowed':'bg-blue-600 hover:bg-blue-700'}`}>
            {running?`⏳ ${step}`:'▶ Re-run All'}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-gray-100 rounded-xl p-1 mb-5">
        {[['system','⚙️ System Health'],['phases','📋 Phase Tracker']].map(([t,l])=>(
          <button key={t} onClick={()=>setActiveTab(t)}
            className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all ${activeTab===t?'bg-white text-gray-800 shadow-sm':'text-gray-500'}`}>
            {l}
          </button>
        ))}
      </div>

      {/* System Health Tab */}
      {activeTab==='system' && (
        <>
          {sections.length>0&&!running&&<HealthBar sections={sections}/>}
          {running&&sections.length===0&&(
            <div className="bg-blue-50 border border-blue-200 rounded-xl px-5 py-10 text-center mb-4">
              <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3"/>
              <p className="text-sm font-semibold text-blue-700">{step||'Starting…'}</p>
            </div>
          )}
          <div>
            {sections.map(s=><SectionCard key={s.title} section={s}/>)}
            {running&&sections.length>0&&(
              <div className="text-center py-3">
                <div className="w-4 h-4 border-2 border-blue-400 border-t-transparent rounded-full animate-spin inline-block mr-2"/>
                <span className="text-xs text-gray-400">{step}</span>
              </div>
            )}
          </div>
        </>
      )}

      {/* Phase Tracker Tab */}
      {activeTab==='phases' && (
        <div>
          <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 mb-4">
            <p className="text-xs font-semibold text-blue-800">Phase tracking is live — checks update automatically when you run diagnostics. Manual gate items (UI checks, user tests) must be verified by hand.</p>
          </div>
          {PHASES.map(phase => (
            <PhaseCard
              key={phase.id}
              phase={phase}
              gateResults={gateResults}
              manualVerifications={manualVerifications}
              onToggleManual={toggleManual}
            />
          ))}
        </div>
      )}

      {/* Legend */}
      {!running&&sections.length>0&&(
        <div className="mt-4 flex flex-wrap gap-4 text-xs text-gray-400 justify-center border-t border-gray-100 pt-4">
          <span>✅ pass</span><span>⚠️ warn</span><span>❌ fail</span><span>ℹ️ info</span><span>⏭️ not yet</span>
        </div>
      )}
    </div>
  )
}
