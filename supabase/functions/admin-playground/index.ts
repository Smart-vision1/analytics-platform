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
    // 1. Verify caller is authenticated and active (any role allowed)
    const caller = await verifyMsalToken(req)

    const method = req.method
    const action = req.headers.get('x-action')
    const body = await req.json().catch(() => ({}))

    if (method === 'POST') {
      // Create Sheet
      const { sheet_name, sheet_data, is_shared, shared_with } = body

      const payload = {
        sheet_name: sheet_name || 'Unnamed Sheet',
        sheet_data: sheet_data || {},
        is_shared: is_shared ?? false,
        shared_with: shared_with ?? [],
        user_email: caller.email, // Server-stamped!
      }

      const { data, error } = await supabaseAdmin
        .from('playground_sheets')
        .insert(payload)
        .select()
        .single()

      if (error) throw error

      return new Response(JSON.stringify(data), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })

    } else if (method === 'PUT') {
      // Update Sheet
      const { id, sheet_name, sheet_data, is_shared, shared_with } = body
      if (!id) {
        return new Response(JSON.stringify({ error: 'Missing sheet ID' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      const payload = {
        sheet_name,
        sheet_data,
        is_shared: is_shared ?? false,
        shared_with: shared_with ?? [],
        updated_at: new Date().toISOString(),
      }

      const { data, error } = await supabaseAdmin
        .from('playground_sheets')
        .update(payload)
        .eq('id', id)
        .eq('user_email', caller.email) // Ensure caller owns the sheet
        .select()
        .single()

      if (error) {
        return new Response(JSON.stringify({ error: 'Sheet not found or access denied' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      return new Response(JSON.stringify(data), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })

    } else if (method === 'PATCH') {
      // Share Sheet
      const { id, shared_with } = body
      if (!id) {
        return new Response(JSON.stringify({ error: 'Missing sheet ID' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      const { data, error } = await supabaseAdmin
        .from('playground_sheets')
        .update({
          is_shared: true,
          shared_with: shared_with ?? [],
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .eq('user_email', caller.email) // Ensure caller owns the sheet
        .select()
        .single()

      if (error) {
        return new Response(JSON.stringify({ error: 'Sheet not found or access denied' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      return new Response(JSON.stringify(data), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })

    } else if (method === 'DELETE') {
      // Delete Sheet
      const { id } = body
      if (!id) {
        return new Response(JSON.stringify({ error: 'Missing sheet ID' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      const { error } = await supabaseAdmin
        .from('playground_sheets')
        .delete()
        .eq('id', id)
        .eq('user_email', caller.email) // Ensure caller owns the sheet

      if (error) throw error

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
