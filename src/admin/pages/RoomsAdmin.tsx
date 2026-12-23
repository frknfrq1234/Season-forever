import { useQuery, useQueryClient } from '@tanstack/react-query'
import { DoorOpen, ExternalLink, Pencil, Plus, Trash2 } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog, EmptyState, ErrorState, Field, FormError, Modal, PageLoader, Spinner, Switch } from '@/components/ui'
import { useSettings } from '@/hooks/useSite'
import { friendlyError, unwrap } from '@/lib/api'
import { money, plural } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import type { RoomRow } from '@/lib/types'
import { asset, sitePath } from '@/lib/preview'
import { Chip, ImagesInput, PageTitle } from '../components'
import { deleteRow, saveRow } from '../lib'

const FACILITY_IDEAS = ['Air conditioning', 'Heating', 'Free Wi-Fi', 'Hot water', 'Television', 'Room service', 'Balcony', 'Mountain view', 'Parking', 'Toiletries', 'Kettle', 'Wardrobe']

export default function RoomsAdmin() {
  const queryClient = useQueryClient()
  const { settings } = useSettings()
  const [editing, setEditing] = useState<Partial<RoomRow> | null>(null)
  const [removing, setRemoving] = useState<RoomRow | null>(null)
  const rooms = useQuery({
    queryKey: ['admin', 'rooms'],
    queryFn: () => unwrap<RoomRow[]>(supabase.from('rooms').select('*').order('sort_order').order('name')),
  })
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['admin'] })
    await queryClient.invalidateQueries({ queryKey: ['rooms'] })
  }
  async function toggle(room: RoomRow, values: Partial<RoomRow>) {
    try {
      await saveRow('rooms', values, room.id)
      await refresh()
    } catch (e) {
      toast.error(friendlyError(e))
    }
  }

  return (
    <>
      <PageTitle title="Rooms" subtitle="Room types, prices, photos and facilities.">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() =>
            setEditing({ name: '', summary: '', description: '', price_per_night: undefined, max_adults: 2, max_children: 1, max_guests: 3, units: 1, bed_type: 'Double bed', facilities: [], images: [], is_available: true, is_active: true, sort_order: (rooms.data?.length ?? 0) + 1 })
          }
        >
          <Plus className="size-4" /> Add room
        </button>
      </PageTitle>
      {rooms.error ? (
        <ErrorState error={rooms.error} retry={() => void rooms.refetch()} />
      ) : !rooms.data ? (
        <PageLoader />
      ) : rooms.data.length === 0 ? (
        <EmptyState icon={<DoorOpen className="size-8" />} title="No rooms yet" />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {rooms.data.map((room) => (
            <li key={room.id} className="card overflow-hidden">
              {room.images[0] && <img src={asset(room.images[0])} alt="" className="h-40 w-full object-cover" loading="lazy" />}
              <div className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-2xl">{room.name}</h2>
                  <span className="flex gap-1">
                    {!room.is_active && <Chip>Hidden</Chip>}
                    {room.is_sample && <Chip>Sample</Chip>}
                  </span>
                </div>
                <p className="text-sm">
                  <strong>{money(room.price_per_night, settings.currency_code)}</strong> / night · {plural(room.units, 'room')} of this type · up to {room.max_guests} guests
                </p>
                <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
                  <label className="flex items-center gap-2 text-xs font-semibold">
                    <Switch checked={room.is_available} label={`${room.name} bookable`} onChange={(v) => void toggle(room, { is_available: v })} /> Open for booking
                  </label>
                  <label className="flex items-center gap-2 text-xs font-semibold">
                    <Switch checked={room.is_active} label={`${room.name} visible`} onChange={(v) => void toggle(room, { is_active: v })} /> Visible on website
                  </label>
                </div>
                <div className="mt-4 flex justify-end gap-2">
                  {room.is_active && (
                    <a href={sitePath(`/rooms/${room.slug}`)} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">
                      <ExternalLink className="size-4" /> View
                    </a>
                  )}
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditing(room)}>
                    <Pencil className="size-4" /> Edit
                  </button>
                  <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => setRemoving(room)}>
                    <Trash2 className="size-4" /> Delete
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <RoomModal
          room={editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null)
            await refresh()
          }}
        />
      )}
      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        title={`Delete ${removing?.name}?`}
        message="Rooms that have ever been booked cannot be deleted — hide them instead."
        confirmLabel="Delete"
        danger
        onConfirm={async () => {
          await deleteRow('rooms', removing!.id)
          await refresh()
          toast.success('Room deleted')
        }}
      />
    </>
  )
}

function RoomModal({ room, onClose, onSaved }: { room: Partial<RoomRow>; onClose: () => void; onSaved: () => Promise<void> }) {
  const [f, setF] = useState(room)
  const [facilities, setFacilities] = useState((room.facilities ?? []).join('\n'))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const num = (key: keyof RoomRow) => (e: { target: { value: string } }) => setF((v) => ({ ...v, [key]: e.target.value === '' ? undefined : Number(e.target.value) }))
  const text = (key: keyof RoomRow) => (e: { target: { value: string } }) => setF((v) => ({ ...v, [key]: e.target.value }))
  const list = facilities.split('\n').map((s) => s.trim()).filter(Boolean)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await saveRow(
        'rooms',
        {
          name: f.name?.trim(),
          summary: f.summary?.trim() ?? '',
          description: f.description?.trim() ?? '',
          price_per_night: f.price_per_night,
          max_adults: f.max_adults,
          max_children: f.max_children,
          max_guests: f.max_guests,
          units: f.units,
          bed_type: f.bed_type?.trim() ?? '',
          size_sqm: f.size_sqm || null,
          facilities: list,
          images: f.images ?? [],
          is_available: f.is_available,
          is_active: f.is_active,
          sort_order: f.sort_order ?? 0,
        },
        room.id,
      )
      toast.success(room.id ? 'Room updated' : 'Room added')
      await onSaved()
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={room.id ? 'Edit room' : 'New room'}
      size="lg"
      footer={
        <button type="submit" form="room-form" className="btn btn-primary" disabled={busy}>
          {busy && <Spinner className="size-4" />} Save room
        </button>
      }
    >
      <form id="room-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-3">
        <Field label="Room name" className="sm:col-span-2">
          <input className="field" required maxLength={120} value={f.name ?? ''} onChange={text('name')} placeholder="Deluxe Valley Room" />
        </Field>
        <Field label="Price per night">
          <input className="field" type="number" min={0} step="0.01" required value={f.price_per_night ?? ''} onChange={num('price_per_night')} />
        </Field>
        <Field label="Short summary" className="sm:col-span-3">
          <input className="field" maxLength={200} value={f.summary ?? ''} onChange={text('summary')} />
        </Field>
        <Field label="Description" className="sm:col-span-3">
          <textarea className="field" rows={3} maxLength={2000} value={f.description ?? ''} onChange={text('description')} />
        </Field>
        <Field label="Max adults">
          <input className="field" type="number" min={1} max={20} required value={f.max_adults ?? ''} onChange={num('max_adults')} />
        </Field>
        <Field label="Max children">
          <input className="field" type="number" min={0} max={20} required value={f.max_children ?? ''} onChange={num('max_children')} />
        </Field>
        <Field label="Max guests in total">
          <input className="field" type="number" min={1} max={40} required value={f.max_guests ?? ''} onChange={num('max_guests')} />
        </Field>
        <Field label="How many such rooms?" hint="Availability is counted per room.">
          <input className="field" type="number" min={1} max={100} required value={f.units ?? ''} onChange={num('units')} />
        </Field>
        <Field label="Bed type">
          <input className="field" maxLength={60} value={f.bed_type ?? ''} onChange={text('bed_type')} />
        </Field>
        <Field label="Size (m², optional)">
          <input className="field" type="number" min={1} value={f.size_sqm ?? ''} onChange={num('size_sqm')} />
        </Field>
        <div className="sm:col-span-3">
          <ImagesInput label="Photos (first is the cover)" folder="rooms" value={f.images ?? []} onChange={(images) => setF((v) => ({ ...v, images }))} />
        </div>
        <Field label="Facilities (one per line)" className="sm:col-span-3">
          <textarea className="field" rows={4} value={facilities} onChange={(e) => setFacilities(e.target.value)} />
        </Field>
        <div className="flex flex-wrap gap-1.5 sm:col-span-3">
          {FACILITY_IDEAS.filter((i) => !list.includes(i)).map((idea) => (
            <button key={idea} type="button" className="chip cursor-pointer border border-cream-300 bg-white hover:border-forest-700" onClick={() => setFacilities([...list, idea].join('\n'))}>
              + {idea}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <Switch checked={f.is_available ?? true} label="Open for booking" onChange={(v) => setF((x) => ({ ...x, is_available: v }))} /> Open for booking
        </label>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <Switch checked={f.is_active ?? true} label="Visible" onChange={(v) => setF((x) => ({ ...x, is_active: v }))} /> Visible on website
        </label>
        <Field label="Position">
          <input className="field" type="number" value={f.sort_order ?? 0} onChange={num('sort_order')} />
        </Field>
        <div className="sm:col-span-3">
          <FormError message={error} />
        </div>
      </form>
    </Modal>
  )
}
