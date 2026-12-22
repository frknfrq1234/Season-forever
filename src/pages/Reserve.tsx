import { useQueryClient } from '@tanstack/react-query'
import { Armchair, PartyPopper } from 'lucide-react'
import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { PageHeader, usePageMeta } from '@/components/shared'
import { cx, Field, FormError, Honeypot, Spinner } from '@/components/ui'
import { useSettings } from '@/hooks/useSite'
import { friendlyError, rpc } from '@/lib/api'
import { addDays, formatDate, formatTime, todayIn } from '@/lib/format'
import { hoursSummary, timeSlots } from '@/lib/hours'
import { guestDetails, rememberGuest, rememberReference } from '@/lib/store'
import { uuid } from '@/lib/uuid'

const OCCASIONS = ['', 'Birthday', 'Anniversary', 'Family gathering', 'Business meal', 'Date night', 'Other']

export default function Reserve() {
  usePageMeta('Reserve a table', 'Book a table online in under a minute.')
  const { settings } = useSettings()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const today = todayIn(settings.timezone)
  const requestId = useRef(uuid())
  const [date, setDate] = useState(today)
  const [time, setTime] = useState('')
  const [guests, setGuests] = useState(2)
  const [form, setForm] = useState(() => ({ ...guestDetails(), occasion: '', notes: '', website: '' }))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const slots = useMemo(() => timeSlots(settings.weekly_hours, date, settings.timezone), [settings.weekly_hours, settings.timezone, date])
  useEffect(() => {
    if (time && !slots.includes(time)) setTime('')
  }, [slots, time])
  // If today has no more slots, start from tomorrow.
  useEffect(() => {
    if (settings.weekly_hours && date === today && slots.length === 0) setDate(addDays(today, 1))
  }, [settings.weekly_hours, slots.length, date, today])

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (!time) return setError('Please choose a time.')
    setBusy(true)
    try {
      const result = await rpc<{ tracking_token: string }>('request_table', {
        p: {
          client_request_id: requestId.current,
          date,
          time,
          guests,
          name: form.name,
          phone: form.phone,
          email: form.email,
          occasion: form.occasion,
          notes: form.notes,
          website: form.website,
        },
      })
      requestId.current = uuid()
      rememberReference('reservation', result.tracking_token)
      rememberGuest({ name: form.name, phone: form.phone, email: form.email })
      void queryClient.invalidateQueries({ queryKey: ['reservation'] })
      navigate(`/reservation/${result.tracking_token}`, { state: { justBooked: true } })
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }))

  return (
    <>
      <PageHeader eyebrow="Dine with us" title="Reserve a table" image="/images/hero-dining.webp">
        Choose a date and time and we will keep a table ready for you.
      </PageHeader>
      <div className="container-page grid items-start gap-8 py-10 lg:grid-cols-[1fr_22rem]">
        {!settings.table_reservations_enabled ? (
          <div className="card p-6">
            <p>Online reservations are paused at the moment. Please call or message us instead.</p>
            <Link to="/contact?category=restaurant" className="btn btn-primary mt-4">
              Contact us
            </Link>
          </div>
        ) : (
          <form onSubmit={submit} className="card relative space-y-6 p-5 sm:p-8">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Date">
                <input className="field" type="date" required min={today} max={addDays(today, 90)} value={date} onChange={(e) => setDate(e.target.value)} />
              </Field>
              <Field label="Guests">
                <select className="field" value={guests} onChange={(e) => setGuests(Number(e.target.value))}>
                  {Array.from({ length: 20 }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? 'guest' : 'guests'}
                    </option>
                  ))}
                  <option value={30}>21–30 guests</option>
                  <option value={50}>31–50 guests</option>
                </select>
              </Field>
            </div>
            <fieldset>
              <legend className="field-label">Time {date && <span className="font-normal text-ink-500">· {formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}</span>}</legend>
              {slots.length === 0 ? (
                <p className="rounded-xl bg-cream-200/60 px-4 py-3 text-sm">We are closed on this day. Please choose another date.</p>
              ) : (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-6">
                  {slots.map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      aria-pressed={time === slot}
                      onClick={() => setTime(slot)}
                      className={cx(
                        'min-h-10 cursor-pointer rounded-xl border text-sm font-semibold transition',
                        time === slot ? 'border-forest-800 bg-forest-800 text-cream-50' : 'border-cream-300 bg-white hover:border-forest-700',
                      )}
                    >
                      {formatTime(slot)}
                    </button>
                  ))}
                </div>
              )}
            </fieldset>
            <div className="relative grid gap-4 sm:grid-cols-2">
              <Field label="Name">
                <input className="field" required minLength={2} maxLength={80} autoComplete="name" value={form.name} onChange={set('name')} />
              </Field>
              <Field label="Mobile number">
                <input className="field" required type="tel" inputMode="tel" autoComplete="tel" maxLength={20} value={form.phone} onChange={set('phone')} />
              </Field>
              <Field label="Email (optional)">
                <input className="field" type="email" autoComplete="email" maxLength={160} value={form.email} onChange={set('email')} />
              </Field>
              <Field label="Occasion (optional)">
                <select className="field" value={form.occasion} onChange={set('occasion')}>
                  {OCCASIONS.map((o) => (
                    <option key={o} value={o}>
                      {o || 'No special occasion'}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Anything we should know? (optional)" className="sm:col-span-2">
                <textarea className="field" rows={2} maxLength={600} value={form.notes} onChange={set('notes')} placeholder="High chair, allergies, seating preference…" />
              </Field>
              <Honeypot value={form.website} onChange={(v) => setForm((f) => ({ ...f, website: v }))} />
            </div>
            <FormError message={error} />
            <button type="submit" className="btn btn-gold btn-lg w-full sm:w-auto" disabled={busy}>
              {busy ? <Spinner className="size-4" /> : <Armchair className="size-4" />} Request table
            </button>
          </form>
        )}
        <aside className="space-y-4">
          {settings.weekly_hours && (
            <div className="card p-5">
              <h2 className="text-2xl">Opening hours</h2>
              <dl className="mt-3 space-y-2 text-sm">
                {hoursSummary(settings.weekly_hours).map((h) => (
                  <div key={h.days} className="flex justify-between gap-3">
                    <dt className="text-ink-500">{h.days}</dt>
                    <dd className="text-right font-semibold text-forest-900">{h.text}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
          <div className="rounded-2xl bg-forest-900 p-5 text-cream-100">
            <PartyPopper className="size-6 text-gold-300" />
            <p className="mt-2 font-display text-2xl text-cream-50">Larger celebration?</p>
            <p className="mt-1 text-sm text-cream-200/80">For parties and events, send us an enquiry and we will plan it with you.</p>
            <Link to="/contact?category=event" className="btn btn-gold btn-sm mt-4">
              Event enquiry
            </Link>
          </div>
        </aside>
      </div>
    </>
  )
}
