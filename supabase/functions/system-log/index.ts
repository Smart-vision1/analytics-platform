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
    // 1. Verify token
    const caller = await verifyMsalToken(req)

    const method = req.method
    if (method !== 'POST') {
      return new Response(JSON.stringify({ error: `Method ${method} Not Allowed` }), {
        status: 405,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const body = await req.json().catch(() => ({}))
    const { action_type, page_url, details = {}, category = 'GENERAL' } = body

    if (!action_type) {
      return new Response(JSON.stringify({ error: 'Missing action_type' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const { error } = await supabaseAdmin
      .from('system_logs')
      .insert({
        user_email: caller.email, // Server-verified email!
        action_type,
        page_url: page_url || null,
        details,
        category,
        created_at: new Date().toISOString(),
      })

    if (error) throw error

    return new Response(JSON.stringify({ success: true }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })

  } catch (error: any) {
    return new Response(JSON.stringify({ error: error.message || error }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
