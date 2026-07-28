import * as jose from 'npm:jose'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-action, x-msal-token',
  'Access-Control-Allow-Methods': 'POST, GET, PUT, PATCH, DELETE, OPTIONS',
}

const tenantId = Deno.env.get('AZURE_TENANT_ID')!
const clientId = Deno.env.get('AZURE_CLIENT_ID')!
const supabaseUrl = Deno.env.get('SUPABASE_URL')!
const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey)

const jwksUrl = `https://login.microsoftonline.com/${tenantId}/discovery/v2.0/keys`
const JWKS = jose.createRemoteJWKSet(new URL(jwksUrl))

export interface UserContext {
  email: string
  role: string
}

export async function verifyMsalToken(req: Request): Promise<UserContext> {
  const token = req.headers.get('x-msal-token')
  if (!token) {
    throw new Error('Missing MSAL token. Please log in again.')
  }

  // Verify signature and expiration
  const { payload } = await jose.jwtVerify(token, JWKS, {
    issuer: [
      `https://login.microsoftonline.com/${tenantId}/v2.0`,
      `https://sts.windows.net/${tenantId}/`
    ]
  })

  // Check audience
  if (payload.aud !== clientId && payload.aud !== `api://${clientId}`) {
    throw new Error('Invalid token audience')
  }

  const email = ((payload.preferred_username || payload.email || payload.upn) as string)?.toLowerCase().trim()
  if (!email) {
    throw new Error('No email found in token claims')
  }

  // Look up role in app_users
  const { data: user, error } = await supabaseAdmin
    .from('app_users')
    .select('role, is_active')
    .eq('email', email)
    .single()

  if (error || !user) {
    throw new Error(`User not authorized: email ${email} not found in app_users`)
  }

  if (!user.is_active) {
    throw new Error(`User account is inactive: ${email}`)
  }

  return { email, role: user.role }
}

export function handleOptions(req: Request): Response | null {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  return null
}
