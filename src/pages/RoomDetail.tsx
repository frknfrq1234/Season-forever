import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, BedDouble, Check, ChevronLeft, ChevronRight, Clock, Expand, Ruler, Users } from 'lucide-react'
import { type FormEvent, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { SmartImage, usePageMeta } from '@/components/shared'
import { AvailabilityCalendar } from '@/components/shared/Calendar'
import { ContactButtons } from '@/components/shared/ContactButtons'
import { cx, EmptyState, ErrorState, Field, FormError, Honeypot, Modal, PageLoader, Spinner } from '@/components/ui'
import { usePaymentSettings, useRooms, useSettings } from '@/hooks/useSite'
import { friendlyError, rpc } from '@/lib/api'
import { addDays, formatDate, formatTime, money, plural, todayIn } from '@/lib/format'
import { guestDetails, rememberGuest, rememberReference } from '@/lib/store'
import { payOnline } from '@/lib/razorpay'
import { asset, isPreview } from '@/lib/preview'
import type { PublicRoom, RoomSearchResult } from '@/lib/types'
import { uuid } from '@/lib/uuid'

function Gallery({ room }: { room: PublicRoom }) {
  const [index, setIndex] = useState(0)
  const [zoom, setZoom] = useState(false)
  const images = room.images.length ? room.images : [null]
  const move = (d: number) => setIndex((i) => (i + d + images.length) % images.length)
  return (
    <div>
      <div className="relative overflow-hidden rounded-3xl shadow-soft">
        <SmartImage src={images[index]} alt={`${room.name}, photo ${index + 1}`} className="aspect-4/3 w-full sm:aspect-16/10" eager />
        {images.length > 1 && (
          <>
            <button type="button" onClick={() => move(-1)} className="icon-btn absolute top-1/2 left-3 -translate-y-1/2 bg-cream-50/90 hover:bg-cream-50" aria-label="Previous photo">
              <ChevronLeft className="size-5" />
            </button>
            <button type="button" onClick={() => move(1)} className="icon-btn absolute top-1/2 right-3 -translate-y-1/2 bg-cream-50/90 hover:bg-cream-50" aria-label="Next photo">
              <ChevronRight className="size-5" />
            </button>
          </>
        )}
        {images[index] && (
          <button type="button" onClick={() => setZoom(true)} className="icon-btn absolute right-3 bottom-3 bg-forest-950/70 text-cream-50 hover:bg-forest-950" aria-label="View full screen">
            <Expand className="size-4" />
          </button>
        )}
      </div>
      {images.length > 1 && (
        <div className="scrollbar-none mt-3 flex gap-3 overflow-x-auto">
          {images.map((src, i) => (
            <button key={i} type="button" onClick={() => setIndex(i)} aria-label={`Photo ${i + 1}`} className={cx('shrink-0 cursor-pointer overflow-hidden rounded-xl border-2', i === index ? 'border-gold-500' : 'border-transparent')}>
              <SmartImage src={src} alt="" className="h-16 w-24" />
            </button>
          ))}
        </div>
      )}
      <Modal open={zoom} onClose={() => setZoom(false)} title={room.name} size="xl">
        <img src={asset(images[index] ?? '')} alt={room.name} className="mx-auto max-h-[70dvh] w-full rounded-xl object-contain" />
      </Modal>
    </div>
  )
}

function BookingForm({ room, initial }: { room: PublicRoom; initial: { checkIn: string; checkOut: string; adults: number; children: number } }) {
  const { settings } = useSettings()
  const { data: payments } = usePaymentSettings()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const today = todayIn(settings.timezone)
  const maxDate = addDays(today, settings.max_advance_days + 30)
  const requestId = useRef(uuid())
  const [stay, setStay] = useState(initial)
  const [form, setForm] = useState(() => ({ ...guestDetails(), requests: '', website: '' }))
  const [method, setMethod] = useState<'pay_at_property' | 'online'>('pay_at_property')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const unavailable = useQuery({
    queryKey: ['room-dates', room.id, today],
    queryFn: () => rpc<string[]>('room_unavailable_dates', { p_room_id: room.id, p_from: today, p_to: maxDate }),
  })
  const complete = Boolean(stay.checkIn && stay.checkOut && stay.checkOut > stay.checkIn)
  const quote = useQuery({
    queryKey: ['room-search', stay.checkIn, stay.checkOut, stay.adults, stay.children],
    queryFn: () => rpc<RoomSearchResult[]>('search_rooms', { p_check_in: stay.checkIn, p_check_out: stay.checkOut, p_adults: stay.adults, p_children: stay.children }),
    enabled: complete,
    select: (rooms) => rooms.find((r) => r.id === room.id),
  })
  const q = quote.data?.quote
  const soldOut = quote.data && quote.data.available_units < 1
  const methods = [
    payments?.property_enabled !== false && { id: 'pay_at_property' as const, label: 'Pay at the property' },
    payments?.online_enabled && { id: 'online' as const, label: 'Pay online now' },
  ].filter(Boolean) as { id: 'pay_at_property' | 'online'; label: string }[]
  const selectedMethod = methods.find((m) => m.id === method)?.id ?? methods[0]?.id

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (!complete) return setError('Please choose your check-in and check-out dates.')
    setBusy(true)
    try {
      const result = await rpc<{ tracking_token: string; status: string }>('request_room_booking', {
        p: {
          client_request_id: requestId.current,
          room_id: room.id,
          check_in: stay.checkIn,
          check_out: stay.checkOut,
          adults: stay.adults,
          children: stay.children,
          name: form.name,
          phone: form.phone,
          email: form.email,
          special_requests: form.requests,
          payment_method: selectedMethod,
          website: form.website,
        },
      })
      requestId.current = uuid()
      rememberReference('booking', result.tracking_token)
      rememberGuest({ name: form.name, phone: form.phone, email: form.email })
      void queryClient.invalidateQueries({ queryKey: ['room-dates'] })
      if (selectedMethod === 'online') {
        try {
          if ((await payOnline('booking', result.tracking_token)) === 'paid') toast.success('Payment received.')
        } catch (payError) {
          toast.error(friendlyError(payError))
        }
      }
      navigate(`/booking/${result.tracking_token}`, { state: { justBooked: true } })
    } catch (err) {
      setError(friendlyError(err))
      void unavailable.refetch()
      void quote.refetch()
    } finally {
      setBusy(false)
    }
  }

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }))
  const rate = room.rate ?? room.price_per_night

  if (!settings.accept_room_bookings || !room.is_available) {
    return (
      <div className="card p-6">
        <p className="text-2xl font-bold text-forest-900">{money(rate, settings.currency_code)} <span className="text-sm font-normal text-ink-500">/ night</span></p>
        <p className="mt-3 text-sm text-ink-500">This room is not open for online booking right now.</p>
        <Link to={`/contact?category=room&about=${encodeURIComponent(room.name)}`} className="btn btn-primary mt-4 w-full">
          Enquire about this room
        </Link>
      </div>
    )
  }

  return (
    <form onSubmit={submit} className="card relative space-y-5 p-5 sm:p-6">
      <div className="flex items-baseline justify-between">
        <p className="text-2xl font-bold text-forest-900">
          {money(rate, settings.currency_code)} <span className="text-sm font-normal text-ink-500">/ night</span>
        </p>
        <span className="text-xs font-semibold text-ink-500">
          {formatTime(settings.check_in_time)} in · {formatTime(settings.check_out_time)} out
        </span>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Check-in">
          <input
            className="field"
            type="date"
            required
            min={today}
            max={maxDate}
            value={stay.checkIn}
            onChange={(e) => {
              const v = e.target.value
              setStay((s) => ({ ...s, checkIn: v, checkOut: v && (!s.checkOut || s.checkOut <= v) ? addDays(v, 1) : s.checkOut }))
            }}
          />
        </Field>
        <Field label="Check-out">
          <input className="field" type="date" required min={stay.checkIn ? addDays(stay.checkIn, 1) : today} value={stay.checkOut} onChange={(e) => setStay((s) => ({ ...s, checkOut: e.target.value }))} />
        </Field>
        <Field label="Adults">
          <select className="field" value={stay.adults} onChange={(e) => setStay((s) => ({ ...s, adults: Number(e.target.value) }))}>
            {Array.from({ length: room.max_adults }, (_, i) => i + 1).map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </Field>
        <Field label="Children">
          <select className="field" value={stay.children} onChange={(e) => setStay((s) => ({ ...s, children: Number(e.target.value) }))}>
            {Array.from({ length: room.max_children + 1 }, (_, i) => i).map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </Field>
      </div>

      <details className="rounded-2xl border border-cream-300 bg-white p-3" open={!initial.checkIn}>
        <summary className="cursor-pointer text-sm font-semibold text-forest-900">Availability calendar</summary>
        <div className="mt-3">
          {unavailable.isLoading ? (
            <div className="flex justify-center py-6">
              <Spinner />
            </div>
          ) : (
            <AvailabilityCalendar
              today={today}
              maxDate={maxDate}
              unavailable={new Set(unavailable.data ?? [])}
              checkIn={stay.checkIn}
              checkOut={stay.checkOut}
              onChange={(checkIn, checkOut) => setStay((s) => ({ ...s, checkIn, checkOut }))}
            />
          )}
        </div>
      </details>

      {complete && (
        <div className="rounded-2xl bg-cream-200/60 p-4 text-sm" aria-live="polite">
          {quote.isLoading ? (
            <Spinner />
          ) : quote.error ? (
            <p className="text-nonveg">{friendlyError(quote.error)}</p>
          ) : soldOut ? (
            <p className="font-semibold text-nonveg">Booked for these dates. Please try different dates.</p>
          ) : q ? (
            <dl className="space-y-1">
              <div className="flex justify-between">
                <dt>
                  {money(q.base_rate, q.currency)} × {plural(q.nights, 'night')}
                </dt>
                <dd>{money(q.subtotal, q.currency)}</dd>
              </div>
              {q.discount > 0 && (
                <div className="flex justify-between text-veg">
                  <dt>{q.offer_title ?? 'Offer'}</dt>
                  <dd>− {money(q.discount, q.currency)}</dd>
                </div>
              )}
              {q.tax > 0 && (
                <div className="flex justify-between">
                  <dt>
                    {q.tax_label} {q.tax_rate}%{q.prices_include_tax ? ' (included)' : ''}
                  </dt>
                  <dd>{money(q.tax, q.currency)}</dd>
                </div>
              )}
              <div className="flex justify-between border-t border-cream-300 pt-2 text-base font-bold text-forest-900">
                <dt>Total</dt>
                <dd>{money(q.total, q.currency)}</dd>
              </div>
              <p className="pt-1 text-xs text-ink-500">
                {formatDate(stay.checkIn)} → {formatDate(stay.checkOut)}
              </p>
            </dl>
          ) : null}
        </div>
      )}

      <div className="relative grid gap-3">
        <Field label="Your name">
          <input className="field" required minLength={2} maxLength={80} autoComplete="name" value={form.name} onChange={set('name')} />
        </Field>
        <Field label="Mobile number">
          <input className="field" required type="tel" inputMode="tel" autoComplete="tel" maxLength={20} value={form.phone} onChange={set('phone')} />
        </Field>
        <Field label="Email (optional)">
          <input className="field" type="email" autoComplete="email" maxLength={160} value={form.email} onChange={set('email')} />
        </Field>
        <Field label="Special requests (optional)">
          <textarea className="field" rows={2} maxLength={600} value={form.requests} onChange={set('requests')} placeholder="Arrival time, extra bed, …" />
        </Field>
        <Honeypot value={form.website} onChange={(v) => setForm((f) => ({ ...f, website: v }))} />
      </div>

      {methods.length > 1 && (
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Payment">
          {methods.map((m) => (
            <label key={m.id} className={cx('flex cursor-pointer items-center gap-2 rounded-xl border-2 px-3 py-2 text-sm font-semibold', selectedMethod === m.id ? 'border-forest-700 bg-forest-100/50' : 'border-cream-300 bg-white')}>
              <input type="radio" className="accent-forest-700" checked={selectedMethod === m.id} onChange={() => setMethod(m.id)} />
              {m.label}
            </label>
          ))}
        </div>
      )}

      <FormError message={error} />
      <button type="submit" className="btn btn-gold btn-lg w-full" disabled={busy || Boolean(soldOut) || !selectedMethod}>
        {busy && <Spinner className="size-4" />}
        {selectedMethod === 'online' ? 'Request & pay' : 'Request booking'}
      </button>
      <p className="text-center text-xs text-ink-500">
        Our team confirms every request. Dates are held for {settings.booking_hold_hours} hours while we review it.
      </p>
    </form>
  )
}

export default function RoomDetail() {
  const { slug } = useParams()
  const [params] = useSearchParams()
  const { data: rooms, isLoading, error, refetch } = useRooms()
  const { settings } = useSettings()
  const room = rooms?.find((r) => r.slug === slug)
  usePageMeta(room?.name ?? 'Room', room?.summary)

  if (isLoading) return <div className="pt-28"><PageLoader /></div>
  if (error) return <div className="container-page pt-28"><ErrorState error={error} retry={() => void refetch()} /></div>
  if (!room) {
    return (
      <div className="container-page pt-32 pb-16">
        <EmptyState title="Room not found">
          <Link to="/rooms" className="btn btn-primary mt-2">
            See all rooms
          </Link>
        </EmptyState>
      </div>
    )
  }

  const initial = {
    checkIn: params.get('in') ?? '',
    checkOut: params.get('out') ?? '',
    adults: Math.min(room.max_adults, Number(params.get('a') ?? Math.min(2, room.max_adults))),
    children: Math.min(room.max_children, Number(params.get('c') ?? 0)),
  }

  return (
    <div className="bg-cream-100">
      <div className="h-18 bg-forest-900 sm:h-20" />
      <div className="container-page py-8">
        <Link to="/rooms" className="inline-flex items-center gap-1.5 text-sm font-semibold text-gold-700 hover:underline">
          <ArrowLeft className="size-4" /> All rooms
        </Link>
        <div className="mt-4 grid items-start gap-10 lg:grid-cols-[1fr_26rem]">
          <div>
            <Gallery room={room} />
            <h1 className="mt-8 text-4xl sm:text-5xl">{room.name}</h1>
            <p className="mt-2 text-lg text-ink-500">{room.summary}</p>
            <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold text-forest-900">
              <li className="flex items-center gap-2">
                <Users className="size-5 text-gold-600" /> Up to {plural(room.max_guests, 'guest')} ({plural(room.max_adults, 'adult')}, {plural(room.max_children, 'child', 'children')})
              </li>
              {room.bed_type && (
                <li className="flex items-center gap-2">
                  <BedDouble className="size-5 text-gold-600" /> {room.bed_type}
                </li>
              )}
              {room.size_sqm && (
                <li className="flex items-center gap-2">
                  <Ruler className="size-5 text-gold-600" /> {room.size_sqm} m²
                </li>
              )}
              <li className="flex items-center gap-2">
                <Clock className="size-5 text-gold-600" /> Check-in {formatTime(settings.check_in_time)}, check-out {formatTime(settings.check_out_time)}
              </li>
            </ul>
            {room.description && <p className="mt-6 max-w-2xl leading-relaxed whitespace-pre-line">{room.description}</p>}
            {room.facilities.length > 0 && (
              <>
                <h2 className="mt-10 text-3xl">Facilities</h2>
                <ul className="mt-4 grid gap-2 sm:grid-cols-2">
                  {room.facilities.map((f) => (
                    <li key={f} className="flex items-center gap-2 text-sm">
                      <Check className="size-4 text-veg" /> {f}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
          <div className="lg:sticky lg:top-24">
            {isPreview ? (
              <div className="card p-6">
                <p className="text-2xl font-bold text-forest-900">
                  {money(room.rate ?? room.price_per_night, settings.currency_code)} <span className="text-sm font-normal text-ink-500">/ night</span>
                </p>
                <p className="mt-3 text-sm text-ink-500">To book this room, please get in touch.</p>
                <div className="mt-4 grid gap-2">
                  <ContactButtons message={`I would like to book the ${room.name}.`} />
                </div>
              </div>
            ) : (
              <BookingForm key={room.id} room={room} initial={initial} />
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
