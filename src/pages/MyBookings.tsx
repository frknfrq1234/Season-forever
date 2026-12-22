import { useQueries } from '@tanstack/react-query'
import { BedDouble, ClipboardList, Search, ShoppingBag, Armchair, ChevronRight } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { PageHeader, usePageMeta } from '@/components/shared'
import { EmptyState, Field, FormError, Spinner } from '@/components/ui'
import { useSettings } from '@/hooks/useSite'
import { friendlyError, rpc } from '@/lib/api'
import { formatDate, formatDateTime, formatTime, money } from '@/lib/format'
import { BOOKING_LABELS, ORDER_LABELS, RESERVATION_LABELS } from '@/lib/labels'
import { type HistoryEntry, rememberReference, useHistoryEntries } from '@/lib/store'
import type { BookingView, OrderView, ReservationView } from '@/lib/types'

const FN = { order: 'get_order', booking: 'get_booking', reservation: 'get_reservation' } as const
const PATH = { order: '/order', booking: '/booking', reservation: '/reservation' } as const
const ICON = { order: ShoppingBag, booking: BedDouble, reservation: Armchair } as const

function Summary({ entry, data }: { entry: HistoryEntry; data: unknown }) {
  const { settings } = useSettings()
  if (entry.kind === 'order') {
    const o = data as OrderView
    return (
      <>
        <p className="font-semibold text-forest-900">Order SF-{o.order_no} · {money(o.total, o.currency)}</p>
        <p className="text-xs text-ink-500">{formatDateTime(o.placed_at, settings.timezone)}</p>
        <span className="chip mt-1 bg-cream-200">{ORDER_LABELS[o.status]}</span>
      </>
    )
  }
  if (entry.kind === 'booking') {
    const b = data as BookingView
    return (
      <>
        <p className="font-semibold text-forest-900">{b.room_name} · SF-R{b.booking_no}</p>
        <p className="text-xs text-ink-500">
          {formatDate(b.check_in)} → {formatDate(b.check_out)}
        </p>
        <span className="chip mt-1 bg-cream-200">{BOOKING_LABELS[b.status]}</span>
      </>
    )
  }
  const r = data as ReservationView
  return (
    <>
      <p className="font-semibold text-forest-900">
        Table for {r.guests} · SF-T{r.reservation_no}
      </p>
      <p className="text-xs text-ink-500">
        {formatDate(r.date)} at {formatTime(r.time)}
      </p>
      <span className="chip mt-1 bg-cream-200">{RESERVATION_LABELS[r.status]}</span>
    </>
  )
}

export default function MyBookings() {
  usePageMeta('My orders & bookings')
  const entries = useHistoryEntries()
  const navigate = useNavigate()
  const results = useQueries({
    queries: entries.slice(0, 20).map((e) => ({
      queryKey: [e.kind, e.token],
      queryFn: () => rpc<unknown>(FN[e.kind], { p_token: e.token }),
      staleTime: 30_000,
    })),
  })
  const [code, setCode] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function lookup(e: FormEvent) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const found = await rpc<{ kind: HistoryEntry['kind']; token: string }>('lookup_reference', { p_code: code, p_phone: phone })
      rememberReference(found.kind, found.token)
      navigate(`${PATH[found.kind]}/${found.token}`)
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader eyebrow="Your history" title="Orders & bookings">
        Everything you have ordered or booked from this device, with live status.
      </PageHeader>
      <div className="container-page grid items-start gap-8 py-10 lg:grid-cols-[1fr_22rem]">
        <section>
          {entries.length === 0 ? (
            <EmptyState icon={<ClipboardList className="size-8" />} title="Nothing here yet">
              Your orders, room bookings and table reservations will appear here. Booked on another device? Use the finder.
            </EmptyState>
          ) : (
            <ul className="space-y-3">
              {entries.slice(0, 20).map((entry, i) => {
                const q = results[i]
                const Icon = ICON[entry.kind]
                return (
                  <li key={entry.token}>
                    <Link to={`${PATH[entry.kind]}/${entry.token}`} className="card flex items-center gap-4 p-4 transition hover:shadow-lift">
                      <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-forest-800 text-gold-300">
                        <Icon className="size-5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        {q.isLoading ? <Spinner /> : q.data ? <Summary entry={entry} data={q.data} /> : <p className="text-sm text-ink-500">Not available</p>}
                      </span>
                      <ChevronRight className="size-5 text-ink-400" />
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
        <aside className="card p-5">
          <h2 className="text-2xl">Find by reference</h2>
          <form onSubmit={lookup} className="mt-3 space-y-3">
            <Field label="Reference" hint="e.g. SF-1001 (order), SF-R1001 (room), SF-T1001 (table)">
              <input className="field uppercase" required value={code} onChange={(e) => setCode(e.target.value)} />
            </Field>
            <Field label="Mobile number used">
              <input className="field" required type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </Field>
            <FormError message={error} />
            <button type="submit" className="btn btn-primary w-full" disabled={busy}>
              {busy ? <Spinner className="size-4" /> : <Search className="size-4" />} Find
            </button>
          </form>
        </aside>
      </div>
    </>
  )
}
