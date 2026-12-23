import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BedDouble, Ban, ChevronLeft, ChevronRight, Phone, Plus } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { WhatsAppIcon } from '@/components/shared/icons'
import { ConfirmDialog, cx, EmptyState, ErrorState, Modal, PageLoader } from '@/components/ui'
import { useSettings } from '@/hooks/useSite'
import { friendlyError, rpc, unwrap } from '@/lib/api'
import { addDays, asDate, formatDate, formatDateTime, money, plural, todayIn } from '@/lib/format'
import { formatPhone, telLink, whatsappLink } from '@/lib/links'
import { supabase } from '@/lib/supabase'
import type { BookingRow, BookingStatus, RoomRow } from '@/lib/types'
import { isPreview, sitePath } from '@/lib/preview'
import { useRole } from '../auth'
import { Chip, PageTitle, SearchInput, Tabs, type Tone } from '../components'
import { saveRow } from '../lib'
import { BlockDatesModal, ModifyBookingModal, NewBookingModal } from './bookingParts'

const LABEL: Record<BookingStatus, string> = {
  pending: 'Request',
  confirmed: 'Confirmed',
  checked_in: 'Checked in',
  checked_out: 'Checked out',
  rejected: 'Declined',
  cancelled: 'Cancelled',
}
const TONE: Record<BookingStatus, Tone> = { pending: 'amber', confirmed: 'blue', checked_in: 'green', checked_out: 'grey', rejected: 'red', cancelled: 'red' }
const SELECT = '*, rooms(name)'

type Tab = 'requests' | 'upcoming' | 'inhouse' | 'blocked' | 'history' | 'calendar'
type Action = { booking: BookingRow; status: BookingStatus; title: string; label: string; danger?: boolean; message: string }

export default function Bookings() {
  const { canManage } = useRole()
  const { settings } = useSettings()
  const today = todayIn(settings.timezone)
  const queryClient = useQueryClient()
  const [params, setParams] = useSearchParams()
  const tab = (params.get('tab') as Tab) || 'requests'
  const setTab = (t: Tab) => setParams({ tab: t }, { replace: true })
  const [search, setSearch] = useState('')
  const [openBooking, setOpenBooking] = useState<BookingRow | null>(null)
  const [action, setAction] = useState<Action | null>(null)
  const [modal, setModal] = useState<'new' | 'block' | null>(null)
  const [modifying, setModifying] = useState<BookingRow | null>(null)

  const open = useQuery({
    queryKey: ['admin', 'room_bookings', 'open'],
    queryFn: () => unwrap<BookingRow[]>(supabase.from('room_bookings').select(SELECT).in('status', ['pending', 'confirmed', 'checked_in']).order('check_in')),
    refetchInterval: 30_000,
  })
  const history = useQuery({
    queryKey: ['admin', 'room_bookings', 'history'],
    queryFn: () =>
      unwrap<BookingRow[]>(
        supabase.from('room_bookings').select(SELECT).in('status', ['checked_out', 'rejected', 'cancelled']).order('created_at', { ascending: false }).limit(200),
      ),
    enabled: tab === 'history',
  })
  const rooms = useQuery({
    queryKey: ['admin', 'rooms'],
    queryFn: () => unwrap<RoomRow[]>(supabase.from('rooms').select('*').order('sort_order').order('name')),
  })

  const all = open.data ?? []
  const requests = all.filter((b) => b.status === 'pending' && b.check_out > today).sort((a, b) => a.created_at.localeCompare(b.created_at))
  const upcoming = all.filter((b) => b.status === 'confirmed' && b.source !== 'block')
  const inHouse = all.filter((b) => b.status === 'checked_in')
  const blocked = all.filter((b) => b.source === 'block' && b.check_out > today)
  const term = search.trim().toLowerCase().replace(/^sf-?r?/, '')
  const list = ({ requests, upcoming, inhouse: inHouse, blocked, history: history.data ?? [], calendar: [] } as Record<Tab, BookingRow[]>)[tab].filter(
    (b) => !term || String(b.booking_no).includes(term) || b.guest_name.toLowerCase().includes(term) || b.guest_phone.includes(term),
  )
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['admin'] })
    await queryClient.invalidateQueries({ queryKey: ['room-search'] })
  }
  // Keep the open modal showing the latest copy of the booking.
  const current = openBooking ? (all.find((b) => b.id === openBooking.id) ?? history.data?.find((b) => b.id === openBooking.id) ?? openBooking) : null

  const ask = (booking: BookingRow, status: BookingStatus): Action => {
    const who = booking.source === 'block' ? 'these blocked dates' : `${booking.guest_name}, ${formatDate(booking.check_in)} → ${formatDate(booking.check_out)}`
    const map: Partial<Record<BookingStatus, Omit<Action, 'booking' | 'status'>>> = {
      confirmed: { title: 'Confirm booking?', label: 'Confirm booking', message: `${who}. The guest sees the confirmation immediately.` },
      rejected: { title: 'Decline request?', label: 'Decline', danger: true, message: `${who}. Tell the guest why if you can.` },
      cancelled: { title: booking.source === 'block' ? 'Unblock these dates?' : 'Cancel booking?', label: booking.source === 'block' ? 'Unblock' : 'Cancel booking', danger: true, message: `${who}. The room becomes available again.` },
      checked_in: { title: 'Check in guest?', label: 'Check in', message: `${who}.` },
      checked_out: { title: 'Check out guest?', label: 'Check out', message: `${who}. Remaining nights are released.` },
    }
    return { booking, status, ...map[status]! }
  }

  const buttons = (b: BookingRow, size = 'btn-sm') => (
    <>
      {b.status === 'pending' && (
        <>
          <button type="button" className={`btn btn-primary ${size}`} onClick={() => setAction(ask(b, 'confirmed'))}>
            Confirm
          </button>
          <button type="button" className={`btn btn-danger-outline ${size}`} onClick={() => setAction(ask(b, 'rejected'))}>
            Decline
          </button>
        </>
      )}
      {b.status === 'confirmed' && b.source !== 'block' && b.check_in <= addDays(today, 1) && (
        <button type="button" className={`btn btn-primary ${size}`} onClick={() => setAction(ask(b, 'checked_in'))}>
          Check in
        </button>
      )}
      {b.status === 'checked_in' && (
        <button type="button" className={`btn btn-primary ${size}`} onClick={() => setAction(ask(b, 'checked_out'))}>
          Check out
        </button>
      )}
      {b.source === 'block' && b.status === 'confirmed' && canManage && (
        <button type="button" className={`btn btn-outline ${size}`} onClick={() => setAction(ask(b, 'cancelled'))}>
          Unblock
        </button>
      )}
    </>
  )

  return (
    <>
      <PageTitle title="Room bookings" subtitle="Online requests arrive here for your approval.">
        <SearchInput value={search} onChange={setSearch} placeholder="Ref, name or phone" />
        {canManage && (
          <button type="button" className="btn btn-outline" onClick={() => setModal('block')} disabled={!rooms.data?.length}>
            <Ban className="size-4" /> Block dates
          </button>
        )}
        <button type="button" className="btn btn-primary" onClick={() => setModal('new')} disabled={!rooms.data?.length}>
          <Plus className="size-4" /> New booking
        </button>
      </PageTitle>
      <Tabs<Tab>
        tabs={[
          { id: 'requests', label: 'Requests', count: requests.length },
          { id: 'upcoming', label: 'Upcoming', count: upcoming.length },
          { id: 'inhouse', label: 'In house', count: inHouse.length },
          { id: 'calendar', label: 'Calendar' },
          { id: 'blocked', label: 'Blocked' },
          { id: 'history', label: 'History' },
        ]}
        value={tab}
        onChange={setTab}
      />

      {open.error ? (
        <ErrorState error={open.error} retry={() => void open.refetch()} />
      ) : open.isLoading || (tab === 'history' && history.isLoading) ? (
        <PageLoader />
      ) : tab === 'calendar' ? (
        <Occupancy rooms={rooms.data ?? []} pending={requests} today={today} onOpen={setOpenBooking} />
      ) : list.length === 0 ? (
        <EmptyState icon={<BedDouble className="size-8" />} title={tab === 'requests' ? 'No pending requests' : 'Nothing here'} />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {list.map((b) => (
            <li key={b.id} className={cx('card p-4', b.status === 'pending' && 'border-2 border-gold-400')}>
              <div className="flex items-center justify-between gap-2">
                <button type="button" className="cursor-pointer text-lg font-bold text-forest-900 hover:underline" onClick={() => setOpenBooking(b)}>
                  SF-R{b.booking_no}
                </button>
                <span className="flex gap-1.5">
                  {b.source === 'admin' && <Chip>Desk</Chip>}
                  {b.source === 'block' ? <Chip>Blocked</Chip> : <Chip tone={TONE[b.status]}>{LABEL[b.status]}</Chip>}
                </span>
              </div>
              <p className="mt-2 font-semibold text-forest-900">{b.guest_name}</p>
              <p className="text-sm text-ink-500">
                {b.rooms?.name}
                {b.unit_no ? ` · room ${b.unit_no}` : ''}
              </p>
              <p className="mt-2 text-sm">
                <strong>{formatDate(b.check_in)}</strong> → <strong>{formatDate(b.check_out)}</strong> · {plural(b.nights, 'night')}
              </p>
              {b.source !== 'block' && (
                <div className="mt-2 flex items-center justify-between text-sm">
                  <span>
                    {plural(b.adults, 'adult')}
                    {b.children ? `, ${plural(b.children, 'child', 'children')}` : ''} · <strong>{money(b.total, b.currency)}</strong>
                  </span>
                  <Chip tone={b.payment_status === 'paid' ? 'green' : 'grey'}>{b.payment_status === 'paid' ? 'Paid' : b.payment_method === 'online' ? 'Online unpaid' : 'Pay at property'}</Chip>
                </div>
              )}
              {b.special_requests && <p className="mt-2 rounded-lg bg-cream-200/60 px-2 py-1 text-xs">{b.special_requests}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                {buttons(b)}
                <button type="button" className="btn btn-outline btn-sm ml-auto" onClick={() => setOpenBooking(b)}>
                  Details
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {current && !action && !modifying && (
        <BookingModal booking={current} onClose={() => setOpenBooking(null)} onRefresh={refresh} actions={buttons(current, '')} onModify={() => setModifying(current)} onCancelBooking={() => setAction(ask(current, 'cancelled'))} />
      )}
      {modifying && rooms.data && (
        <ModifyBookingModal
          booking={modifying}
          rooms={rooms.data}
          onClose={() => setModifying(null)}
          onDone={() => {
            setModifying(null)
            setOpenBooking(null)
            void refresh()
          }}
        />
      )}
      {modal === 'new' && rooms.data && (
        <NewBookingModal
          rooms={rooms.data.filter((r) => r.is_active)}
          onClose={() => setModal(null)}
          onDone={() => {
            setModal(null)
            setTab('upcoming')
            void refresh()
          }}
        />
      )}
      {modal === 'block' && rooms.data && (
        <BlockDatesModal
          rooms={rooms.data}
          onClose={() => setModal(null)}
          onDone={() => {
            setModal(null)
            setTab('blocked')
            void refresh()
          }}
        />
      )}
      <ConfirmDialog
        open={Boolean(action)}
        onClose={() => setAction(null)}
        title={action?.title ?? ''}
        message={action?.message ?? ''}
        confirmLabel={action?.label}
        danger={action?.danger}
        withNote={action?.status === 'rejected' || action?.status === 'cancelled' || action?.status === 'confirmed'}
        noteLabel="Note to guest (optional)"
        onConfirm={async (note) => {
          if (!action) return
          await rpc('update_booking_status', { p_booking_id: action.booking.id, p_status: action.status, p_note: note })
          await refresh()
          setOpenBooking(null)
          toast.success(`SF-R${action.booking.booking_no}: ${LABEL[action.status].toLowerCase()}`)
        }}
      />
    </>
  )
}

function BookingModal({
  booking: b,
  onClose,
  onRefresh,
  onModify,
  onCancelBooking,
  actions,
}: {
  booking: BookingRow
  onClose: () => void
  onRefresh: () => Promise<unknown>
  onModify: () => void
  onCancelBooking: () => void
  actions: React.ReactNode
}) {
  const { settings } = useSettings()
  const [note, setNote] = useState(b.admin_note)
  const [method, setMethod] = useState('cash')
  const open = ['pending', 'confirmed', 'checked_in'].includes(b.status)
  const fmt = (n: number) => money(n, b.currency)
  const tracking = isPreview ? '' : ` Details: ${window.location.origin}${sitePath(`/booking/${b.tracking_token}`)}`
  const message = `Hello ${b.guest_name}, about your booking SF-R${b.booking_no} at ${settings.restaurant_name} (${b.rooms?.name}, ${formatDate(b.check_in)} to ${formatDate(b.check_out)}).${tracking}`

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={
        <span className="flex items-center gap-3">
          SF-R{b.booking_no} {b.source === 'block' ? <Chip>Blocked</Chip> : <Chip tone={TONE[b.status]}>{LABEL[b.status]}</Chip>}
        </span>
      }
      footer={
        <>
          {(b.status === 'confirmed' || b.status === 'pending') && b.source !== 'block' && (
            <button type="button" className="btn btn-danger-outline mr-auto" onClick={onCancelBooking}>
              Cancel booking
            </button>
          )}
          {open && (
            <button type="button" className="btn btn-outline" onClick={onModify}>
              Change dates / room
            </button>
          )}
          {actions}
        </>
      }
    >
      <div className="grid gap-6 text-sm md:grid-cols-2">
        <div className="space-y-3">
          <p className="text-base font-bold text-forest-900">{b.guest_name}</p>
          {b.guest_phone && (
            <div className="flex flex-wrap gap-2">
              <a className="btn btn-outline btn-sm" href={telLink(b.guest_phone, settings.phone_country_code)}>
                <Phone className="size-4" /> {formatPhone(b.guest_phone)}
              </a>
              <a className="btn btn-outline btn-sm" target="_blank" rel="noreferrer" href={whatsappLink(b.guest_phone, message, settings.phone_country_code)}>
                <WhatsAppIcon className="size-4 text-[#1fa855]" /> WhatsApp
              </a>
            </div>
          )}
          {b.guest_email && (
            <a href={`mailto:${b.guest_email}`} className="block break-all text-gold-700 underline">
              {b.guest_email}
            </a>
          )}
          <p>
            <strong>{b.rooms?.name}</strong>
            {b.unit_no ? ` · room ${b.unit_no}` : ''}
          </p>
          <p>
            {formatDate(b.check_in)} → {formatDate(b.check_out)} · {plural(b.nights, 'night')}
          </p>
          {b.source !== 'block' && (
            <p>
              {plural(b.adults, 'adult')}
              {b.children ? `, ${plural(b.children, 'child', 'children')}` : ''}
            </p>
          )}
          {b.special_requests && <p className="rounded-xl bg-cream-200/60 px-3 py-2">{b.special_requests}</p>}
          {b.status_note && <p className="text-ink-500">Guest note: {b.status_note}</p>}
          <p className="text-xs text-ink-500">
            Received {formatDateTime(b.created_at, settings.timezone)} via {b.source === 'website' ? 'website' : 'front desk'}
            {b.status === 'pending' && b.hold_expires_at ? ` · dates held until ${formatDateTime(b.hold_expires_at, settings.timezone)}` : ''}
          </p>
        </div>
        <div className="space-y-4">
          {b.source !== 'block' && (
            <dl className="space-y-1 rounded-xl border border-cream-300 p-3">
              <div className="flex justify-between">
                <dt>
                  {fmt(b.nightly_rate)} × {b.nights}
                </dt>
                <dd>{fmt(b.subtotal)}</dd>
              </div>
              {b.discount > 0 && (
                <div className="flex justify-between text-veg">
                  <dt>{b.offer_title ?? 'Discount'}</dt>
                  <dd>− {fmt(b.discount)}</dd>
                </div>
              )}
              {b.tax > 0 && (
                <div className="flex justify-between">
                  <dt>{settings.tax_label}</dt>
                  <dd>{fmt(b.tax)}</dd>
                </div>
              )}
              <div className="flex justify-between border-t border-cream-300 pt-1 text-base font-bold text-forest-900">
                <dt>Total</dt>
                <dd>{fmt(b.total)}</dd>
              </div>
              <p className={b.payment_status === 'paid' ? 'font-bold text-veg' : 'font-bold text-gold-700'}>
                {b.payment_status === 'paid' ? 'Paid' : b.payment_status === 'refunded' ? 'Refunded' : 'Not paid yet'}
              </p>
              {b.payment_status === 'unpaid' && ['pending', 'confirmed', 'checked_in', 'checked_out'].includes(b.status) && (
                <div className="flex gap-2 pt-1">
                  <select className="field py-1.5 text-sm" value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Payment received by">
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="card">Card</option>
                    <option value="bank">Bank transfer</option>
                  </select>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={async () => {
                      try {
                        await rpc('record_payment', { p_booking_id: b.id, p_method: method })
                        await onRefresh()
                        toast.success('Payment recorded')
                      } catch (e) {
                        toast.error(friendlyError(e))
                      }
                    }}
                  >
                    Mark paid
                  </button>
                </div>
              )}
            </dl>
          )}
          {b.status === 'cancelled' && b.payment_status === 'paid' && <p className="font-semibold text-nonveg">This guest paid online or in advance. Arrange the refund.</p>}
          <label className="block">
            <span className="field-label">Private staff note</span>
            <textarea className="field" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          {note !== b.admin_note && (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={async () => {
                try {
                  await saveRow('room_bookings', { admin_note: note }, b.id)
                  await onRefresh()
                  toast.success('Note saved')
                } catch (e) {
                  toast.error(friendlyError(e))
                }
              }}
            >
              Save note
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}

/** Fourteen-night grid: one row per physical room, plus pending requests per room type. */
function Occupancy({ rooms, pending, today, onOpen }: { rooms: RoomRow[]; pending: BookingRow[]; today: string; onOpen: (b: BookingRow) => void }) {
  const [start, setStart] = useState(today)
  const days = Array.from({ length: 14 }, (_, i) => addDays(start, i))
  const end = days[days.length - 1]
  const data = useQuery({
    queryKey: ['admin', 'room_bookings', 'calendar', start],
    queryFn: async () => {
      const nights = await unwrap<{ room_id: string; unit_no: number; night: string; booking_id: string }[]>(
        supabase.from('room_nights').select('room_id, unit_no, night, booking_id').gte('night', start).lte('night', end),
      )
      const ids = [...new Set(nights.map((n) => n.booking_id))]
      const bookings = ids.length ? await unwrap<BookingRow[]>(supabase.from('room_bookings').select(SELECT).in('id', ids)) : []
      return { nights, byId: new Map(bookings.map((b) => [b.id, b])) }
    },
    refetchInterval: 60_000,
  })
  const cell = new Map(data.data?.nights.map((n) => [`${n.room_id}:${n.unit_no}:${n.night}`, n.booking_id]))

  return (
    <div className="card overflow-hidden">
      <div className="flex items-center justify-between border-b border-cream-300 px-3 py-2">
        <button type="button" className="icon-btn" onClick={() => setStart(addDays(start, -7))} aria-label="Earlier">
          <ChevronLeft className="size-5" />
        </button>
        <p className="text-sm font-semibold text-forest-900">
          {formatDate(start, { day: 'numeric', month: 'short' })} – {formatDate(end, { day: 'numeric', month: 'short', year: 'numeric' })}
          {start !== today && (
            <button type="button" className="ml-3 cursor-pointer text-gold-700 underline" onClick={() => setStart(today)}>
              Today
            </button>
          )}
        </p>
        <button type="button" className="icon-btn" onClick={() => setStart(addDays(start, 7))} aria-label="Later">
          <ChevronRight className="size-5" />
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[52rem] table-fixed border-collapse text-xs">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 w-44 bg-cream-50 px-3 py-2 text-left">Room</th>
              {days.map((d) => (
                <th key={d} className={cx('px-0.5 py-1 font-semibold', d === today && 'bg-gold-200/60')}>
                  <span className="block text-ink-400">{asDate(d).toLocaleDateString('en-IN', { weekday: 'narrow', timeZone: 'UTC' })}</span>
                  {Number(d.slice(8))}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rooms.map((room) => {
              const requests = pending.filter((b) => b.room_id === room.id && b.check_in <= end && b.check_out > start)
              return [
                ...Array.from({ length: room.units }, (_, u) => (
                  <tr key={`${room.id}-${u}`} className="border-t border-cream-300/70">
                    <th className="sticky left-0 z-10 truncate bg-cream-50 px-3 py-1.5 text-left font-semibold text-forest-900">
                      {room.name}
                      {room.units > 1 ? ` #${u + 1}` : ''}
                    </th>
                    {days.map((d) => {
                      const id = cell.get(`${room.id}:${u + 1}:${d}`)
                      const booking = id ? data.data?.byId.get(id) : undefined
                      return (
                        <td key={d} className={cx('p-0.5', d === today && 'bg-gold-200/30')}>
                          {booking ? (
                            <button
                              type="button"
                              onClick={() => onOpen(booking)}
                              title={`${booking.guest_name} (SF-R${booking.booking_no})`}
                              className={cx(
                                'h-7 w-full cursor-pointer truncate rounded-md px-1 text-[10px] font-bold',
                                booking.source === 'block' ? 'bg-ink-400 text-white' : booking.status === 'checked_in' ? 'bg-veg text-white' : booking.status === 'checked_out' ? 'bg-cream-300 text-ink-500' : 'bg-forest-700 text-cream-50',
                              )}
                            >
                              {booking.source === 'block' ? '—' : booking.guest_name.slice(0, 6)}
                            </button>
                          ) : (
                            <div className="h-7 rounded-md bg-cream-100" />
                          )}
                        </td>
                      )
                    })}
                  </tr>
                )),
                requests.length > 0 && (
                  <tr key={`${room.id}-requests`}>
                    <th className="sticky left-0 z-10 bg-cream-50 px-3 py-1 text-left font-normal text-gold-700">↳ requests</th>
                    {days.map((d) => {
                      const waiting = requests.filter((b) => b.check_in <= d && b.check_out > d)
                      return (
                        <td key={d} className="p-0.5">
                          {waiting.length > 0 && (
                            <button type="button" onClick={() => onOpen(waiting[0])} className="h-5 w-full cursor-pointer rounded-md border border-dashed border-gold-500 bg-gold-200/70 text-[10px] font-bold">
                              {waiting.length}
                            </button>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                ),
              ]
            })}
          </tbody>
        </table>
      </div>
      <p className="flex flex-wrap gap-3 border-t border-cream-300 px-3 py-2 text-xs text-ink-500">
        <span className="flex items-center gap-1">
          <span className="size-3 rounded bg-forest-700" /> Confirmed
        </span>
        <span className="flex items-center gap-1">
          <span className="size-3 rounded bg-veg" /> In house
        </span>
        <span className="flex items-center gap-1">
          <span className="size-3 rounded bg-ink-400" /> Blocked
        </span>
        <span className="flex items-center gap-1">
          <span className="size-3 rounded border border-dashed border-gold-500 bg-gold-200" /> Pending request
        </span>
      </p>
    </div>
  )
}
