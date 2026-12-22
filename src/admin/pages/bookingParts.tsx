// Modals used on the room bookings screen: create (walk-in/phone), change dates or room, and block dates.
import { useQuery } from '@tanstack/react-query'
import { type FormEvent, useState } from 'react'
import { toast } from 'sonner'
import { Field, FormError, Modal, Spinner } from '@/components/ui'
import { useSettings } from '@/hooks/useSite'
import { friendlyError, rpc } from '@/lib/api'
import { addDays, money, plural, todayIn } from '@/lib/format'
import type { BookingRow, RoomRow, RoomSearchResult } from '@/lib/types'

function Availability({ roomId, checkIn, checkOut, adults, children }: { roomId: string; checkIn: string; checkOut: string; adults: number; children: number }) {
  const valid = Boolean(roomId && checkIn && checkOut && checkOut > checkIn)
  const { data } = useQuery({
    queryKey: ['room-search', checkIn, checkOut, adults, children],
    queryFn: () => rpc<RoomSearchResult[]>('search_rooms', { p_check_in: checkIn, p_check_out: checkOut, p_adults: adults, p_children: children }),
    enabled: valid,
    select: (rooms) => rooms.find((r) => r.id === roomId),
    retry: false,
  })
  if (!valid || !data) return null
  return (
    <p className={`rounded-xl px-3 py-2 text-sm font-semibold ${data.available_units > 0 ? 'bg-veg/10 text-veg' : 'bg-nonveg/8 text-nonveg'}`}>
      {data.available_units > 0 ? `${plural(data.available_units, 'room')} free` : 'No rooms free'} · website price {money(data.quote.total, data.quote.currency)} for{' '}
      {plural(data.quote.nights, 'night')}
    </p>
  )
}

function RoomSelect({ rooms, value, onChange }: { rooms: RoomRow[]; value: string; onChange: (id: string) => void }) {
  return (
    <select className="field" required value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="" disabled>
        Choose a room
      </option>
      {rooms.map((r) => (
        <option key={r.id} value={r.id}>
          {r.name} ({plural(r.units, 'unit')})
        </option>
      ))}
    </select>
  )
}

function useSubmit(action: () => Promise<unknown>, success: string, onDone: () => void) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await action()
      toast.success(success)
      onDone()
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, submit }
}

export function NewBookingModal({ rooms, onClose, onDone }: { rooms: RoomRow[]; onClose: () => void; onDone: () => void }) {
  const { settings } = useSettings()
  const today = todayIn(settings.timezone)
  const [f, setF] = useState({ room_id: rooms[0]?.id ?? '', check_in: today, check_out: addDays(today, 1), adults: 2, children: 0, name: '', phone: '', email: '', nightly_rate: '', special_requests: '' })
  const set = (key: keyof typeof f) => (e: { target: { value: string } }) => setF((v) => ({ ...v, [key]: e.target.value }))
  const { busy, error, submit } = useSubmit(() => rpc('create_booking_admin', { p: f }), 'Booking added and confirmed', onDone)

  return (
    <Modal
      open
      onClose={onClose}
      title="New booking"
      size="lg"
      footer={
        <button type="submit" form="new-booking" className="btn btn-primary" disabled={busy}>
          {busy && <Spinner className="size-4" />} Confirm booking
        </button>
      }
    >
      <form id="new-booking" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Room" className="sm:col-span-2">
          <RoomSelect rooms={rooms} value={f.room_id} onChange={(room_id) => setF((v) => ({ ...v, room_id }))} />
        </Field>
        <Field label="Check-in">
          <input className="field" type="date" required value={f.check_in} min={addDays(today, -1)} onChange={(e) => setF((v) => ({ ...v, check_in: e.target.value, check_out: v.check_out > e.target.value ? v.check_out : addDays(e.target.value, 1) }))} />
        </Field>
        <Field label="Check-out">
          <input className="field" type="date" required value={f.check_out} min={addDays(f.check_in, 1)} onChange={set('check_out')} />
        </Field>
        <Field label="Adults">
          <input className="field" type="number" min={1} max={20} required value={f.adults} onChange={(e) => setF((v) => ({ ...v, adults: Number(e.target.value) }))} />
        </Field>
        <Field label="Children">
          <input className="field" type="number" min={0} max={20} value={f.children} onChange={(e) => setF((v) => ({ ...v, children: Number(e.target.value) }))} />
        </Field>
        <div className="sm:col-span-2">
          <Availability roomId={f.room_id} checkIn={f.check_in} checkOut={f.check_out} adults={f.adults} children={f.children} />
        </div>
        <Field label="Guest name">
          <input className="field" required minLength={2} maxLength={80} value={f.name} onChange={set('name')} />
        </Field>
        <Field label="Mobile (optional)">
          <input className="field" type="tel" maxLength={20} value={f.phone} onChange={set('phone')} />
        </Field>
        <Field label="Email (optional)">
          <input className="field" type="email" maxLength={160} value={f.email} onChange={set('email')} />
        </Field>
        <Field label="Nightly rate (optional)" hint="Leave empty to use the room price and offers.">
          <input className="field" type="number" min={0} step="0.01" value={f.nightly_rate} onChange={set('nightly_rate')} />
        </Field>
        <Field label="Notes (optional)" className="sm:col-span-2">
          <textarea className="field" rows={2} maxLength={600} value={f.special_requests} onChange={set('special_requests')} />
        </Field>
        <div className="sm:col-span-2">
          <FormError message={error} />
        </div>
      </form>
    </Modal>
  )
}

export function ModifyBookingModal({ booking, rooms, onClose, onDone }: { booking: BookingRow; rooms: RoomRow[]; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({
    room_id: booking.room_id,
    check_in: booking.check_in,
    check_out: booking.check_out,
    adults: booking.adults,
    children: booking.children,
    rate: '',
    note: booking.status_note,
  })
  const isBlock = booking.source === 'block'
  const { busy, error, submit } = useSubmit(
    () =>
      rpc('modify_booking', {
        p_booking_id: booking.id,
        p_room_id: f.room_id,
        p_check_in: f.check_in,
        p_check_out: f.check_out,
        p_adults: f.adults,
        p_children: f.children,
        p_nightly_rate: f.rate === '' ? null : Number(f.rate),
        p_note: f.note,
      }),
    'Booking updated',
    onDone,
  )

  return (
    <Modal
      open
      onClose={onClose}
      title={`Change SF-R${booking.booking_no}`}
      footer={
        <button type="submit" form="modify-booking" className="btn btn-primary" disabled={busy}>
          {busy && <Spinner className="size-4" />} Save changes
        </button>
      }
    >
      <form id="modify-booking" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Room" className="sm:col-span-2">
          <RoomSelect rooms={rooms} value={f.room_id} onChange={(room_id) => setF((v) => ({ ...v, room_id }))} />
        </Field>
        <Field label="Check-in">
          <input className="field" type="date" required value={f.check_in} onChange={(e) => setF((v) => ({ ...v, check_in: e.target.value }))} />
        </Field>
        <Field label="Check-out">
          <input className="field" type="date" required min={addDays(f.check_in, 1)} value={f.check_out} onChange={(e) => setF((v) => ({ ...v, check_out: e.target.value }))} />
        </Field>
        {!isBlock && (
          <>
            <Field label="Adults">
              <input className="field" type="number" min={1} value={f.adults} onChange={(e) => setF((v) => ({ ...v, adults: Number(e.target.value) }))} />
            </Field>
            <Field label="Children">
              <input className="field" type="number" min={0} value={f.children} onChange={(e) => setF((v) => ({ ...v, children: Number(e.target.value) }))} />
            </Field>
            <Field label="New nightly rate (optional)" hint={`Current: ${money(booking.nightly_rate, booking.currency)}`} className="sm:col-span-2">
              <input className="field" type="number" min={0} step="0.01" value={f.rate} onChange={(e) => setF((v) => ({ ...v, rate: e.target.value }))} />
            </Field>
          </>
        )}
        <Field label="Note to guest (optional)" className="sm:col-span-2">
          <textarea className="field" rows={2} maxLength={300} value={f.note} onChange={(e) => setF((v) => ({ ...v, note: e.target.value }))} />
        </Field>
        <div className="sm:col-span-2">
          <FormError message={error} />
        </div>
      </form>
    </Modal>
  )
}

export function BlockDatesModal({ rooms, onClose, onDone }: { rooms: RoomRow[]; onClose: () => void; onDone: () => void }) {
  const { settings } = useSettings()
  const today = todayIn(settings.timezone)
  const [f, setF] = useState({ room_id: rooms[0]?.id ?? '', from: today, to: addDays(today, 1), units: 1, reason: '' })
  const room = rooms.find((r) => r.id === f.room_id)
  const { busy, error, submit } = useSubmit(
    () => rpc('block_room_dates', { p_room_id: f.room_id, p_from: f.from, p_to: f.to, p_units: f.units, p_reason: f.reason }),
    'Dates blocked',
    onDone,
  )
  return (
    <Modal
      open
      onClose={onClose}
      title="Block dates"
      footer={
        <button type="submit" form="block-dates" className="btn btn-primary" disabled={busy}>
          {busy && <Spinner className="size-4" />} Block
        </button>
      }
    >
      <form id="block-dates" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <p className="text-sm text-ink-500 sm:col-span-2">Take rooms off sale for maintenance, family use or bookings made elsewhere.</p>
        <Field label="Room" className="sm:col-span-2">
          <RoomSelect rooms={rooms} value={f.room_id} onChange={(room_id) => setF((v) => ({ ...v, room_id, units: 1 }))} />
        </Field>
        <Field label="From">
          <input className="field" type="date" required min={today} value={f.from} onChange={(e) => setF((v) => ({ ...v, from: e.target.value, to: v.to > e.target.value ? v.to : addDays(e.target.value, 1) }))} />
        </Field>
        <Field label="Until (check-out day)">
          <input className="field" type="date" required min={addDays(f.from, 1)} value={f.to} onChange={(e) => setF((v) => ({ ...v, to: e.target.value }))} />
        </Field>
        <Field label="Number of rooms">
          <input className="field" type="number" min={1} max={room?.units ?? 1} value={f.units} onChange={(e) => setF((v) => ({ ...v, units: Number(e.target.value) }))} />
        </Field>
        <Field label="Reason (optional)">
          <input className="field" maxLength={80} value={f.reason} onChange={(e) => setF((v) => ({ ...v, reason: e.target.value }))} placeholder="Maintenance" />
        </Field>
        <div className="sm:col-span-2">
          <FormError message={error} />
        </div>
      </form>
    </Modal>
  )
}
