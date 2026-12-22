// Season Forever — staff account management, callable only by an active OWNER.
// There is no public sign-up: accounts are created here (or in the Supabase dashboard).
// Deploy with verify_jwt = false; the caller's session token is verified below.

const env = (name: string) => Deno.env.get(name) ?? ''
// Read per request so the values are always current.
const supabaseUrl = () => env('SUPABASE_URL')
function serviceKey() {
  try {
    const keys = JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}')
    if (keys.default) return keys.default as string
  } catch {
    // fall through to the legacy variable
  }
  return env('SUPABASE_SERVICE_ROLE_KEY')
}

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

class UserError extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}

function serviceHeaders(): Record<string, string> {
  const key = serviceKey()
  const headers: Record<string, string> = { apikey: key, 'Content-Type': 'application/json' }
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`
  return headers
}

async function api(path: string, init: RequestInit = {}) {
  const res = await fetch(`${supabaseUrl()}${path}`, { ...init, headers: { ...serviceHeaders(), ...(init.headers as Record<string, string>) } })
  const text = await res.text()
  const data = text ? JSON.parse(text) : null
  if (!res.ok) throw new UserError(data?.message ?? data?.msg ?? data?.error_description ?? `Request failed (${res.status})`, 400)
  return data
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ROLES = ['owner', 'manager', 'staff']

async function requireOwner(req: Request) {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) throw new UserError('Please sign in again.', 401)
  const res = await fetch(`${supabaseUrl()}/auth/v1/user`, { headers: { apikey: serviceKey(), Authorization: `Bearer ${token}` } })
  if (!res.ok) throw new UserError('Please sign in again.', 401)
  const user = await res.json()
  const profile = (await api(`/rest/v1/admin_users?user_id=eq.${user.id}&select=role,is_active`))?.[0]
  if (!profile?.is_active || profile.role !== 'owner') throw new UserError('Only the owner can manage staff accounts.', 403)
  return user as { id: string }
}

function checkPassword(password: string) {
  if (password.length < 10) throw new UserError('Use a password of at least 10 characters.')
}

async function handle(req: Request) {
  const owner = await requireOwner(req)
  const body = await req.json().catch(() => ({}))

  if (body.action === 'create') {
    const email = String(body.email ?? '').trim().toLowerCase()
    const fullName = String(body.full_name ?? '').trim().slice(0, 80)
    const role = String(body.role ?? 'staff')
    const password = String(body.password ?? '')
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new UserError('Enter a valid email address.')
    if (!ROLES.includes(role)) throw new UserError('Unknown role.')
    checkPassword(password)
    const created = await api('/auth/v1/admin/users', {
      method: 'POST',
      body: JSON.stringify({ email, password, email_confirm: true }),
    })
    try {
      await api('/rest/v1/admin_users', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ user_id: created.id, email, full_name: fullName, role, must_change_password: true }),
      })
    } catch (error) {
      await api(`/auth/v1/admin/users/${created.id}`, { method: 'DELETE' }).catch(() => undefined)
      throw error
    }
    return { ok: true, user_id: created.id }
  }

  const userId = String(body.user_id ?? '')
  if (!UUID.test(userId)) throw new UserError('Choose a staff member.')

  if (body.action === 'update') {
    const patch: Record<string, unknown> = {}
    if (typeof body.full_name === 'string') patch.full_name = body.full_name.trim().slice(0, 80)
    if (typeof body.role === 'string') {
      if (!ROLES.includes(body.role)) throw new UserError('Unknown role.')
      patch.role = body.role
    }
    if (typeof body.is_active === 'boolean') patch.is_active = body.is_active
    if (userId === owner.id && (patch.role && patch.role !== 'owner' || patch.is_active === false)) {
      throw new UserError('You cannot remove your own owner access.')
    }
    await api(`/rest/v1/admin_users?user_id=eq.${userId}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(patch),
    })
    return { ok: true }
  }

  if (body.action === 'reset_password') {
    const password = String(body.password ?? '')
    checkPassword(password)
    await api(`/auth/v1/admin/users/${userId}`, { method: 'PUT', body: JSON.stringify({ password }) })
    if (userId !== owner.id) {
      await api(`/rest/v1/admin_users?user_id=eq.${userId}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ must_change_password: true }),
      })
    }
    return { ok: true }
  }

  if (body.action === 'remove') {
    if (userId === owner.id) throw new UserError('You cannot remove your own account.')
    const member = (await api(`/rest/v1/admin_users?user_id=eq.${userId}&select=user_id`))?.[0]
    if (!member) throw new UserError('Staff member not found.', 404)
    await api(`/auth/v1/admin/users/${userId}`, { method: 'DELETE' })
    await api(`/rest/v1/admin_users?user_id=eq.${userId}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } })
    return { ok: true }
  }

  throw new UserError('Unknown action.')
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405)
  try {
    return reply(await handle(req))
  } catch (error) {
    if (error instanceof UserError) return reply({ error: error.message }, error.status)
    console.error(error)
    return reply({ error: 'Something went wrong.' }, 500)
  }
})
