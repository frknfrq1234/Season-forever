import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Banknote, Bike, CreditCard, ShoppingBag, Store, Trash2 } from 'lucide-react'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { PageHeader, usePageMeta, VegMark } from '@/components/shared'
import { cx, EmptyState, ErrorState, Field, FormError, Honeypot, PageLoader, QuantityStepper, Spinner } from '@/components/ui'
import { useMenu, usePaymentSettings, useSettings } from '@/hooks/useSite'
import { friendlyError, rpc } from '@/lib/api'
import { money } from '@/lib/format'
import { openStatus } from '@/lib/hours'
import { phoneDigits } from '@/lib/links'
import { payOnline } from '@/lib/razorpay'
import { cart, guestDetails, rememberGuest, rememberReference, useCartItems } from '@/lib/store'
import type { OrderQuote, OrderReceipt, OrderType, PaymentMethod } from '@/lib/types'
import { uuid } from '@/lib/uuid'

export default function Checkout() {
  usePageMeta('Checkout')
  const navigate = useNavigate()
  const items = useCartItems()
  const { settings, loaded } = useSettings()
  const { data: payments } = usePaymentSettings()
  const { data: menu } = useMenu()
  const requestId = useRef(uuid())
  const [form, setForm] = useState(() => ({ ...guestDetails(), notes: '', website: '' }))
  const [orderType, setOrderType] = useState<OrderType>('takeaway')
  const [method, setMethod] = useState<PaymentMethod | ''>('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }))

  const types = [
    settings.delivery_enabled && { id: 'delivery' as const, label: 'Delivery', icon: Bike, note: 'To your door' },
    settings.takeaway_enabled && { id: 'takeaway' as const, label: 'Takeaway', icon: Store, note: 'Pick up from us' },
  ].filter(Boolean) as { id: OrderType; label: string; icon: typeof Bike; note: string }[]

  const methods = [
    orderType === 'delivery' && payments?.cod_enabled && { id: 'cod' as const, label: 'Cash on delivery', icon: Banknote },
    orderType === 'takeaway' && payments?.counter_enabled && { id: 'counter' as const, label: 'Pay at the restaurant', icon: Banknote },
    payments?.online_enabled && { id: 'online' as const, label: 'Pay online (UPI, cards, netbanking)', icon: CreditCard },
  ].filter(Boolean) as { id: PaymentMethod; label: string; icon: typeof Bike }[]

  useEffect(() => {
    if (types.length && !types.some((t) => t.id === orderType)) setOrderType(types[0].id)
  }, [loaded, types, orderType])
  useEffect(() => {
    if (methods.length && !methods.some((m) => m.id === method)) setMethod(methods[0].id)
  }, [methods, method])

  const payload = items.map((i) => ({ id: i.id, quantity: i.quantity, instructions: i.instructions }))
  const quote = useQuery({
    queryKey: ['quote', payload, orderType],
    queryFn: () => rpc<OrderQuote>('quote_order', { p: { items: payload, order_type: orderType } }),
    enabled: items.length > 0,
    placeholderData: keepPreviousData,
  })

  const fmt = (n: number) => money(n, quote.data?.currency ?? settings.currency_code, settings.locale)
  const status = openStatus(settings.weekly_hours, settings.timezone)
  const blocked = !settings.accept_online_orders
    ? 'Online ordering is paused at the moment. Please call us to order.'
    : status && !status.open && !settings.accept_orders_outside_hours
      ? `We are closed right now. ${status.label}.`
      : null

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (phoneDigits(form.phone, settings.phone_country_code).length < 10) return setError('Please enter a valid mobile number.')
    if (orderType === 'delivery' && form.address.trim().length < 8) return setError('Please enter your full delivery address.')
    if (!method) return setError('Please choose a payment method.')
    setBusy(true)
    try {
      const receipt = await rpc<OrderReceipt>('place_order', {
        p: {
          client_request_id: requestId.current,
          name: form.name,
          phone: form.phone,
          order_type: orderType,
          payment_method: method,
          delivery_address: form.address,
          landmark: form.landmark,
          special_instructions: form.notes,
          items: payload,
          website: form.website,
        },
      })
      requestId.current = uuid()
      rememberReference('order', receipt.tracking_token)
      rememberGuest({ name: form.name, phone: form.phone, address: form.address, landmark: form.landmark })
      if (method === 'online') {
        try {
          const result = await payOnline('order', receipt.tracking_token)
          if (result === 'paid') toast.success('Payment received — your order is with the restaurant.')
        } catch (payError) {
          toast.error(friendlyError(payError))
        }
      }
      navigate(`/order/${receipt.tracking_token}`, { replace: true, state: { justPlaced: true } })
      cart.clear()
    } catch (err) {
      setError(friendlyError(err))
      void quote.refetch()
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader eyebrow="Almost there" title="Checkout" />
      <div className="container-page py-10">
        {items.length === 0 ? (
          <EmptyState icon={<ShoppingBag className="size-8" />} title="Your cart is empty">
            <Link to="/menu" className="btn btn-primary mt-2">
              Browse the menu
            </Link>
          </EmptyState>
        ) : !loaded || !payments ? (
          <PageLoader />
        ) : (
          <form onSubmit={submit} className="grid items-start gap-8 lg:grid-cols-[1fr_24rem]" noValidate={false}>
            <div className="space-y-6">
              <section className="card p-5 sm:p-6">
                <h2 className="text-2xl">How would you like it?</h2>
                <div className="mt-4 grid grid-cols-2 gap-3" role="radiogroup" aria-label="Order type">
                  {types.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      role="radio"
                      aria-checked={orderType === t.id}
                      onClick={() => setOrderType(t.id)}
                      className={cx(
                        'flex cursor-pointer items-center gap-3 rounded-2xl border-2 p-4 text-left transition',
                        orderType === t.id ? 'border-forest-700 bg-forest-100/50' : 'border-cream-300 bg-white hover:border-forest-700/40',
                      )}
                    >
                      <t.icon className="size-6 shrink-0 text-gold-600" />
                      <span>
                        <span className="block font-bold text-forest-900">{t.label}</span>
                        <span className="block text-xs text-ink-500">{t.note}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </section>

              <section className="card p-5 sm:p-6">
                <h2 className="text-2xl">Your details</h2>
                <div className="relative mt-4 grid gap-4 sm:grid-cols-2">
                  <Field label="Name">
                    <input className="field" required minLength={2} maxLength={80} autoComplete="name" value={form.name} onChange={set('name')} />
                  </Field>
                  <Field label="Mobile number">
                    <input className="field" required type="tel" inputMode="tel" autoComplete="tel" maxLength={20} value={form.phone} onChange={set('phone')} placeholder="98765 43210" />
                  </Field>
                  {orderType === 'delivery' && (
                    <>
                      <Field label="Delivery address" className="sm:col-span-2">
                        <textarea className="field" required rows={3} maxLength={400} autoComplete="street-address" value={form.address} onChange={set('address')} placeholder="House / flat, street, area, city" />
                      </Field>
                      <Field label="Landmark (optional)" className="sm:col-span-2">
                        <input className="field" maxLength={120} value={form.landmark} onChange={set('landmark')} />
                      </Field>
                    </>
                  )}
                  <Field label="Instructions for the kitchen (optional)" className="sm:col-span-2">
                    <textarea className="field" rows={2} maxLength={600} value={form.notes} onChange={set('notes')} placeholder="e.g. less spicy, ring the bell twice" />
                  </Field>
                  <Honeypot value={form.website} onChange={(v) => setForm((f) => ({ ...f, website: v }))} />
                </div>
              </section>

              <section className="card p-5 sm:p-6">
                <h2 className="text-2xl">Payment</h2>
                <div className="mt-4 space-y-2" role="radiogroup" aria-label="Payment method">
                  {methods.map((m) => (
                    <label
                      key={m.id}
                      className={cx(
                        'flex cursor-pointer items-center gap-3 rounded-2xl border-2 px-4 py-3 transition',
                        method === m.id ? 'border-forest-700 bg-forest-100/50' : 'border-cream-300 bg-white',
                      )}
                    >
                      <input type="radio" name="payment" className="accent-forest-700" checked={method === m.id} onChange={() => setMethod(m.id)} />
                      <m.icon className="size-5 text-gold-600" />
                      <span className="text-sm font-semibold text-forest-900">{m.label}</span>
                    </label>
                  ))}
                  {methods.length === 0 && <p className="text-sm text-nonveg">No payment method is available for {orderType} right now.</p>}
                </div>
              </section>
            </div>

            <aside className="card sticky top-24 p-5 sm:p-6">
              <h2 className="text-2xl">Order summary</h2>
              {quote.error ? (
                <ErrorState error={quote.error} retry={() => void quote.refetch()} />
              ) : (
                <>
                  <ul className="mt-4 divide-y divide-cream-300">
                    {items.map((line) => {
                      const q = quote.data?.lines.find((l) => l.id === line.id)
                      const name = q?.name ?? menu?.items.find((m) => m.id === line.id)?.name ?? 'Dish'
                      return (
                        <li key={line.id} className="py-3">
                          <div className="flex justify-between gap-3">
                            <p className="flex items-start gap-1.5 text-sm font-semibold text-forest-900">
                              {q && <VegMark veg={q.is_veg} className="mt-0.5" />}
                              {name}
                            </p>
                            <p className="text-sm font-bold whitespace-nowrap text-forest-900">{q ? fmt(q.line_total) : '—'}</p>
                          </div>
                          {line.instructions && <p className="mt-0.5 text-xs text-ink-500 italic">“{line.instructions}”</p>}
                          <div className="mt-2 flex items-center gap-2">
                            <QuantityStepper small value={line.quantity} onChange={(v) => cart.setQuantity(line.id, v)} label={name} />
                            <button type="button" className="icon-btn size-8" onClick={() => cart.remove(line.id)} aria-label={`Remove ${name}`}>
                              <Trash2 className="size-4" />
                            </button>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                  <FormError message={quote.data?.problems.join(' ')} />
                  {quote.data && (
                    <dl className={cx('mt-3 space-y-1.5 border-t border-cream-300 pt-3 text-sm', quote.isFetching && 'opacity-60')}>
                      <Row label="Subtotal" value={fmt(quote.data.subtotal)} />
                      {quote.data.discount > 0 && <Row label="Offer discount" value={`− ${fmt(quote.data.discount)}`} accent />}
                      {quote.data.tax > 0 && (
                        <Row label={`${quote.data.tax_label} ${quote.data.tax_rate}%${quote.data.prices_include_tax ? ' (included)' : ''}`} value={fmt(quote.data.tax)} />
                      )}
                      {orderType === 'delivery' && <Row label="Delivery" value={quote.data.delivery_charge > 0 ? fmt(quote.data.delivery_charge) : 'Free'} />}
                      {orderType === 'delivery' && quote.data.free_delivery_above && quote.data.delivery_charge > 0 && (
                        <p className="text-xs text-gold-700">
                          Add {fmt(quote.data.free_delivery_above - (quote.data.subtotal - quote.data.discount))} more for free delivery.
                        </p>
                      )}
                      <div className="flex justify-between border-t border-cream-300 pt-2 text-lg font-bold text-forest-900">
                        <dt>Total</dt>
                        <dd>{fmt(quote.data.total)}</dd>
                      </div>
                    </dl>
                  )}
                </>
              )}
              {blocked && <FormError message={blocked} />}
              <FormError message={error} />
              <button
                type="submit"
                className="btn btn-gold btn-lg mt-5 w-full"
                disabled={busy || Boolean(blocked) || !quote.data || quote.data.problems.length > 0 || methods.length === 0}
              >
                {busy && <Spinner className="size-4" />}
                {method === 'online' ? 'Place order & pay' : 'Place order'}
              </button>
              <p className="mt-3 text-center text-xs text-ink-500">
                By ordering you agree to our{' '}
                <Link to="/policies/terms" className="underline">
                  terms
                </Link>
                .
              </p>
            </aside>
          </form>
        )}
      </div>
    </>
  )
}

function Row({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className={cx('flex justify-between gap-3', accent && 'text-veg')}>
      <dt className={accent ? '' : 'text-ink-500'}>{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  )
}
