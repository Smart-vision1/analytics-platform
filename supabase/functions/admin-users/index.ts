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
    // 1. Verify MSAL AD token and get user context
    const caller = await verifyMsalToken(req)
    if (caller.role !== 'admin') {
      return new Response(JSON.stringify({ error: 'Forbidden: Admin access required' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const method = req.method
    const body = await req.json().catch(() => ({}))

    if (method === 'POST') {
      // Create User
      const {
        email,
        full_name,
        role,
        is_active,
        centres_unrestricted,
        teams_unrestricted,
        assigned_centres = [],
        assigned_teams = [],
        assigned_pages = []
      } = body

      const targetEmail = email?.toLowerCase().trim()
      if (!targetEmail) {
        return new Response(JSON.stringify({ error: 'Missing target user email' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      // Insert app_users row
      const { error: userErr } = await supabaseAdmin
        .from('app_users')
        .insert({
          email: targetEmail,
          full_name: full_name?.trim(),
          role,
          is_active: is_active !== false,
          centres_unrestricted: centres_unrestricted !== false,
          teams_unrestricted: teams_unrestricted !== false,
          assigned_pages: role === 'admin' ? [] : assigned_pages,
        })

      if (userErr) throw userErr

      // Insert centre access (skip for admin)
      if (role !== 'admin' && assigned_centres.length > 0) {
        const centreRows = assigned_centres.map((c: string) => ({
          user_email: targetEmail,
          centre_name: c,
        }))
        const { error: cntErr } = await supabaseAdmin.from('user_centre_access').insert(centreRows)
        if (cntErr) throw cntErr
      }

      // Insert team access (skip for admin)
      if (role !== 'admin' && assigned_teams.length > 0) {
        const teamRows = assigned_teams.map((t: string) => ({
          user_email: targetEmail,
          team_name: t,
        }))
        const { error: teamErr } = await supabaseAdmin.from('user_team_access').insert(teamRows)
        if (teamErr) throw teamErr
      }

      // Audit Log
      const { error: logErr } = await supabaseAdmin.from('user_change_log').insert({
        action: 'add',
        performed_by: caller.email,
        target_email: targetEmail,
        details: { role },
      })
      if (logErr) console.error('Failed to write user_change_log:', logErr)

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })

    } else if (method === 'PUT') {
      // Update User
      const {
        editId, // original email of user being edited
        email,  // new/current email
        full_name,
        role,
        is_active,
        centres_unrestricted,
        teams_unrestricted,
        assigned_centres = [],
        assigned_teams = [],
        assigned_pages = []
      } = body

      const oldEmail = editId?.toLowerCase().trim()
      const newEmail = email?.toLowerCase().trim()

      if (!oldEmail || !newEmail) {
        return new Response(JSON.stringify({ error: 'Missing email identifiers' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      const payload = {
        full_name: full_name?.trim(),
        role,
        is_active: is_active !== false,
        centres_unrestricted: centres_unrestricted !== false,
        teams_unrestricted: teams_unrestricted !== false,
        assigned_pages: role === 'admin' ? [] : assigned_pages,
      }

      if (oldEmail !== newEmail) {
        // Email change flow: insert new user first
        const { error: insErr } = await supabaseAdmin
          .from('app_users')
          .insert({ ...payload, email: newEmail })

        if (insErr) throw insErr

        // Delete old user references
        await supabaseAdmin.from('app_users').delete().eq('email', oldEmail)
        await supabaseAdmin.from('user_centre_access').delete().eq('user_email', oldEmail)
        await supabaseAdmin.from('user_team_access').delete().eq('user_email', oldEmail)

        // Write audit log
        await supabaseAdmin.from('user_change_log').insert({
          action: 'edit',
          performed_by: caller.email,
          target_email: newEmail,
          details: { prev_email: oldEmail, role: payload.role },
        })
      } else {
        // Standard update
        const { error: updErr } = await supabaseAdmin
          .from('app_users')
          .update(payload)
          .eq('email', oldEmail)

        if (updErr) throw updErr

        // Write audit log
        await supabaseAdmin.from('user_change_log').insert({
          action: 'edit',
          performed_by: caller.email,
          target_email: oldEmail,
          details: { role: payload.role, pages_count: payload.assigned_pages.length },
        })
      }

      // Update center & team access (skip for admin)
      const targetUserEmail = newEmail
      await supabaseAdmin.from('user_centre_access').delete().eq('user_email', targetUserEmail)
      if (role !== 'admin' && assigned_centres.length > 0) {
        const centreRows = assigned_centres.map((c: string) => ({
          user_email: targetUserEmail,
          centre_name: c,
        }))
        const { error: cntErr } = await supabaseAdmin.from('user_centre_access').insert(centreRows)
        if (cntErr) throw cntErr
      }

      await supabaseAdmin.from('user_team_access').delete().eq('user_email', targetUserEmail)
      if (role !== 'admin' && assigned_teams.length > 0) {
        const teamRows = assigned_teams.map((t: string) => ({
          user_email: targetUserEmail,
          team_name: t,
        }))
        const { error: teamErr } = await supabaseAdmin.from('user_team_access').insert(teamRows)
        if (teamErr) throw teamErr
      }

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })

    } else if (method === 'DELETE') {
      // Delete User
      const { email } = body
      const targetEmail = email?.toLowerCase().trim()
      if (!targetEmail) {
        return new Response(JSON.stringify({ error: 'Missing target user email' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      // Delete access records first, then user record
      await supabaseAdmin.from('user_centre_access').delete().eq('user_email', targetEmail)
      await supabaseAdmin.from('user_team_access').delete().eq('user_email', targetEmail)
      const { error: delErr } = await supabaseAdmin.from('app_users').delete().eq('email', targetEmail)
      if (delErr) throw delErr

      // Audit log
      await supabaseAdmin.from('user_change_log').insert({
        action: 'delete',
        performed_by: caller.email,
        target_email: targetEmail,
        details: {},
      })

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })

    } else if (method === 'PATCH') {
      // Toggle Active Status
      const { email, is_active } = body
      const targetEmail = email?.toLowerCase().trim()
      if (!targetEmail) {
        return new Response(JSON.stringify({ error: 'Missing target user email' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      const { error: updErr } = await supabaseAdmin
        .from('app_users')
        .update({ is_active })
        .eq('email', targetEmail)

      if (updErr) throw updErr

      // Audit log
      await supabaseAdmin.from('user_change_log').insert({
        action: 'edit',
        performed_by: caller.email,
        target_email: targetEmail,
        details: { is_active },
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
