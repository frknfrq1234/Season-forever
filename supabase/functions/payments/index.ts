// Season Forever — online payments (Razorpay).
//
// POST { action: 'create', kind: 'order' | 'booking', token }
//   → creates a gateway order for the amount stored in OUR database (the browser never sends amounts)
// POST { action: 'verify', razorpay_order_id, razorpay_payment_id, razorpay_signature }
//   → checks the signature and confirms the money with Razorpay before marking anything as paid
//
// Deploy with verify_jwt = false (guests are not signed in; access is by unguessable tracking token).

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
const razorpayApi = () => env('RAZORPAY_API_BASE') || 'https://api.razorpay.com'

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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function db(path: string, init: RequestInit = {}) {
  const key = serviceKey()
  const headers: Record<string, string> = { apikey: key, 'Content-Type': 'application/json' }
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`
  const res = await fetch(`${supabaseUrl()}/rest/v1/${path}`, { ...init, headers: { ...headers, ...(init.headers as Record<string, string>) } })
  const text = await res.text()
  const data = text ? JSON.parse(text) : null
  if (!res.ok) throw new Error(data?.message ?? `Database error ${res.status}`)
  return data
}

const one = async (path: string) => (await db(path))?.[0] ?? null

async function razorpayCredentials() {
  const [settings, secrets] = await Promise.all([
    one('payment_settings?id=eq.1&select=online_enabled,razorpay_key_id'),
    one('payment_secrets?id=eq.1&select=razorpay_key_secret'),
  ])
  if (!settings?.online_enabled || !settings.razorpay_key_id || !secrets?.razorpay_key_secret) {
    throw new UserError('Online payment is not set up yet. Please choose another payment method.')
  }
  return { keyId: settings.razorpay_key_id as string, keySecret: secrets.razorpay_key_secret as string }
}

async function razorpay(keyId: string, keySecret: string, path: string, init: RequestInit = {}) {
  const res = await fetch(`${razorpayApi()}/v1/${path}`, {
    ...init,
    headers: { Authorization: `Basic ${btoa(`${keyId}:${keySecret}`)}`, 'Content-Type': 'application/json' },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    console.error('Razorpay error', res.status, data?.error?.description)
    throw new UserError('The payment gateway is not responding correctly. Please try again or pay another way.', 502)
  }
  return data
}

async function hmacHex(secret: string, message: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message))
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

async function createPayment(kind: string, token: string) {
  if (!UUID.test(token) || (kind !== 'order' && kind !== 'booking')) throw new UserError('Invalid request.')
  const { keyId, keySecret } = await razorpayCredentials()

  const record =
    kind === 'order'
      ? await one(`orders?tracking_token=eq.${token}&select=id,order_no,total,currency,status,payment_status,payment_method,customer_name,customer_phone`)
      : await one(`room_bookings?tracking_token=eq.${token}&select=id,booking_no,total,currency,status,payment_status,guest_name,guest_phone,guest_email`)
  if (!record) throw new UserError('We could not find that order.', 404)
  if (record.payment_status === 'paid') throw new UserError('This is already paid. Thank you!')
  if (kind === 'order' && (record.payment_method !== 'online' || record.status === 'cancelled')) {
    throw new UserError('This order cannot be paid online.')
  }
  if (kind === 'booking' && !['pending', 'confirmed', 'checked_in'].includes(record.status)) {
    throw new UserError('This booking cannot be paid online.')
  }

  const amount = Math.round(Number(record.total) * 100)
  if (!(amount >= 100)) throw new UserError('The amount is too small to pay online.')
  const reference = kind === 'order' ? `SF-${record.order_no}` : `SF-R${record.booking_no}`
  const business = await one('business_settings?id=eq.1&select=restaurant_name')

  const gatewayOrder = await razorpay(keyId, keySecret, 'orders', {
    method: 'POST',
    body: JSON.stringify({ amount, currency: record.currency, receipt: reference, notes: { kind, record_id: record.id } }),
  })

  await db('payments', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      [kind === 'order' ? 'order_id' : 'booking_id']: record.id,
      provider: 'razorpay',
      provider_order_id: gatewayOrder.id,
      amount: Number(record.total),
      currency: record.currency,
      status: 'created',
    }),
  })

  return {
    key_id: keyId,
    provider_order_id: gatewayOrder.id,
    amount,
    currency: record.currency,
    name: business?.restaurant_name ?? 'Season Forever',
    description: reference,
    prefill: {
      name: kind === 'order' ? record.customer_name : record.guest_name,
      contact: kind === 'order' ? record.customer_phone : record.guest_phone,
      email: kind === 'order' ? undefined : (record.guest_email ?? undefined),
    },
  }
}

async function verifyPayment(body: Record<string, unknown>) {
  const orderId = String(body.razorpay_order_id ?? '')
  const paymentId = String(body.razorpay_payment_id ?? '')
  const signature = String(body.razorpay_signature ?? '')
  if (!/^[A-Za-z0-9_]{4,64}$/.test(orderId) || !/^[A-Za-z0-9_]{4,64}$/.test(paymentId) || !signature) {
    throw new UserError('Invalid payment response.')
  }
  const { keyId, keySecret } = await razorpayCredentials()
  const expected = await hmacHex(keySecret, `${orderId}|${paymentId}`)
  if (!safeEqual(expected, signature)) throw new UserError('Payment verification failed.', 401)

  const record = await one(`payments?provider_order_id=eq.${orderId}&select=amount,currency`)
  if (!record) throw new UserError('Unknown payment.', 404)

  // Confirm with the gateway itself: right order, right amount, money captured.
  let payment = await razorpay(keyId, keySecret, `payments/${paymentId}`)
  const amount = Math.round(Number(record.amount) * 100)
  if (payment.order_id !== orderId || payment.amount !== amount || payment.currency !== record.currency) {
    throw new UserError('Payment details do not match this order.', 409)
  }
  if (payment.status === 'authorized') {
    payment = await razorpay(keyId, keySecret, `payments/${paymentId}/capture`, {
      method: 'POST',
      body: JSON.stringify({ amount, currency: record.currency }),
    })
  }
  if (payment.status !== 'captured') {
    throw new UserError('Your payment is still being processed. This page will update once it is confirmed.', 202)
  }

  await db('rpc/apply_payment_result', {
    method: 'POST',
    body: JSON.stringify({ p_provider_order_id: orderId, p_provider_payment_id: paymentId, p_status: 'paid', p_via: 'checkout' }),
  })
  return { ok: true, status: 'paid' }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405)
  try {
    const body = await req.json().catch(() => ({}))
    if (body.action === 'create') return reply(await createPayment(String(body.kind), String(body.token)))
    if (body.action === 'verify') return reply(await verifyPayment(body))
    return reply({ error: 'Unknown action' }, 400)
  } catch (error) {
    if (error instanceof UserError) return reply({ error: error.message }, error.status === 202 ? 409 : error.status)
    console.error(error)
    return reply({ error: 'Something went wrong while processing the payment.' }, 500)
  }
})
