// Season Forever — Razorpay webhook (server-to-server confirmation).
// Configure in Razorpay → Settings → Webhooks with events: payment.captured, payment.failed,
// order.paid, refund.processed. Deploy with verify_jwt = false: the signature is the authentication.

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

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

async function db(path: string, init: RequestInit = {}) {
  const key = serviceKey()
  const headers: Record<string, string> = { apikey: key, 'Content-Type': 'application/json' }
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`
  const res = await fetch(`${supabaseUrl()}/rest/v1/${path}`, { ...init, headers })
  const text = await res.text()
  const data = text ? JSON.parse(text) : null
  if (!res.ok) throw new Error(data?.message ?? `Database error ${res.status}`)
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

const ID = /^[A-Za-z0-9_]{4,64}$/

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405)
  try {
    const raw = await req.text()
    const signature = req.headers.get('x-razorpay-signature') ?? ''
    const secrets = (await db('payment_secrets?id=eq.1&select=razorpay_webhook_secret'))?.[0]
    if (!secrets?.razorpay_webhook_secret) return reply({ error: 'Webhook is not configured' }, 503)
    if (!safeEqual(await hmacHex(secrets.razorpay_webhook_secret, raw), signature)) {
      return reply({ error: 'Invalid signature' }, 401)
    }

    const event = JSON.parse(raw)
    const payment = event?.payload?.payment?.entity
    const orderId: string = payment?.order_id ?? event?.payload?.order?.entity?.id ?? ''
    const paymentId: string = payment?.id ?? ''
    if (!ID.test(orderId)) return reply({ ignored: 'no order id' })

    const known = (await db(`payments?provider_order_id=eq.${orderId}&select=amount,currency`))?.[0]
    if (!known) return reply({ ignored: 'unknown order' })

    let status: 'paid' | 'failed' | 'refunded' | null = null
    if (event.event === 'payment.captured' || event.event === 'order.paid') {
      const paid = Number(payment?.amount ?? event?.payload?.order?.entity?.amount_paid)
      if (paid !== Math.round(Number(known.amount) * 100)) return reply({ ignored: 'amount mismatch' })
      status = 'paid'
    } else if (event.event === 'payment.failed') {
      status = 'failed'
    } else if (event.event === 'refund.processed') {
      // A partial refund leaves the order paid; only a full refund is recorded as refunded.
      if (payment?.refund_status === 'partial') return reply({ ignored: 'partial refund' })
      status = 'refunded'
    }
    if (!status) return reply({ ignored: event.event })

    await db('rpc/apply_payment_result', {
      method: 'POST',
      body: JSON.stringify({
        p_provider_order_id: orderId,
        p_provider_payment_id: paymentId,
        p_status: status,
        p_via: 'webhook',
        p_error: payment?.error_description ?? '',
      }),
    })
    return reply({ ok: true })
  } catch (error) {
    console.error(error)
    return reply({ error: 'Webhook processing failed' }, 500) // Razorpay retries
  }
})
