// Minimal stand-in for the Razorpay API and signatures (tests never talk to the real gateway).
import { createHmac } from 'node:crypto'
import { createServer } from 'node:http'

export const testKeys = { keyId: 'rzp_test_key', keySecret: 'rzp_test_secret', webhookSecret: 'whsec_test' }

export const sign = (secret, message) => createHmac('sha256', secret).update(message).digest('hex')

/** What Razorpay Checkout hands back after a successful payment of a gateway order. */
export function paidResponse(orderId) {
  const paymentId = orderId.replace('order_', 'pay_')
  return { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: sign(testKeys.keySecret, `${orderId}|${paymentId}`) }
}

export function mockRazorpay() {
  const orders = new Map()
  const auth = `Basic ${Buffer.from(`${testKeys.keyId}:${testKeys.keySecret}`).toString('base64')}`
  const server = createServer((req, res) => {
    let raw = ''
    req.on('data', (c) => (raw += c))
    req.on('end', () => {
      const send = (body, status = 200) => {
        res.writeHead(status, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(body))
      }
      if (req.headers.authorization !== auth) return send({ error: { description: 'bad auth' } }, 401)
      if (req.method === 'POST' && req.url === '/v1/orders') {
        const body = JSON.parse(raw)
        const id = `order_${orders.size + 1}abcd`
        orders.set(id, body)
        return send({ id, amount: body.amount, currency: body.currency })
      }
      const m = req.url.match(/^\/v1\/payments\/(pay_[a-z0-9]+)$/)
      if (req.method === 'GET' && m) {
        const orderId = m[1].replace('pay_', 'order_')
        const o = orders.get(orderId)
        return o ? send({ id: m[1], order_id: orderId, amount: o.amount, currency: o.currency, status: 'captured' }) : send({}, 404)
      }
      send({}, 404)
    })
  })
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}`, orders, close: () => server.close() })),
  )
}
