import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Flame, Pencil, Plus, Star, Trash2, UtensilsCrossed } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { toast } from 'sonner'
import { VegMark } from '@/components/shared'
import { ConfirmDialog, cx, EmptyState, ErrorState, Field, FormError, Modal, PageLoader, Spinner, Switch } from '@/components/ui'
import { useSettings } from '@/hooks/useSite'
import { friendlyError, rpc, unwrap } from '@/lib/api'
import { money } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import type { CategoryRow, FoodItemRow } from '@/lib/types'
import { asset } from '@/lib/preview'
import { useRole } from '../auth'
import { Chip, ImageInput, PageTitle, SearchInput, Tabs } from '../components'
import { deleteRow, saveRow } from '../lib'

export default function MenuAdmin() {
  const { canManage } = useRole()
  const { settings } = useSettings()
  const queryClient = useQueryClient()
  const [category, setCategory] = useState('all')
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Partial<FoodItemRow> | null>(null)
  const [editingCategory, setEditingCategory] = useState<Partial<CategoryRow> | null>(null)
  const [removing, setRemoving] = useState<{ table: 'food_items' | 'food_categories'; id: string; name: string } | null>(null)

  const categories = useQuery({
    queryKey: ['admin', 'food_categories'],
    queryFn: () => unwrap<CategoryRow[]>(supabase.from('food_categories').select('*').order('sort_order').order('name')),
  })
  const items = useQuery({
    queryKey: ['admin', 'food_items'],
    queryFn: () => unwrap<FoodItemRow[]>(supabase.from('food_items').select('*').order('sort_order').order('name')),
  })

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['admin'] })
    await queryClient.invalidateQueries({ queryKey: ['menu'] })
  }
  async function change(action: () => Promise<unknown>) {
    try {
      await action()
      await refresh()
    } catch (e) {
      toast.error(friendlyError(e))
    }
  }

  if (categories.error || items.error) return <ErrorState error={categories.error ?? items.error} retry={() => void refresh()} />
  if (!categories.data || !items.data) return <PageLoader />

  const term = search.trim().toLowerCase()
  const names = new Map(categories.data.map((c) => [c.id, c.name]))
  const order = new Map(categories.data.map((c, i) => [c.id, i]))
  const list = items.data
    .filter((i) => (category === 'all' || i.category_id === category) && (!term || i.name.toLowerCase().includes(term)))
    .sort((a, b) => (order.get(a.category_id) ?? 0) - (order.get(b.category_id) ?? 0))
  const selected = categories.data.find((c) => c.id === category)
  const newItem = (): Partial<FoodItemRow> => ({
    category_id: selected?.id ?? categories.data[0]?.id,
    name: '',
    description: '',
    price: undefined,
    is_veg: true,
    is_available: true,
    is_featured: false,
    is_spicy: false,
    sort_order: (list.at(-1)?.sort_order ?? 0) + 1,
  })

  return (
    <>
      <PageTitle title="Menu" subtitle="Changes appear on the website within seconds.">
        <SearchInput value={search} onChange={setSearch} placeholder="Search dishes" />
        {canManage && (
          <>
            <button type="button" className="btn btn-outline" onClick={() => setEditingCategory({ name: '', description: '', is_active: true, sort_order: categories.data.length + 1 })}>
              <Plus className="size-4" /> Category
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setEditing(newItem())} disabled={!categories.data.length}>
              <Plus className="size-4" /> Dish
            </button>
          </>
        )}
      </PageTitle>

      <Tabs
        tabs={[{ id: 'all', label: 'All dishes' }, ...categories.data.map((c) => ({ id: c.id, label: c.is_active ? c.name : `${c.name} (hidden)` }))]}
        value={category}
        onChange={setCategory}
      />
      {selected && canManage && (
        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
          <span className="min-w-40 flex-1 text-ink-500">{selected.description || 'No description.'}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditingCategory(selected)}>
            <Pencil className="size-4" /> Edit category
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm text-nonveg"
            onClick={() =>
              items.data.some((i) => i.category_id === selected.id)
                ? toast.error('Move or delete the dishes in this category first.')
                : setRemoving({ table: 'food_categories', id: selected.id, name: selected.name })
            }
          >
            <Trash2 className="size-4" /> Delete category
          </button>
        </div>
      )}

      {list.length === 0 ? (
        <EmptyState icon={<UtensilsCrossed className="size-8" />} title={categories.data.length ? 'No dishes here yet' : 'Add a category to begin'} />
      ) : (
        <ul className="card divide-y divide-cream-300">
          {list.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-3 p-3 sm:flex-nowrap">
              {item.image_url ? (
                <img src={asset(item.image_url)} alt="" className="size-16 shrink-0 rounded-xl object-cover" loading="lazy" />
              ) : (
                <div className="flex size-16 shrink-0 items-center justify-center rounded-xl bg-cream-200 text-ink-400">
                  <UtensilsCrossed className="size-5" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 font-semibold text-forest-900">
                  <VegMark veg={item.is_veg} />
                  <span className="truncate">{item.name}</span>
                  {item.is_spicy && <Flame className="size-3.5 text-nonveg" aria-label="Spicy" />}
                </p>
                <p className="text-sm">
                  <strong>{money(item.price, settings.currency_code)}</strong>
                  {category === 'all' && <span className="text-ink-500"> · {names.get(item.category_id)}</span>}
                </p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {!item.is_available && <Chip>Hidden</Chip>}
                  {item.is_sold_out && <Chip tone="red">Sold out</Chip>}
                  {item.is_featured && <Chip tone="amber">Featured</Chip>}
                  {item.is_sample && <Chip>Sample</Chip>}
                </div>
              </div>
              <div className="flex w-full items-center justify-end gap-3 sm:w-auto">
                <label className="flex items-center gap-2 text-xs font-semibold">
                  Sold out
                  <Switch
                    checked={item.is_sold_out}
                    label={`${item.name} sold out`}
                    onChange={(v) => void change(() => rpc('set_item_sold_out', { p_item_id: item.id, p_sold_out: v }))}
                  />
                </label>
                {canManage && (
                  <>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-pressed={item.is_featured}
                      aria-label={item.is_featured ? `Unfeature ${item.name}` : `Feature ${item.name}`}
                      onClick={() => void change(() => saveRow('food_items', { is_featured: !item.is_featured }, item.id))}
                    >
                      <Star className={cx('size-5', item.is_featured ? 'fill-gold-400 text-gold-500' : 'text-ink-400')} />
                    </button>
                    <button type="button" className="icon-btn" onClick={() => setEditing(item)} aria-label={`Edit ${item.name}`}>
                      <Pencil className="size-4" />
                    </button>
                    <button type="button" className="icon-btn text-nonveg" onClick={() => setRemoving({ table: 'food_items', id: item.id, name: item.name })} aria-label={`Delete ${item.name}`}>
                      <Trash2 className="size-4" />
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <ItemModal
          item={editing}
          categories={categories.data}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null)
            await refresh()
          }}
        />
      )}
      {editingCategory && (
        <CategoryModal
          category={editingCategory}
          onClose={() => setEditingCategory(null)}
          onSaved={async (id) => {
            setEditingCategory(null)
            await refresh()
            setCategory(id)
          }}
        />
      )}
      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        title={`Delete ${removing?.name}?`}
        message={removing?.table === 'food_items' ? 'Past orders keep their record. To take it off the menu temporarily, mark it sold out instead.' : 'This category will be removed.'}
        confirmLabel="Delete"
        danger
        onConfirm={async () => {
          await deleteRow(removing!.table, removing!.id)
          if (removing!.table === 'food_categories') setCategory('all')
          await refresh()
          toast.success('Deleted')
        }}
      />
    </>
  )
}

function ItemModal({ item, categories, onClose, onSaved }: { item: Partial<FoodItemRow>; categories: CategoryRow[]; onClose: () => void; onSaved: () => Promise<void> }) {
  const [f, setF] = useState(item)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = <K extends keyof FoodItemRow>(key: K, value: FoodItemRow[K] | undefined) => setF((v) => ({ ...v, [key]: value }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (f.price === undefined || f.price < 0) return setError('Enter a price.')
    setBusy(true)
    try {
      const values = {
        category_id: f.category_id,
        name: f.name?.trim(),
        description: f.description?.trim() ?? '',
        price: f.price,
        image_url: f.image_url ?? null,
        is_veg: f.is_veg,
        is_available: f.is_available,
        is_spicy: f.is_spicy,
        is_featured: f.is_featured,
        sort_order: f.sort_order ?? 0,
      }
      await saveRow('food_items', values, item.id)
      toast.success(item.id ? 'Dish updated' : 'Dish added')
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
      title={item.id ? 'Edit dish' : 'New dish'}
      size="lg"
      footer={
        <button type="submit" form="dish-form" className="btn btn-primary" disabled={busy}>
          {busy && <Spinner className="size-4" />} Save dish
        </button>
      }
    >
      <form id="dish-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Name">
          <input className="field" required maxLength={120} value={f.name ?? ''} onChange={(e) => set('name', e.target.value)} />
        </Field>
        <Field label="Category">
          <select className="field" required value={f.category_id ?? ''} onChange={(e) => set('category_id', e.target.value)}>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Price">
          <input className="field" type="number" inputMode="decimal" min={0} step="0.01" required value={f.price ?? ''} onChange={(e) => set('price', e.target.value === '' ? undefined : Number(e.target.value))} />
        </Field>
        <Field label="Type">
          <select className="field" value={f.is_veg ? 'veg' : 'nonveg'} onChange={(e) => set('is_veg', e.target.value === 'veg')}>
            <option value="veg">Vegetarian</option>
            <option value="nonveg">Non-vegetarian</option>
          </select>
        </Field>
        <Field label="Description" className="sm:col-span-2">
          <textarea className="field" rows={3} maxLength={600} value={f.description ?? ''} onChange={(e) => set('description', e.target.value)} />
        </Field>
        <div className="sm:col-span-2">
          <ImageInput label="Photo" folder="menu" value={f.image_url ?? null} onChange={(url) => set('image_url', url)} />
        </div>
        <label className="flex items-center justify-between gap-3 rounded-xl border border-cream-300 bg-white px-3 py-2 text-sm font-semibold">
          Show on website
          <Switch checked={f.is_available ?? true} label="Show on website" onChange={(v) => set('is_available', v)} />
        </label>
        <label className="flex items-center justify-between gap-3 rounded-xl border border-cream-300 bg-white px-3 py-2 text-sm font-semibold">
          Featured on home page
          <Switch checked={f.is_featured ?? false} label="Featured" onChange={(v) => set('is_featured', v)} />
        </label>
        <label className="flex items-center justify-between gap-3 rounded-xl border border-cream-300 bg-white px-3 py-2 text-sm font-semibold">
          Spicy
          <Switch checked={f.is_spicy ?? false} label="Spicy" onChange={(v) => set('is_spicy', v)} />
        </label>
        <Field label="Position (lower shows first)">
          <input className="field" type="number" value={f.sort_order ?? 0} onChange={(e) => set('sort_order', Number(e.target.value))} />
        </Field>
        <div className="sm:col-span-2">
          <FormError message={error} />
        </div>
      </form>
    </Modal>
  )
}

function CategoryModal({ category, onClose, onSaved }: { category: Partial<CategoryRow>; onClose: () => void; onSaved: (id: string) => Promise<void> }) {
  const [f, setF] = useState(category)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const saved = await saveRow<CategoryRow>(
        'food_categories',
        { name: f.name?.trim(), description: f.description ?? '', image_url: f.image_url ?? null, is_active: f.is_active, sort_order: f.sort_order ?? 0 },
        category.id,
      )
      toast.success('Category saved')
      await onSaved(saved.id)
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
      title={category.id ? 'Edit category' : 'New category'}
      footer={
        <button type="submit" form="category-form" className="btn btn-primary" disabled={busy}>
          {busy && <Spinner className="size-4" />} Save category
        </button>
      }
    >
      <form id="category-form" onSubmit={submit} className="space-y-4">
        <Field label="Name">
          <input className="field" required maxLength={80} value={f.name ?? ''} onChange={(e) => setF((v) => ({ ...v, name: e.target.value }))} />
        </Field>
        <Field label="Description (optional)">
          <input className="field" maxLength={200} value={f.description ?? ''} onChange={(e) => setF((v) => ({ ...v, description: e.target.value }))} />
        </Field>
        <ImageInput label="Photo (optional)" folder="menu" value={f.image_url ?? null} onChange={(url) => setF((v) => ({ ...v, image_url: url }))} />
        <label className="flex items-center justify-between gap-3 text-sm font-semibold">
          Show on website
          <Switch checked={f.is_active ?? true} label="Show on website" onChange={(v) => setF((x) => ({ ...x, is_active: v }))} />
        </label>
        <Field label="Position (lower shows first)">
          <input className="field" type="number" value={f.sort_order ?? 0} onChange={(e) => setF((v) => ({ ...v, sort_order: Number(e.target.value) }))} />
        </Field>
        <FormError message={error} />
      </form>
    </Modal>
  )
}
