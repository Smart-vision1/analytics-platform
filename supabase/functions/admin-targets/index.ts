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
    if (caller.role !== 'admin') {
      return new Response(JSON.stringify({ error: 'Forbidden: Admin access required' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const method = req.method
    const action = req.headers.get('x-action')
    const body = await req.json().catch(() => ({}))

    if (method === 'POST') {
      if (action === 'import' || body.targets) {
        // Bulk import
        const targets = body.targets || []
        let success = 0
        let failed = 0
        const errors: string[] = []

        for (const target of targets) {
          const { fy, month, centre, product, target_amount } = target
          const targetAmt = parseFloat(target_amount) || 0

          try {
            // Check if existing target is locked
            const dupQuery = supabaseAdmin
              .from('targets')
              .select('id, is_locked, target_amount')
              .eq('fy', fy)
              .eq('month', month)
              .eq('product', product)

            const dupResult = centre
              ? await dupQuery.eq('centre', centre).maybeSingle()
              : await dupQuery.is('centre', null).maybeSingle()

            if (dupResult.error) throw dupResult.error

            if (dupResult.data?.is_locked) {
              errors.push(`Row ignored (locked): FY ${fy}, Month ${month}, Centre ${centre || 'Online'}, Product ${product}`)
              failed++
              continue
            }

            const payload = {
              fy,
              month,
              centre: centre || null,
              product,
              target_amount: targetAmt,
              channel: centre ? 'offline' : 'online',
              updated_by: caller.email,
              updated_at: new Date().toISOString(),
              is_locked: false,
            }

            const { error: upsertErr } = await supabaseAdmin
              .from('targets')
              .upsert(payload, { onConflict: 'fy,month,centre,product' })

            if (upsertErr) throw upsertErr

            const oldValue = dupResult.data?.target_amount ?? 0
            await supabaseAdmin.from('target_change_log').insert({
              fy,
              month,
              centre: centre || null,
              product,
              old_value: oldValue,
              new_value: targetAmt,
              changed_by: caller.email,
              changed_at: new Date().toISOString(),
              note: 'Bulk CSV Import',
            })

            success++
          } catch (err: any) {
            errors.push(`Error on row (FY ${fy}, Centre ${centre || 'Online'}): ${err.message}`)
            failed++
          }
        }

        return new Response(JSON.stringify({ success: true, successCount: success, failedCount: failed, errors }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      } else {
        // Single target upsert
        const { fy, month, centre, product, target_amount, note } = body
        const targetAmt = parseFloat(target_amount) || 0

        const dupQuery = supabaseAdmin
          .from('targets')
          .select('id, is_locked, target_amount')
          .eq('fy', fy)
          .eq('month', month)
          .eq('product', product)

        const dupResult = centre
          ? await dupQuery.eq('centre', centre).maybeSingle()
          : await dupQuery.is('centre', null).maybeSingle()

        if (dupResult.error) throw dupResult.error

        if (dupResult.data?.is_locked) {
          return new Response(JSON.stringify({ error: 'Target is locked and cannot be edited.' }), {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          })
        }

        const payload = {
          fy,
          month,
          centre: centre || null,
          product,
          target_amount: targetAmt,
          channel: centre ? 'offline' : 'online',
          updated_by: caller.email,
          updated_at: new Date().toISOString(),
          is_locked: false,
        }

        const { error: upsertErr } = await supabaseAdmin
          .from('targets')
          .upsert(payload, { onConflict: 'fy,month,centre,product' })

        if (upsertErr) throw upsertErr

        const oldValue = dupResult.data?.target_amount ?? 0
        await supabaseAdmin.from('target_change_log').insert({
          fy,
          month,
          centre: centre || null,
          product,
          old_value: oldValue,
          new_value: targetAmt,
          changed_by: caller.email,
          changed_at: new Date().toISOString(),
          note: note || '',
        })

        return new Response(JSON.stringify({ success: true }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

    } else if (method === 'DELETE') {
      const { id } = body
      if (!id) {
        return new Response(JSON.stringify({ error: 'Missing target ID' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      // Check lock state
      const { data: existing, error: getErr } = await supabaseAdmin
        .from('targets')
        .select('*')
        .eq('id', id)
        .maybeSingle()

      if (getErr || !existing) {
        return new Response(JSON.stringify({ error: 'Target not found' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      if (existing.is_locked) {
        return new Response(JSON.stringify({ error: 'Target is locked and cannot be deleted.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }

      const { error: delErr } = await supabaseAdmin.from('targets').delete().eq('id', id)
      if (delErr) throw delErr

      // Log in target_change_log
      await supabaseAdmin.from('target_change_log').insert({
        fy: existing.fy,
        month: existing.month,
        centre: existing.centre,
        product: existing.product,
        old_value: existing.target_amount,
        new_value: 0,
        changed_by: caller.email,
        changed_at: new Date().toISOString(),
        note: 'Deleted target record',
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
