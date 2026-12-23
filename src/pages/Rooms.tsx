import { useQuery } from '@tanstack/react-query'
import { BedDouble, Clock, Search } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { useSearchParams } from 'react-router'
import { CardSkeletons, PageHeader, RoomCard, usePageMeta } from '@/components/shared'
import { EmptyState, ErrorState, Field } from '@/components/ui'
import { useRooms, useSettings } from '@/hooks/useSite'
import { rpc } from '@/lib/api'
import { addDays, formatDate, formatTime, money, plural, todayIn } from '@/lib/format'
import { isPreview } from '@/lib/preview'
import type { RoomSearchResult } from '@/lib/types'

export default function Rooms() {
  usePageMeta('Rooms & suites', isPreview ? 'Browse our rooms.' : 'Check availability and book a comfortable room online.')
  const { settings } = useSettings()
  const [params, setParams] = useSearchParams()
  const today = todayIn(settings.timezone)
  const checkIn = params.get('in') ?? ''
  const checkOut = params.get('out') ?? ''
  const adults = Number(params.get('a') ?? 2)
  const children = Number(params.get('c') ?? 0)
  const searching = Boolean(checkIn && checkOut && checkOut > checkIn && checkIn >= today)

  const [form, setForm] = useState({ checkIn, checkOut, adults, children })
  const rooms = useRooms()
  const search = useQuery({
    queryKey: ['room-search', checkIn, checkOut, adults, children],
    queryFn: () => rpc<RoomSearchResult[]>('search_rooms', { p_check_in: checkIn, p_check_out: checkOut, p_adults: adults, p_children: children }),
    enabled: searching,
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    setParams({ in: form.checkIn, out: form.checkOut, a: String(form.adults), c: String(form.children) }, { preventScrollReset: true })
  }

  const query = searching ? `?${params.toString()}` : ''
  const results = searching ? search.data : rooms.data
  const loading = searching ? search.isLoading : rooms.isLoading
  const error = searching ? search.error : rooms.error

  return (
    <>
      <PageHeader eyebrow="Stay with us" title={settings.stay_title || 'Rooms & suites'} image={settings.stay_image_url ?? undefined}>
        {settings.stay_body}
      </PageHeader>
      <div className="container-page">
        {!isPreview && (
          <form onSubmit={submit} className="card relative z-10 -mt-6 grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_8rem_8rem_auto] lg:items-end">
            <Field label="Check-in">
              <input
                className="field"
                type="date"
                required
                min={today}
                max={addDays(today, settings.max_advance_days)}
                value={form.checkIn}
                onChange={(e) => {
                  const value = e.target.value
                  setForm((f) => ({ ...f, checkIn: value, checkOut: value && (!f.checkOut || f.checkOut <= value) ? addDays(value, 1) : f.checkOut }))
                }}
              />
            </Field>
            <Field label="Check-out">
              <input className="field" type="date" required min={form.checkIn ? addDays(form.checkIn, 1) : addDays(today, 1)} value={form.checkOut} onChange={(e) => setForm((f) => ({ ...f, checkOut: e.target.value }))} />
            </Field>
            <Field label="Adults">
              <select className="field" value={form.adults} onChange={(e) => setForm((f) => ({ ...f, adults: Number(e.target.value) }))}>
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </Field>
            <Field label="Children">
              <select className="field" value={form.children} onChange={(e) => setForm((f) => ({ ...f, children: Number(e.target.value) }))}>
                {[0, 1, 2, 3, 4].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </Field>
            <button type="submit" className="btn btn-gold btn-lg sm:col-span-2 lg:col-span-1">
              <Search className="size-4" /> Check availability
            </button>
          </form>
        )}

        <p className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-ink-500">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="size-4 text-gold-600" /> Check-in from {formatTime(settings.check_in_time)} · Check-out by {formatTime(settings.check_out_time)}
          </span>
          {searching && (
            <span className="font-semibold text-forest-900">
              {formatDate(checkIn)} → {formatDate(checkOut)} · {plural(adults, 'adult')}
              {children ? `, ${plural(children, 'child', 'children')}` : ''}
              <button type="button" className="ml-2 cursor-pointer text-gold-700 underline" onClick={() => setParams({}, { preventScrollReset: true })}>
                clear
              </button>
            </span>
          )}
        </p>

        <div className="py-8">
          {!isPreview && !settings.accept_room_bookings && (
            <p className="mb-6 rounded-2xl border border-gold-400/50 bg-gold-200/40 px-5 py-3 text-sm font-semibold text-gold-700">
              Online booking is paused at the moment. Please contact us to reserve a room.
            </p>
          )}
          {error ? (
            <ErrorState error={error} retry={() => void (searching ? search.refetch() : rooms.refetch())} />
          ) : loading ? (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              <CardSkeletons />
            </div>
          ) : !results?.length ? (
            <EmptyState icon={<BedDouble className="size-8" />} title="Rooms coming soon">
              We are updating our room listings. Please contact us for availability.
            </EmptyState>
          ) : (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {results.map((room) => {
                const r = room as RoomSearchResult
                return (
                  <RoomCard key={room.id} room={room} query={query}>
                    {searching && r.quote && (
                      <p
                        className={`mt-4 rounded-xl px-3 py-2 text-sm font-semibold ${
                          r.available_units > 0 && r.fits ? 'bg-veg/10 text-veg' : 'bg-nonveg/8 text-nonveg'
                        }`}
                      >
                        {!r.fits
                          ? `Sleeps up to ${r.max_guests} guests`
                          : r.available_units > 0
                            ? `Available${r.available_units <= 2 ? ` · only ${r.available_units} left` : ''} · ${money(r.quote.total, r.quote.currency)} for ${plural(r.quote.nights, 'night')}`
                            : 'Booked for these dates'}
                      </p>
                    )}
                  </RoomCard>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </>
  )
}
