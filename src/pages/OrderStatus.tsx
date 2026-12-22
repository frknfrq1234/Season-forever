import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CircleCheck, CircleX, Clock, CreditCard, Phone, ShoppingBag } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { toast } from 'sonner'
import { PageHeader, usePageMeta, VegMark } from '@/components/shared'
import { WhatsAppIcon } from '@/components/shared/icons'
import { StatusTimeline } from '@/components/shared/StatusTimeline'
import { ConfirmDialog, cx, EmptyState, ErrorState, PageLoader, Spinner } from '@/components/ui'
import { useLiveStatus } from '@/hooks/useLiveStatus'
import { usePaymentSettings, useSettings } from '@/hooks/useSite'
import { friendlyError, rpc } from '@/lib/api'
import { formatClock, formatDateTime, money, titleCase } from '@/lib/format'
import { ORDER_LABELS } from '@/lib/labels'
import { formatPhone, telLink, whatsappLink } from '@/lib/links'
import { payOnline } from '@/lib/razorpay'
import type { OrderStatus as Status, OrderView } from '@/lib/types'

const HEADLINES: Record<Status, string> = {
  awaiting_payment: 'Complete your payment',
  received: 'We have your order',
  accepted: 'Your order is confirmed',
  preparing: 'Your food is being prepared',
  ready: 'Ready for pickup',
  out_for_delivery: 'On its way to you',
  completed: 'Enjoy your meal',
  cancelled: 'Order cancelled',
}

export default function OrderStatus() {
  const { token = '' } = useParams()
  const location = useLocation()
  const queryClient = useQueryClient()
  const { settings } = useSettings()
  const { data: payments } = usePaymentSettings()
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [paying, setPaying] = useState(false)
  usePageMeta('Track your order')

  const { data: order, error, isLoading, refetch } = useQuery({
    queryKey: ['order', token],
    queryFn: () => rpc<OrderView | null>('get_order', { p_token: token }),
    refetchInterval: (q) => (q.state.data && ['completed', 'cancelled'].includes(q.state.data.status) ? false : 10_000),
  })
  useLiveStatus(`order:${token}`, () => void queryClient.invalidateQueries({ queryKey: ['order', token] }))

  if (isLoading) return <div className="pt-28"><PageLoader /></div>
  if (error) return <div className="container-page pt-28"><ErrorState error={error} retry={() => void refetch()} /></div>
  if (!order) {
    return (
      <div className="container-page pt-32 pb-16">
        <EmptyState title="Order not found">
          <p>Check the link, or find your order with its reference number.</p>
          <Link to="/my" className="btn btn-primary mt-4">
            Track an order
          </Link>
        </EmptyState>
      </div>
    )
  }

  const fmt = (n: number) => money(n, order.currency, settings.locale)
  const at = (s: Status) => {
    const found = order.history.find((h) => h.status === s)
    return found ? formatClock(found.at, settings.timezone) : undefined
  }
  const steps = (['received', 'accepted', 'preparing', order.order_type === 'delivery' ? 'out_for_delivery' : 'ready', 'completed'] as Status[]).map((s) => ({
    key: s,
    label: ORDER_LABELS[s],
    time: at(s),
  }))
  const ref = `SF-${order.order_no}`
  const whatsappText = [
    `Hello ${settings.restaurant_name}, this is about my order ${ref}.`,
    ...order.items.map((i) => `• ${i.quantity} × ${i.name}`),
    `Total: ${fmt(order.total)} (${order.order_type === 'delivery' ? 'Delivery' : 'Takeaway'})`,
    `Name: ${order.customer_name}`,
  ].join('\n')

  async function pay() {
    setPaying(true)
    try {
      const result = await payOnline('order', token)
      if (result === 'paid') toast.success('Payment received. Thank you!')
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setPaying(false)
      void refetch()
    }
  }

  const cancelled = order.status === 'cancelled'
  return (
    <>
      <PageHeader eyebrow={`Order ${ref} · ${titleCase(order.order_type)}`} title={HEADLINES[order.status]}>
        <p>Placed {formatDateTime(order.placed_at, settings.timezone)}. This page updates by itself.</p>
      </PageHeader>
      <div className="container-page grid items-start gap-8 py-10 lg:grid-cols-[1fr_24rem]">
        <div className="space-y-6">
          {(location.state as { justPlaced?: boolean } | null)?.justPlaced && order.status !== 'awaiting_payment' && !cancelled && (
            <div className="flex items-start gap-3 rounded-2xl border border-veg/30 bg-veg/8 p-4">
              <CircleCheck className="mt-0.5 size-5 shrink-0 text-veg" />
              <p className="text-sm">
                <strong className="text-forest-900">Thank you, {order.customer_name}!</strong> Your order has reached the restaurant. Keep this page open to follow its progress.
              </p>
            </div>
          )}

          <section className="card p-6" aria-live="polite">
            {cancelled ? (
              <div className="flex items-start gap-3">
                <CircleX className="mt-0.5 size-6 shrink-0 text-nonveg" />
                <div>
                  <p className="text-lg font-bold text-forest-900">This order was cancelled.</p>
                  {order.status_note && <p className="mt-1 text-sm text-ink-500">{order.status_note}</p>}
                  {order.payment_status === 'paid' && <p className="mt-2 text-sm">Your payment will be refunded to the original method.</p>}
                </div>
              </div>
            ) : order.status === 'awaiting_payment' ? (
              <div>
                <p className="text-sm">Your order will be sent to the kitchen as soon as your payment of <strong>{fmt(order.total)}</strong> is confirmed.</p>
                <div className="mt-4 flex flex-wrap gap-3">
                  {payments?.online_enabled && (
                    <button type="button" className="btn btn-gold" onClick={pay} disabled={paying}>
                      {paying ? <Spinner className="size-4" /> : <CreditCard className="size-4" />} Pay now
                    </button>
                  )}
                  <button type="button" className="btn btn-outline" onClick={() => setConfirmCancel(true)}>
                    Cancel order
                  </button>
                </div>
              </div>
            ) : (
              <>
                <StatusTimeline steps={steps} current={order.status} />
                {order.estimated_minutes && order.status !== 'completed' && (
                  <p className="mt-5 flex items-center gap-2 rounded-xl bg-gold-200/50 px-4 py-3 text-sm font-semibold text-gold-700">
                    <Clock className="size-4" /> Estimated {order.order_type === 'delivery' ? 'delivery' : 'ready'} time: about {order.estimated_minutes} minutes from acceptance
                  </p>
                )}
                {order.status_note && <p className="mt-4 text-sm text-ink-500">Note from the restaurant: {order.status_note}</p>}
              </>
            )}
          </section>

          <div className="flex flex-wrap gap-3">
            {settings.whatsapp && (
              <a className="btn btn-outline" href={whatsappLink(settings.whatsapp, whatsappText, settings.phone_country_code)} target="_blank" rel="noreferrer">
                <WhatsAppIcon className="size-4 text-[#1fa855]" /> Send order details on WhatsApp
              </a>
            )}
            {settings.phone && (
              <a className="btn btn-outline" href={telLink(settings.phone, settings.phone_country_code)}>
                <Phone className="size-4" /> Call the restaurant
              </a>
            )}
            {order.status === 'received' && order.payment_status !== 'paid' && (
              <button type="button" className="btn btn-danger-outline" onClick={() => setConfirmCancel(true)}>
                Cancel order
              </button>
            )}
            <Link to="/menu" className="btn btn-ghost">
              <ShoppingBag className="size-4" /> Order more
            </Link>
          </div>
        </div>

        <aside className="card p-6">
          <h2 className="text-2xl">Your order</h2>
          <ul className="mt-4 divide-y divide-cream-300">
            {order.items.map((i, index) => (
              <li key={index} className="py-2.5">
                <div className="flex justify-between gap-3 text-sm">
                  <span className="flex items-start gap-1.5">
                    <VegMark veg={i.is_veg} className="mt-0.5" />
                    <span>
                      {i.quantity} × {i.name}
                    </span>
                  </span>
                  <span className="font-semibold whitespace-nowrap">{fmt(i.line_total)}</span>
                </div>
                {i.instructions && <p className="mt-0.5 pl-6 text-xs text-ink-500 italic">“{i.instructions}”</p>}
              </li>
            ))}
          </ul>
          <dl className="mt-3 space-y-1 border-t border-cream-300 pt-3 text-sm">
            {order.discount > 0 && <Line label="Discount" value={`− ${fmt(order.discount)}`} />}
            {order.tax > 0 && <Line label={order.tax_label} value={fmt(order.tax)} />}
            {order.order_type === 'delivery' && <Line label="Delivery" value={order.delivery_charge > 0 ? fmt(order.delivery_charge) : 'Free'} />}
            <div className="flex justify-between pt-1 text-base font-bold text-forest-900">
              <dt>Total</dt>
              <dd>{fmt(order.total)}</dd>
            </div>
          </dl>
          <p className={cx('mt-3 text-sm font-semibold', order.payment_status === 'paid' ? 'text-veg' : 'text-gold-700')}>
            {order.payment_status === 'paid'
              ? 'Paid'
              : order.payment_status === 'refunded'
                ? 'Refunded'
                : order.payment_method === 'cod'
                  ? 'Cash on delivery'
                  : order.payment_method === 'counter'
                    ? 'Pay at the restaurant'
                    : 'Online payment pending'}
          </p>
          {order.delivery_address && <p className="mt-3 text-xs text-ink-500">Deliver to: {order.delivery_address}</p>}
          <p className="mt-1 text-xs text-ink-500">Phone: {formatPhone(order.customer_phone)}</p>
        </aside>
      </div>
      <ConfirmDialog
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        title="Cancel this order?"
        message="The restaurant has not started preparing it yet."
        confirmLabel="Cancel order"
        danger
        onConfirm={async () => {
          await rpc('cancel_by_guest', { p_kind: 'order', p_token: token })
          await refetch()
          toast.success('Your order has been cancelled.')
        }}
      />
    </>
  )
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <dt className="text-ink-500">{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}
