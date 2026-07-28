import { createClient } from '@supabase/supabase-js'
import { getMsalToken } from '../authConfig'

const SUPABASE_URL  = import.meta.env.VITE_SUPABASE_URL
const SUPABASE_KEY  = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!SUPABASE_URL || !SUPABASE_KEY) {
  const missing = [!SUPABASE_URL && 'VITE_SUPABASE_URL', !SUPABASE_KEY && 'VITE_SUPABASE_ANON_KEY'].filter(Boolean).join(', ')
  throw new Error('Missing required environment variables: ' + missing + '. Check your .env file or Vercel settings.')
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)

export async function invokeEdgeFunction(functionName, options = {}) {
  const token = await getMsalToken()
  if (!token) {
    throw new Error('User not authenticated. Please log in again.')
  }

  const { data, error } = await supabase.functions.invoke(functionName, {
    method: options.method || 'POST',
    headers: {
      'x-msal-token': token,
      ...options.headers,
    },
    body: options.body,
  })

  if (error) {
    throw new Error(error.message || `API request to ${functionName} failed`)
  }

  return data
}

