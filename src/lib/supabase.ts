import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

/** False when the site was built without its Supabase settings. */
export const isConfigured = Boolean(url && key)

/** `VITE_SUPABASE_URL=/` means "same origin" (used by the local test setup behind a dev proxy). */
function resolveUrl(value: string | undefined) {
  if (!value) return 'http://localhost:54321'
  return value.startsWith('/') ? window.location.origin : value
}

export const supabaseUrl = resolveUrl(url)

export const supabase = createClient(supabaseUrl, key ?? 'missing-key', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  realtime: { params: { eventsPerSecond: 5 } },
})
