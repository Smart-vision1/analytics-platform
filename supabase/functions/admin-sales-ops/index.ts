import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { verifyMsalToken, corsHeaders, handleOptions } from '../_shared/auth.ts'

const supabaseAdmin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
)

serve(async (req: Request) => {
  const optionsRes = handleOptions(req)
  if (optionsRes) return optionsRes

  try {
    // 1. Verify admin
    const caller = await verifyMsalToken(req)
    if (caller.role !== 'admin') {
      return new Response(JSON.stringify({ error: 'Forbidden: Admin access required' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const url = new URL(req.url)
    const path = url.pathname.split('/').pop()
    const actionHeader = req.headers.get('x-action')
    const body = await req.json().catch(() => ({}))

    const isReassign = path === 'reassign' || actionHeader === 'reassign' || body.saleId && body.posType
    const isResolveCategory = path === 'resolve-category' || actionHeader === 'resolve-category' || body.category && (body.saleId || body.keyword1)
    const isUpdatePosRules = path === 'update-pos-rules' || actionHeader === 'update-pos-rules'
    const isApplyRules = path === 'apply-rules' || actionHeader === 'apply-rules'

    if (isReassign) {
      const {
        saleId,
        posType,
        newPosValue,
        oldCentreName,
        oldOnlineTeam,
        oldAttributionType,
        studentUserId,
        reason
      } = body

      if (!saleId || !posType || !newPosValue) {
        return new Response(JSON.stringify({ error: 'Missing required reassignment parameters' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      const updatePayload = posType === 'offline'
        ? { centre_name: newPosValue, online_team: null, attribution_type: 'COCO' }
        : { online_team: newPosValue, centre_name: null, attribution_type: 'Online' }

      // 1. Update sales row
      const { error: updateError } = await supabaseAdmin
        .from('sales')
        .update(updatePayload)
        .eq('id', saleId)

      if (updateError) throw updateError

      // 2. Insert override record
      const { error: overrideError } = await supabaseAdmin
        .from('sale_overrides')
        .insert({
          sale_id: saleId,
          original_centre_name: oldCentreName || null,
          original_online_team: oldOnlineTeam || null,
          original_attribution_type: oldAttributionType || null,
          new_centre_name: posType === 'offline' ? newPosValue : null,
          new_online_team: posType === 'online' ? newPosValue : null,
          new_attribution_type: posType === 'offline' ? 'COCO' : 'Online',
          reason: reason || 'Not specified',
          overridden_by: caller.email, // Server-stamped!
        })

      if (overrideError) {
        console.error('[admin-sales-ops] sale_overrides insert failed:', overrideError.message)
      }

      // 3. Write system log
      await supabaseAdmin.from('system_logs').insert({
        user_email: caller.email,
        action_type: 'sale_reassigned',
        page_url: '/admin',
        details: {
          sale_id: saleId,
          student_user_id: studentUserId,
          old_pos: posType === 'offline' ? oldCentreName : oldOnlineTeam,
          new_pos: newPosValue,
          pos_type: posType,
          reason: reason,
        },
        category: 'SALE_REASSIGNMENT',
      })

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })

    } else if (isResolveCategory) {
      const { saleId, sale_ids, category, is_admission, keyword1, keyword2, new_category_name, new_category_type, table_name } = body

      const targetTable = table_name || 'sales'
      if (targetTable !== 'sales' && targetTable !== 'sales_test') {
        return new Response(JSON.stringify({ error: 'Invalid table_name parameter' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      let resolvedCategory = category
      let resolvedIsAdmission = is_admission

      // 1. Create new category atomically if requested
      if (new_category_name) {
        const catName = new_category_name.trim()
        if (!catName) {
          return new Response(JSON.stringify({ error: 'New category name is empty' }), {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          })
        }
        const catType = new_category_type || 'Classroom'
        resolvedCategory = catName
        resolvedIsAdmission = catType === 'Classroom'

        const { error: catErr } = await supabaseAdmin
          .from('categories')
          .insert({ name: catName, category_type: catType, is_active: true })
        if (catErr && !catErr.message?.includes('duplicate') && !catErr.message?.includes('unique')) {
          throw catErr
        }
      }

      // If we don't have resolvedIsAdmission but have resolvedCategory, look it up
      if (resolvedCategory && resolvedIsAdmission === undefined) {
        const { data: categoryData, error: catErr } = await supabaseAdmin
          .from('categories')
          .select('category_type')
          .eq('name', resolvedCategory)
          .maybeSingle()

        if (catErr) throw catErr
        resolvedIsAdmission = categoryData?.category_type === 'Classroom'
      }

      // 2. Update Sales Row(s)
      const idsToUpdate = sale_ids || (saleId ? [saleId] : [])
      if (idsToUpdate.length > 0) {
        if (!resolvedCategory) {
          return new Response(JSON.stringify({ error: 'Missing category for resolution' }), {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          })
        }

        const { error: saleErr } = await supabaseAdmin
          .from(targetTable)
          .update({
            category: resolvedCategory,
            is_admission: !!resolvedIsAdmission
          })
          .in('id', idsToUpdate)

        if (saleErr) throw saleErr

        // Log system logs for categories corrected
        await supabaseAdmin.from('system_logs').insert({
          user_email: caller.email,
          action_type: 'category_corrected',
          page_url: '/admin',
          details: { sale_ids: idsToUpdate, category: resolvedCategory, table_name: targetTable },
          category: 'GENERAL'
        })
      }

      // 3. Upsert course category rules (if keyword1 is present)
      if (keyword1 && resolvedCategory) {
        const k1 = keyword1.toLowerCase().trim()
        const k2 = keyword2 ? keyword2.toLowerCase().trim() : null

        let selectQ = supabaseAdmin
          .from('course_category_rules')
          .select('id, confirm_count')
          .eq('keyword_1', k1)

        selectQ = k2 ? selectQ.eq('keyword_2', k2) : selectQ.is('keyword_2', null)

        const { data: existing, error: selErr } = await selectQ.maybeSingle()
        if (selErr) throw selErr

        if (existing) {
          const now = new Date()
          const expiresAt = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000) // 3 months
          const { error: updErr } = await supabaseAdmin
            .from('course_category_rules')
            .update({
              category: resolvedCategory,
              confirmed_by: caller.email,
              confirm_count: (existing.confirm_count || 0) + 1,
              last_updated: now.toISOString(),
              expires_at: expiresAt.toISOString(),
            })
            .eq('id', existing.id)

          if (updErr) throw updErr
        } else {
          const nowIns = new Date()
          const expiresAtIns = new Date(nowIns.getTime() + 90 * 24 * 60 * 60 * 1000)
          const { error: insErr } = await supabaseAdmin
            .from('course_category_rules')
            .insert({
              keyword_1: k1,
              keyword_2: k2,
              category: resolvedCategory,
              confirmed_by: caller.email,
              confirm_count: 1,
              last_updated: nowIns.toISOString(),
              expires_at: expiresAtIns.toISOString(),
            })

          if (insErr) throw insErr
        }

        // Log system logs for rules
        await supabaseAdmin.from('system_logs').insert({
          user_email: caller.email,
          action_type: 'rule_created',
          page_url: '/admin',
          details: { rule: `"${k1}"${k2 ? ` + "${k2}"` : ''} -> ${resolvedCategory}` },
          category: 'GENERAL'
        })
      }

      return new Response(JSON.stringify({ success: true, category: resolvedCategory }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })

    } else if (isUpdatePosRules) {
      const { old_final_pos, new_final_pos } = body

      if (!old_final_pos || !new_final_pos) {
        return new Response(JSON.stringify({ error: 'Missing old_final_pos or new_final_pos parameters' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      const { error: updateError } = await supabaseAdmin
        .from('engine_pos_rules')
        .update({ final_pos: new_final_pos })
        .eq('final_pos', old_final_pos)

      if (updateError) throw updateError

      // Log system logs
      await supabaseAdmin.from('system_logs').insert({
        user_email: caller.email,
        action_type: 'pos_rule_updated',
        page_url: '/admin',
        details: { old_final_pos, new_final_pos },
        category: 'GENERAL'
      })

      return new Response(JSON.stringify({ success: true, old_final_pos, new_final_pos }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })

    } else if (isApplyRules) {
      const { data, error } = await supabaseAdmin.rpc('apply_category_rules')
      if (error) throw error

      const updatedCount = data?.[0]?.updated_count || 0

      await supabaseAdmin.from('system_logs').insert({
        user_email: caller.email,
        action_type: 'rules_auto_applied',
        page_url: '/admin',
        details: { updated_count: updatedCount },
        category: 'DATA_IMPORT'
      })

      return new Response(JSON.stringify({ success: true, updated_count: updatedCount }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })

    } else {

      return new Response(JSON.stringify({ error: 'Invalid or missing action in payload' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

  } catch (error: any) {
    return new Response(JSON.stringify({ error: error.message || error }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
