import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BadgePercent, Pencil, Plus, Trash2 } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog, EmptyState, ErrorState, Field, FormError, Modal, PageLoader, Spinner, Switch } from '@/components/ui'
import { useSettings } from '@/hooks/useSite'
import { friendlyError, unwrap } from '@/lib/api'
import { formatDate, money, todayIn } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import type { CategoryRow, FoodItemRow, Offer, RoomRow } from '@/lib/types'
import { asset } from '@/lib/preview'
import { Chip, ImageInput, PageTitle } from '../components'
import { deleteRow, saveRow } from '../lib'

const SCOPES: { value: Offer['scope']; label: string; hint: string }[] = [
  { value: 'banner', label: 'Announcement only', hint: 'Shown on the home page. No price change.' },
  { value: 'menu', label: 'Whole food menu', hint: 'Discount applies to every dish.' },
  { value: 'category', label: 'One menu category', hint: 'Discount on dishes in a category.' },
  { value: 'item', label: 'One dish', hint: 'Discount on a single dish.' },
  { value: 'rooms', label: 'All rooms', hint: 'Discount on every room rate.' },
  { value: 'room', label: 'One room', hint: 'Discount on a single room type.' },
]

export default function Offers() {
  const queryClient = useQueryClient()
  const { settings } = useSettings()
  const today = todayIn(settings.timezone)
  const [editing, setEditing] = useState<Partial<Offer> | null>(null)
  const [removing, setRemoving] = useState<Offer | null>(null)
  const offers = useQuery({
    queryKey: ['admin', 'offers'],
    queryFn: () => unwrap<Offer[]>(supabase.from('offers').select('*').order('sort_order').order('created_at', { ascending: false })),
  })
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['admin'] })
    await queryClient.invalidateQueries({ queryKey: ['offers'] })
  }

  function state(o: Offer) {
    if (!o.is_active) return <Chip>Off</Chip>
    if (o.starts_on && o.starts_on > today) return <Chip tone="blue">Scheduled</Chip>
    if (o.ends_on && o.ends_on < today) return <Chip tone="red">Ended</Chip>
    return <Chip tone="green">Live</Chip>
  }

  return (
    <>
      <PageTitle title="Offers" subtitle="Discounts apply automatically to prices while the offer is live.">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setEditing({ title: '', description: '', badge: '', scope: 'banner', discount_type: 'percent', discount_value: 0, is_active: true, show_on_home: true, sort_order: 0 })}
        >
          <Plus className="size-4" /> New offer
        </button>
      </PageTitle>
      {offers.error ? (
        <ErrorState error={offers.error} retry={() => void offers.refetch()} />
      ) : !offers.data ? (
        <PageLoader />
      ) : offers.data.length === 0 ? (
        <EmptyState icon={<BadgePercent className="size-8" />} title="No offers yet" />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {offers.data.map((o) => (
            <li key={o.id} className="card flex gap-4 p-4">
              {o.image_url && <img src={asset(o.image_url)} alt="" className="size-20 shrink-0 rounded-xl object-cover" />}
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold text-forest-900">{o.title}</p>
                  {state(o)}
                </div>
                <p className="text-sm text-ink-500">
                  {SCOPES.find((s) => s.value === o.scope)?.label}
                  {o.scope !== 'banner' && o.discount_value > 0 && ` · ${o.discount_type === 'percent' ? `${Number(o.discount_value)}%` : money(o.discount_value, settings.currency_code)} off`}
                </p>
                <p className="text-xs text-ink-500">
                  {o.starts_on ? formatDate(o.starts_on) : 'Now'} → {o.ends_on ? formatDate(o.ends_on) : 'no end date'}
                  {o.show_on_home ? ' · on home page' : ''}
                </p>
                <div className="mt-2 flex gap-2">
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditing(o)}>
                    <Pencil className="size-4" /> Edit
                  </button>
                  <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => setRemoving(o)}>
                    <Trash2 className="size-4" /> Delete
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <OfferModal
          offer={editing}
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
        title="Delete offer?"
        message={removing?.title}
        confirmLabel="Delete"
        danger
        onConfirm={async () => {
          await deleteRow('offers', removing!.id)
          await refresh()
          toast.success('Offer deleted')
        }}
      />
    </>
  )
}

function OfferModal({ offer, onClose, onSaved }: { offer: Partial<Offer>; onClose: () => void; onSaved: () => Promise<void> }) {
  const [f, setF] = useState(offer)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const scope = f.scope ?? 'banner'
  const categories = useQuery({ queryKey: ['admin', 'food_categories'], queryFn: () => unwrap<CategoryRow[]>(supabase.from('food_categories').select('*').order('sort_order')) })
  const items = useQuery({ queryKey: ['admin', 'food_items'], queryFn: () => unwrap<FoodItemRow[]>(supabase.from('food_items').select('*').order('name')), enabled: scope === 'item' })
  const rooms = useQuery({ queryKey: ['admin', 'rooms'], queryFn: () => unwrap<RoomRow[]>(supabase.from('rooms').select('*').order('sort_order')), enabled: scope === 'room' })

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (scope === 'category' && !f.category_id) return setError('Choose a category.')
    if (scope === 'item' && !f.item_id) return setError('Choose a dish.')
    if (scope === 'room' && !f.room_id) return setError('Choose a room.')
    if (scope !== 'banner' && !(Number(f.discount_value) > 0)) return setError('Enter the discount.')
    if (f.discount_type === 'percent' && Number(f.discount_value) > 90) return setError('A percentage discount can be at most 90%.')
    if (f.starts_on && f.ends_on && f.ends_on < f.starts_on) return setError('The end date is before the start date.')
    setBusy(true)
    try {
      await saveRow(
        'offers',
        {
          title: f.title?.trim(),
          description: f.description?.trim() ?? '',
          image_url: f.image_url ?? null,
          badge: f.badge?.trim() ?? '',
          scope,
          discount_type: f.discount_type,
          discount_value: scope === 'banner' ? 0 : Number(f.discount_value),
          category_id: scope === 'category' ? f.category_id : null,
          item_id: scope === 'item' ? f.item_id : null,
          room_id: scope === 'room' ? f.room_id : null,
          starts_on: f.starts_on || null,
          ends_on: f.ends_on || null,
          is_active: f.is_active,
          show_on_home: f.show_on_home,
          sort_order: f.sort_order ?? 0,
        },
        offer.id,
      )
      toast.success('Offer saved')
      await onSaved()
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  const target = (key: 'category_id' | 'item_id' | 'room_id', label: string, options: { id: string; name: string }[] | undefined) => (
    <Field label={label} className="sm:col-span-2">
      <select className="field" value={f[key] ?? ''} onChange={(e) => setF((v) => ({ ...v, [key]: e.target.value }))}>
        <option value="">Choose…</option>
        {options?.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </Field>
  )

  return (
    <Modal
      open
      onClose={onClose}
      title={offer.id ? 'Edit offer' : 'New offer'}
      size="lg"
      footer={
        <button type="submit" form="offer-form" className="btn btn-primary" disabled={busy}>
          {busy && <Spinner className="size-4" />} Save offer
        </button>
      }
    >
      <form id="offer-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Title" className="sm:col-span-2">
          <input className="field" required maxLength={120} value={f.title ?? ''} onChange={(e) => setF((v) => ({ ...v, title: e.target.value }))} placeholder="Weekend family feast" />
        </Field>
        <Field label="Description" className="sm:col-span-2">
          <textarea className="field" rows={2} maxLength={400} value={f.description ?? ''} onChange={(e) => setF((v) => ({ ...v, description: e.target.value }))} />
        </Field>
        <Field label="Applies to" hint={SCOPES.find((s) => s.value === scope)?.hint}>
          <select className="field" value={scope} onChange={(e) => setF((v) => ({ ...v, scope: e.target.value as Offer['scope'] }))}>
            {SCOPES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Badge (optional)" hint="Short label such as “20% off”.">
          <input className="field" maxLength={24} value={f.badge ?? ''} onChange={(e) => setF((v) => ({ ...v, badge: e.target.value }))} />
        </Field>
        {scope === 'category' && target('category_id', 'Category', categories.data)}
        {scope === 'item' && target('item_id', 'Dish', items.data)}
        {scope === 'room' && target('room_id', 'Room', rooms.data)}
        {scope !== 'banner' && (
          <>
            <Field label="Discount type">
              <select className="field" value={f.discount_type} onChange={(e) => setF((v) => ({ ...v, discount_type: e.target.value as Offer['discount_type'] }))}>
                <option value="percent">Percentage</option>
                <option value="flat">Fixed amount</option>
              </select>
            </Field>
            <Field label={f.discount_type === 'percent' ? 'Percent off' : 'Amount off'}>
              <input className="field" type="number" min={0} step="0.01" value={f.discount_value ?? ''} onChange={(e) => setF((v) => ({ ...v, discount_value: Number(e.target.value) }))} />
            </Field>
          </>
        )}
        <Field label="Starts (optional)">
          <input className="field" type="date" value={f.starts_on ?? ''} onChange={(e) => setF((v) => ({ ...v, starts_on: e.target.value || null }))} />
        </Field>
        <Field label="Ends (optional)">
          <input className="field" type="date" value={f.ends_on ?? ''} onChange={(e) => setF((v) => ({ ...v, ends_on: e.target.value || null }))} />
        </Field>
        <div className="sm:col-span-2">
          <ImageInput label="Image (optional)" folder="offers" value={f.image_url ?? null} onChange={(url) => setF((v) => ({ ...v, image_url: url }))} />
        </div>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <Switch checked={f.is_active ?? true} label="Active" onChange={(v) => setF((x) => ({ ...x, is_active: v }))} /> Active
        </label>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <Switch checked={f.show_on_home ?? true} label="Show on home page" onChange={(v) => setF((x) => ({ ...x, show_on_home: v }))} /> Show on home page
        </label>
        <div className="sm:col-span-2">
          <FormError message={error} />
        </div>
      </form>
    </Modal>
  )
}
