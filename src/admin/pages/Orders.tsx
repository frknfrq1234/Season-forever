import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bike, ClipboardList, MapPin, Phone, Printer, Store } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { VegMark } from '@/components/shared'
import { WhatsAppIcon } from '@/components/shared/icons'
import { ConfirmDialog, cx, EmptyState, ErrorState, Modal, PageLoader, Spinner } from '@/components/ui'
import { useSettings } from '@/hooks/useSite'
import { friendlyError, rpc, unwrap } from '@/lib/api'
import { formatClock, formatDateTime, money, timeAgo } from '@/lib/format'
import { formatPhone, telLink, whatsappLink } from '@/lib/links'
import { supabase } from '@/lib/supabase'
import type { OrderRow, OrderStatus } from '@/lib/types'
import { isPreview, sitePath } from '@/lib/preview'
import { Chip, PageTitle, SearchInput, Tabs, type Tone } from '../components'
import { Receipt } from '../Receipt'

const LABEL: Record<OrderStatus, string> = {
  awaiting_payment: 'Awaiting payment',
  received: 'New',
  accepted: 'Accepted',
  preparing: 'Preparing',
  ready: 'Ready',
  out_for_delivery: 'Out for delivery',
  completed: 'Completed',
  cancelled: 'Cancelled',
}
const TONE: Record<OrderStatus, Tone> = {
  awaiting_payment: 'grey',
  received: 'amber',
  accepted: 'blue',
  preparing: 'violet',
  ready: 'green',
  out_for_delivery: 'violet',
  completed: 'green',
  cancelled: 'red',
}
const METHOD = { cod: 'Cash on delivery', counter: 'Pay at counter', online: 'Online' } as const

type Tab = 'new' | 'active' | 'completed' | 'cancelled'
const TAB_STATUSES: Record<Tab, OrderStatus[]> = {
  new: ['received', 'awaiting_payment'],
  active: ['accepted', 'preparing', 'ready', 'out_for_delivery'],
  completed: ['completed'],
  cancelled: ['cancelled'],
}

function nextStep(o: OrderRow): { status: OrderStatus; label: string } | null {
  switch (o.status) {
    case 'received':
      return { status: 'accepted', label: 'Accept order' }
    case 'accepted':
      return { status: 'preparing', label: 'Start preparing' }
    case 'preparing':
      return o.order_type === 'delivery' ? { status: 'out_for_delivery', label: 'Out for delivery' } : { status: 'ready', label: 'Ready for pickup' }
    case 'ready':
    case 'out_for_delivery':
      return { status: 'completed', label: 'Mark completed' }
    default:
      return null
  }
}

const SELECT = '*, order_items(*)'

export default function Orders() {
  const queryClient = useQueryClient()
  const { settings } = useSettings()
  const [tab, setTab] = useState<Tab>('new')
  const [search, setSearch] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [accepting, setAccepting] = useState<OrderRow | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const active = useQuery({
    queryKey: ['admin', 'orders', 'active'],
    queryFn: () =>
      unwrap<OrderRow[]>(supabase.from('orders').select(SELECT).in('status', [...TAB_STATUSES.new, ...TAB_STATUSES.active]).order('placed_at')),
    refetchInterval: 20_000,
  })
  const done = useQuery({
    queryKey: ['admin', 'orders', 'done'],
    queryFn: () =>
      unwrap<OrderRow[]>(supabase.from('orders').select(SELECT).in('status', ['completed', 'cancelled']).order('placed_at', { ascending: false }).limit(200)),
    enabled: tab === 'completed' || tab === 'cancelled',
  })
  const source = tab === 'new' || tab === 'active' ? active : done
  const term = search.trim().toLowerCase().replace(/^sf-?/, '')
  const orders = (source.data ?? []).filter(
    (o) =>
      TAB_STATUSES[tab].includes(o.status) &&
      (!term || String(o.order_no).includes(term) || o.customer_name.toLowerCase().includes(term) || o.customer_phone.includes(term)),
  )
  // Paid-for orders come first in the "new" list; unpaid online attempts sink to the bottom.
  if (tab === 'new') orders.sort((a, b) => Number(a.status === 'awaiting_payment') - Number(b.status === 'awaiting_payment'))

  const openOrder = [...(active.data ?? []), ...(done.data ?? [])].find((o) => o.id === openId) ?? null

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin'] })
  async function move(order: OrderRow, status: OrderStatus, note = '', eta?: number) {
    await rpc('update_order_status', { p_order_id: order.id, p_status: status, p_note: note, p_eta: eta ?? null })
    await refresh()
  }
  async function advance(order: OrderRow) {
    const step = nextStep(order)
    if (!step) return
    if (step.status === 'accepted') return setAccepting(order)
    setBusyId(order.id)
    try {
      await move(order, step.status)
      toast.success(`SF-${order.order_no}: ${LABEL[step.status].toLowerCase()}`)
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <>
      <PageTitle title="Food orders" subtitle="New orders appear here instantly.">
        <SearchInput value={search} onChange={setSearch} placeholder="Order no, name or phone" />
      </PageTitle>
      <Tabs
        tabs={[
          { id: 'new', label: 'New', count: active.data?.filter((o) => o.status === 'received').length },
          { id: 'active', label: 'In progress', count: active.data?.filter((o) => TAB_STATUSES.active.includes(o.status)).length },
          { id: 'completed', label: 'Completed' },
          { id: 'cancelled', label: 'Cancelled' },
        ]}
        value={tab}
        onChange={setTab}
      />
      {source.error ? (
        <ErrorState error={source.error} retry={() => void source.refetch()} />
      ) : source.isLoading ? (
        <PageLoader />
      ) : orders.length === 0 ? (
        <EmptyState icon={<ClipboardList className="size-8" />} title={tab === 'new' ? 'No new orders' : 'Nothing here'} />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {orders.map((o) => {
            const step = nextStep(o)
            return (
              <li key={o.id} className={cx('card flex flex-col p-4', o.status === 'received' && 'border-2 border-gold-400', o.status === 'awaiting_payment' && 'opacity-70')}>
                <div className="flex items-center justify-between gap-2">
                  <button type="button" onClick={() => setOpenId(o.id)} className="cursor-pointer text-lg font-bold text-forest-900 hover:underline">
                    SF-{o.order_no}
                  </button>
                  <Chip tone={TONE[o.status]}>{LABEL[o.status]}</Chip>
                </div>
                <div className="mt-1 flex items-center gap-2 text-xs text-ink-500">
                  {o.order_type === 'delivery' ? <Bike className="size-4" /> : <Store className="size-4" />}
                  {o.order_type === 'delivery' ? 'Delivery' : 'Takeaway'} · {timeAgo(o.placed_at)} · {formatClock(o.placed_at, settings.timezone)}
                </div>
                <p className="mt-3 text-sm font-semibold text-forest-900">
                  {o.customer_name}{' '}
                  <a href={telLink(o.customer_phone, settings.phone_country_code)} className="font-normal text-gold-700 hover:underline">
                    {formatPhone(o.customer_phone)}
                  </a>
                </p>
                <ul className="mt-2 flex-1 space-y-0.5 text-sm">
                  {[...o.order_items]
                    .sort((a, b) => a.position - b.position)
                    .map((i) => (
                      <li key={i.id}>
                        <strong>{i.quantity}×</strong> {i.name}
                        {i.instructions && <span className="text-xs text-nonveg"> ({i.instructions})</span>}
                      </li>
                    ))}
                </ul>
                {o.special_instructions && <p className="mt-2 rounded-lg bg-gold-200/50 px-2 py-1 text-xs font-semibold">{o.special_instructions}</p>}
                <div className="mt-3 flex items-center justify-between border-t border-cream-300 pt-3">
                  <span className="font-bold text-forest-900">{money(o.total, o.currency)}</span>
                  <Chip tone={o.payment_status === 'paid' ? 'green' : 'grey'}>{o.payment_status === 'paid' ? 'Paid' : o.payment_status === 'refunded' ? 'Refunded' : METHOD[o.payment_method]}</Chip>
                </div>
                <div className="mt-3 flex gap-2">
                  {step && (
                    <button type="button" className="btn btn-primary btn-sm flex-1" disabled={busyId === o.id} onClick={() => void advance(o)}>
                      {busyId === o.id && <Spinner className="size-4" />} {step.label}
                    </button>
                  )}
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setOpenId(o.id)}>
                    Details
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <AcceptModal order={accepting} onClose={() => setAccepting(null)} onAccept={(order, eta) => move(order, 'accepted', '', eta)} />
      <OrderModal order={openOrder} onClose={() => setOpenId(null)} onMove={move} onAdvance={advance} onRefresh={refresh} />
    </>
  )
}

function AcceptModal({ order, onClose, onAccept }: { order: OrderRow | null; onClose: () => void; onAccept: (o: OrderRow, eta: number) => Promise<void> }) {
  const [minutes, setMinutes] = useState(30)
  const [busy, setBusy] = useState(false)
  if (!order) return null
  return (
    <Modal
      open
      onClose={onClose}
      title={`Accept SF-${order.order_no}`}
      size="sm"
      footer={
        <button
          type="button"
          className="btn btn-primary w-full"
          disabled={busy || minutes < 1}
          onClick={async () => {
            setBusy(true)
            try {
              await onAccept(order, minutes)
              toast.success(`SF-${order.order_no} accepted`)
              onClose()
            } catch (e) {
              toast.error(friendlyError(e))
              onClose()
            } finally {
              setBusy(false)
            }
          }}
        >
          {busy && <Spinner className="size-4" />} Accept — ready in {minutes} min
        </button>
      }
    >
      <p className="text-sm">How long until {order.order_type === 'delivery' ? 'it reaches the guest' : 'it is ready for pickup'}? The guest sees this estimate.</p>
      <div className="mt-4 grid grid-cols-4 gap-2">
        {[15, 20, 30, 40, 45, 60, 75, 90].map((m) => (
          <button key={m} type="button" onClick={() => setMinutes(m)} className={cx('btn btn-sm', minutes === m ? 'btn-primary' : 'btn-outline')}>
            {m} min
          </button>
        ))}
      </div>
      <label className="mt-4 block">
        <span className="field-label">Or enter minutes</span>
        <input className="field" type="number" min={1} max={600} value={minutes} onChange={(e) => setMinutes(Math.min(600, Number(e.target.value)))} />
      </label>
    </Modal>
  )
}

function OrderModal({
  order,
  onClose,
  onMove,
  onAdvance,
  onRefresh,
}: {
  order: OrderRow | null
  onClose: () => void
  onMove: (o: OrderRow, s: OrderStatus, note?: string) => Promise<void>
  onAdvance: (o: OrderRow) => Promise<void>
  onRefresh: () => Promise<unknown>
}) {
  const { settings } = useSettings()
  const [cancel, setCancel] = useState(false)
  const [method, setMethod] = useState('cash')
  const [recording, setRecording] = useState(false)
  const history = useQuery({
    queryKey: ['admin', 'orders', 'history', order?.id, order?.status],
    queryFn: () =>
      unwrap<{ id: number; status: OrderStatus; note: string; created_at: string }[]>(
        supabase.from('order_status_history').select('id, status, note, created_at').eq('order_id', order!.id).order('id'),
      ),
    enabled: Boolean(order),
  })
  if (!order) return null
  const fmt = (n: number) => money(n, order.currency, settings.locale)
  const step = nextStep(order)
  const open = order.status !== 'completed' && order.status !== 'cancelled'
  const tracking = isPreview ? '' : ` Track it here: ${window.location.origin}${sitePath(`/order/${order.tracking_token}`)}`
  const message = `Hello ${order.customer_name}, your order SF-${order.order_no} from ${settings.restaurant_name} is ${LABEL[order.status].toLowerCase()}.${tracking}`
  const address = [order.delivery_address, order.landmark].filter(Boolean).join(', ')

  return (
    <>
      <Modal
        open={!cancel}
        onClose={onClose}
        size="lg"
        title={
          <span className="flex items-center gap-3">
            SF-{order.order_no} <Chip tone={TONE[order.status]}>{LABEL[order.status]}</Chip>
          </span>
        }
        footer={
          <>
            {open && (
              <button type="button" className="btn btn-danger-outline mr-auto" onClick={() => setCancel(true)}>
                Cancel order
              </button>
            )}
            <button type="button" className="btn btn-outline" onClick={() => window.print()}>
              <Printer className="size-4" /> Print
            </button>
            {step && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  if (step.status === 'accepted') onClose()
                  void onAdvance(order)
                }}
              >
                {step.label}
              </button>
            )}
          </>
        }
      >
        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-4 text-sm">
            <div>
              <p className="text-base font-bold text-forest-900">{order.customer_name}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <a className="btn btn-outline btn-sm" href={telLink(order.customer_phone, settings.phone_country_code)}>
                  <Phone className="size-4" /> {formatPhone(order.customer_phone)}
                </a>
                <a className="btn btn-outline btn-sm" target="_blank" rel="noreferrer" href={whatsappLink(order.customer_phone, message, settings.phone_country_code)}>
                  <WhatsAppIcon className="size-4 text-[#1fa855]" /> Send update
                </a>
              </div>
            </div>
            <p className="text-ink-500">
              {order.order_type === 'delivery' ? 'Delivery' : 'Takeaway'} · placed {formatDateTime(order.placed_at, settings.timezone)}
              {order.estimated_minutes ? ` · estimate ${order.estimated_minutes} min` : ''}
            </p>
            {address && (
              <p className="flex gap-2">
                <MapPin className="size-4 shrink-0 text-gold-600" />
                <span>
                  {address}
                  <a className="ml-2 font-semibold text-gold-700 underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${address} ${settings.city}`)}`}>
                    Map
                  </a>
                </span>
              </p>
            )}
            {order.special_instructions && <p className="rounded-xl bg-gold-200/50 px-3 py-2 font-semibold">{order.special_instructions}</p>}
            <div className="rounded-xl border border-cream-300 p-3">
              <p>
                <strong>Payment:</strong> {METHOD[order.payment_method]} ·{' '}
                <span className={order.payment_status === 'paid' ? 'font-bold text-veg' : 'font-bold text-gold-700'}>{order.payment_status}</span>
              </p>
              {order.payment_status !== 'paid' && order.payment_status !== 'refunded' && order.status !== 'cancelled' && (
                <div className="mt-2 flex gap-2">
                  <select className="field py-1.5 text-sm" value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Payment received by">
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="card">Card</option>
                    <option value="bank">Bank transfer</option>
                  </select>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={recording}
                    onClick={async () => {
                      setRecording(true)
                      try {
                        await rpc('record_payment', { p_order_id: order.id, p_method: method })
                        await onRefresh()
                        toast.success('Payment recorded')
                      } catch (e) {
                        toast.error(friendlyError(e))
                      } finally {
                        setRecording(false)
                      }
                    }}
                  >
                    Mark paid
                  </button>
                </div>
              )}
              {order.status === 'cancelled' && order.payment_status === 'paid' && (
                <p className="mt-2 font-semibold text-nonveg">Refund this payment from your Razorpay dashboard or in cash.</p>
              )}
            </div>
            {history.data && history.data.length > 0 && (
              <ul className="space-y-1 text-xs text-ink-500">
                {history.data.map((h) => (
                  <li key={h.id}>
                    {formatDateTime(h.created_at, settings.timezone)} — {LABEL[h.status]}
                    {h.note ? `: ${h.note}` : ''}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <ul className="divide-y divide-cream-300 text-sm">
              {[...order.order_items]
                .sort((a, b) => a.position - b.position)
                .map((i) => (
                  <li key={i.id} className="py-2">
                    <div className="flex justify-between gap-3">
                      <span className="flex items-start gap-1.5">
                        <VegMark veg={i.is_veg} className="mt-0.5" />
                        {i.quantity} × {i.name}
                      </span>
                      <span className="font-semibold">{fmt(i.line_total)}</span>
                    </div>
                    {i.instructions && <p className="pl-6 text-xs text-nonveg">{i.instructions}</p>}
                  </li>
                ))}
            </ul>
            <dl className="mt-3 space-y-1 border-t border-cream-300 pt-3 text-sm">
              <Row label="Subtotal" value={fmt(order.subtotal)} />
              {order.discount > 0 && <Row label="Discount" value={`− ${fmt(order.discount)}`} />}
              {order.tax > 0 && <Row label={settings.tax_label} value={fmt(order.tax)} />}
              {order.delivery_charge > 0 && <Row label="Delivery" value={fmt(order.delivery_charge)} />}
              <div className="flex justify-between text-base font-bold text-forest-900">
                <dt>Total</dt>
                <dd>{fmt(order.total)}</dd>
              </div>
            </dl>
          </div>
        </div>
      </Modal>
      <Receipt order={order} />
      <ConfirmDialog
        open={cancel}
        onClose={() => setCancel(false)}
        title={`Cancel SF-${order.order_no}?`}
        message="The guest will see that the order was cancelled, with your reason."
        confirmLabel="Cancel order"
        noteLabel="Reason shown to the guest"
        withNote
        danger
        onConfirm={async (note) => {
          await onMove(order, 'cancelled', note)
          toast.success('Order cancelled')
          onClose()
        }}
      />
    </>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <dt className="text-ink-500">{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}
