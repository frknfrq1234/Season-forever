// Online payment flow. The server creates the gateway order and later verifies the payment;
// the browser is never trusted to say that money arrived.
import { invokeFunction } from './api'

type CreateResponse = {
  key_id: string
  provider_order_id: string
  amount: number
  currency: string
  name: string
  description: string
  prefill: { name?: string; contact?: string; email?: string }
}

type CheckoutResponse = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void; on: (event: string, cb: (r: unknown) => void) => void }
  }
}

function loadCheckoutScript() {
  return new Promise<void>((resolve, reject) => {
    if (window.Razorpay) return resolve()
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.onload = () => resolve()
    script.onerror = () => {
      script.remove()
      reject(new Error('Could not load the payment window. Check your connection and try again.'))
    }
    document.body.appendChild(script)
  })
}

/** Resolves 'paid' only after the server has verified the payment, or 'dismissed' if the guest closed the window. */
export async function payOnline(kind: 'order' | 'booking', token: string): Promise<'paid' | 'dismissed'> {
  const gateway = await invokeFunction<CreateResponse>('payments', { action: 'create', kind, token })
  await loadCheckoutScript()
  return new Promise((resolve, reject) => {
    const checkout = new window.Razorpay!({
      key: gateway.key_id,
      order_id: gateway.provider_order_id,
      amount: gateway.amount,
      currency: gateway.currency,
      name: gateway.name,
      description: gateway.description,
      prefill: gateway.prefill,
      theme: { color: '#133a2b' },
      handler: (response: CheckoutResponse) => {
        invokeFunction('payments', { action: 'verify', ...response })
          .then(() => resolve('paid'))
          .catch(reject)
      },
      modal: { ondismiss: () => resolve('dismissed') },
    })
    checkout.open()
  })
}
