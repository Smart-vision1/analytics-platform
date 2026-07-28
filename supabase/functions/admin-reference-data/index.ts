import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { verifyMsalToken, corsHeaders, handleOptions } from '../_shared/auth.ts'

const supabaseAdmin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
)

const ALLOWED_TABLES = [
  'centres',
  'online_teams',
  'products',
  'modes',
  'attribution_types',
  'attribution_exceptions',
  'categories',
  'course_category_rules',
  'engine_pos_rules',
  'financial_years',
  'counsellors',
  'centre_aliases',
  'city_groups'
]

const tableIdFields: Record<string, string> = {
  financial_years: 'fy',
  attribution_types: 'name',
  modes: 'name',
}

const getIdField = (table: string) => tableIdFields[table] || 'id'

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
    const table = url.searchParams.get('table') || ''

    if (!ALLOWED_TABLES.includes(table)) {
      return new Response(JSON.stringify({ error: `Invalid or missing table parameter: ${table}` }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const method = req.method
    const body = await req.json().catch(() => ({}))

    if (table === 'city_groups') {
      if (method === 'POST' || method === 'PUT') {
        const { group_name, centre_names = [], edit_group_name } = body
        const trimmedName = group_name?.trim()

        if (!trimmedName || centre_names.length === 0) {
          return new Response(JSON.stringify({ error: 'Missing group_name or member centres' }), {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          })
        }

        // Delete existing rows under original name if edit/update
        const targetDeleteName = edit_group_name || trimmedName
        const { error: delError } = await supabaseAdmin
          .from('city_groups')
          .delete()
          .eq('group_name', targetDeleteName)

        if (delError) throw delError

        // Insert new mappings
        const rowsToInsert = centre_names.map((c: string) => ({
          group_name: trimmedName,
          centre_name: c
        }))

        const { error: insError } = await supabaseAdmin
          .from('city_groups')
          .insert(rowsToInsert)

        if (insError) throw insError

        // Log to system logs
        await supabaseAdmin.from('system_logs').insert({
          user_email: caller.email,
          action_type: edit_group_name ? 'reference_data_updated' : 'reference_data_created',
          page_url: '/admin',
          details: { table: 'city_groups', record_name: trimmedName, centres: centre_names, action: edit_group_name ? 'updated' : 'created' },
          category: 'GENERAL'
        })

        return new Response(JSON.stringify({ success: true }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })

      } else if (method === 'DELETE') {
        const { group_name } = body
        if (!group_name) {
          return new Response(JSON.stringify({ error: 'Missing group_name' }), {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          })
        }

        const { error: delErr } = await supabaseAdmin
          .from('city_groups')
          .delete()
          .eq('group_name', group_name)

        if (delErr) throw delErr

        // Log system_logs
        await supabaseAdmin.from('system_logs').insert({
          user_email: caller.email,
          action_type: 'reference_data_deleted',
          page_url: '/admin',
          details: { table: 'city_groups', record_name: group_name, action: 'deleted' },
          category: 'GENERAL'
        })

        return new Response(JSON.stringify({ success: true }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })

      } else {
        return new Response(JSON.stringify({ error: `Method ${method} Not Allowed for city_groups` }), {
          status: 405,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }
    }

    // Standard tables
    const idField = getIdField(table)

    if (method === 'POST') {
      const { error, data } = await supabaseAdmin
        .from(table)
        .insert(body)
        .select()

      if (error) throw error

      const recordId = data?.[0]?.[idField] || 'new-record'

      if (table === 'financial_years' && body.is_current === true) {
        const fyVal = data?.[0]?.fy
        if (fyVal) {
          const { error: resetError } = await supabaseAdmin
            .from('financial_years')
            .update({ is_current: false })
            .neq('fy', fyVal)
          if (resetError) {
            console.error('[admin-reference-data] Failed to reset other financial years:', resetError.message)
          }
        }
      }

      const recordName = data?.[0]?.name || data?.[0]?.product_name || data?.[0]?.fy || data?.[0]?.label || String(recordId)
      await supabaseAdmin.from('system_logs').insert({
        user_email: caller.email,
        action_type: 'reference_data_created',
        page_url: '/admin',
        details: { table, record_id: recordId, record_name: recordName, action: 'created' },
        category: 'GENERAL'
      })

      return new Response(JSON.stringify({ success: true, data: data?.[0] }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })

    } else if (method === 'PUT') {
      const idVal = body[idField]
      if (idVal === undefined || idVal === null) {
        return new Response(JSON.stringify({ error: `Missing primary key field: ${idField}` }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      // Filter payload to prevent updating PK if not wanted
      const { error, data } = await supabaseAdmin
        .from(table)
        .update(body)
        .eq(idField, idVal)
        .select()

      if (error) throw error

      if (table === 'financial_years' && body.is_current === true) {
        const { error: resetError } = await supabaseAdmin
          .from('financial_years')
          .update({ is_current: false })
          .neq('fy', idVal)
        if (resetError) {
          console.error('[admin-reference-data] Failed to reset other financial years:', resetError.message)
        }
      }

      const recordName = data?.[0]?.name || data?.[0]?.product_name || data?.[0]?.fy || data?.[0]?.label || String(idVal)
      await supabaseAdmin.from('system_logs').insert({
        user_email: caller.email,
        action_type: 'reference_data_updated',
        page_url: '/admin',
        details: { table, record_id: idVal, record_name: recordName, action: 'updated' },
        category: 'GENERAL'
      })

      return new Response(JSON.stringify({ success: true, data: data?.[0] }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })

    } else if (method === 'PATCH') {
      // Toggle active status
      const idVal = body[idField]
      const { is_active } = body

      if (idVal === undefined || idVal === null) {
        return new Response(JSON.stringify({ error: `Missing primary key field: ${idField}` }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      const { error } = await supabaseAdmin
        .from(table)
        .update({ is_active })
        .eq(idField, idVal)

      if (error) throw error

      await supabaseAdmin.from('system_logs').insert({
        user_email: caller.email,
        action_type: 'reference_data_toggled',
        page_url: '/admin',
        details: { table, record_id: idVal, action: is_active ? 'activated' : 'deactivated' },
        category: 'GENERAL'
      })

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })

    } else if (method === 'DELETE') {
      const idVal = body[idField] || url.searchParams.get('id')
      if (idVal === undefined || idVal === null) {
        return new Response(JSON.stringify({ error: `Missing primary key identifier` }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      const { error } = await supabaseAdmin
        .from(table)
        .delete()
        .eq(idField, idVal)

      if (error) throw error

      await supabaseAdmin.from('system_logs').insert({
        user_email: caller.email,
        action_type: 'reference_data_deleted',
        page_url: '/admin',
        details: { table, record_id: idVal, action: 'deleted' },
        category: 'GENERAL'
      })

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })

    } else {
      return new Response(JSON.stringify({ error: `Method ${method} Not Allowed` }), {
        status: 405,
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
