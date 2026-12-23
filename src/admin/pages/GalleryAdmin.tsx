import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, Images, Trash2, Upload } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog, EmptyState, ErrorState, PageLoader, Spinner, Switch } from '@/components/ui'
import { friendlyError, unwrap } from '@/lib/api'
import { supabase } from '@/lib/supabase'
import type { GalleryImage } from '@/lib/types'
import { asset } from '@/lib/preview'
import { Chip, PageTitle } from '../components'
import { deleteRow, saveRow, uploadImage } from '../lib'

const CATEGORIES: GalleryImage['category'][] = ['restaurant', 'food', 'rooms', 'events', 'surroundings']

export default function GalleryAdmin() {
  const queryClient = useQueryClient()
  const [category, setCategory] = useState<GalleryImage['category']>('restaurant')
  const [progress, setProgress] = useState('')
  const [removing, setRemoving] = useState<GalleryImage | null>(null)
  const gallery = useQuery({
    queryKey: ['admin', 'gallery_images'],
    queryFn: () => unwrap<GalleryImage[]>(supabase.from('gallery_images').select('*').order('sort_order').order('created_at')),
  })
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['admin'] })
    await queryClient.invalidateQueries({ queryKey: ['gallery'] })
  }
  async function change(action: () => Promise<unknown>) {
    try {
      await action()
      await refresh()
    } catch (e) {
      toast.error(friendlyError(e))
    }
  }

  async function add(files: FileList | null) {
    if (!files?.length) return
    const list = Array.from(files)
    let order = Math.max(0, ...(gallery.data ?? []).map((i) => i.sort_order))
    try {
      for (const [index, file] of list.entries()) {
        setProgress(`Uploading ${index + 1} of ${list.length}…`)
        const url = await uploadImage(file, 'gallery')
        await saveRow('gallery_images', { image_url: url, category, sort_order: ++order })
      }
      toast.success('Photos added')
    } catch (e) {
      toast.error(friendlyError(e))
    } finally {
      setProgress('')
      await refresh()
    }
  }

  // Swap positions with the neighbour (renumbering keeps the order stable even with duplicates).
  async function move(index: number, delta: number) {
    const list = [...(gallery.data ?? [])]
    const [item] = list.splice(index, 1)
    list.splice(index + delta, 0, item)
    await change(async () => {
      for (const [i, image] of list.entries()) {
        if (image.sort_order !== i + 1) await saveRow('gallery_images', { sort_order: i + 1 }, image.id)
      }
    })
  }

  return (
    <>
      <PageTitle title="Gallery" subtitle="Photos shown on the website gallery.">
        <select className="field w-auto" value={category} onChange={(e) => setCategory(e.target.value as GalleryImage['category'])} aria-label="Category for new photos">
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c[0].toUpperCase() + c.slice(1)}
            </option>
          ))}
        </select>
        <label className="btn btn-primary cursor-pointer">
          {progress ? <Spinner className="size-4" /> : <Upload className="size-4" />}
          {progress || 'Upload photos'}
          <input
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            disabled={Boolean(progress)}
            onChange={(e) => {
              void add(e.target.files)
              e.target.value = ''
            }}
          />
        </label>
      </PageTitle>
      {gallery.error ? (
        <ErrorState error={gallery.error} retry={() => void gallery.refetch()} />
      ) : !gallery.data ? (
        <PageLoader />
      ) : gallery.data.length === 0 ? (
        <EmptyState icon={<Images className="size-8" />} title="No photos yet" />
      ) : (
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
          {gallery.data.map((image, i) => (
            <li key={image.id} className="card overflow-hidden">
              <img src={asset(image.image_url)} alt="" className={`aspect-4/3 w-full object-cover ${image.is_active ? '' : 'opacity-40'}`} loading="lazy" />
              <div className="space-y-2 p-2">
                <input
                  className="field py-1.5 text-sm"
                  defaultValue={image.caption}
                  placeholder="Caption"
                  aria-label="Caption"
                  maxLength={160}
                  onBlur={(e) => {
                    if (e.target.value !== image.caption) void change(() => saveRow('gallery_images', { caption: e.target.value.trim() }, image.id))
                  }}
                />
                <select
                  className="field py-1.5 text-sm"
                  value={image.category}
                  aria-label="Category"
                  onChange={(e) => void change(() => saveRow('gallery_images', { category: e.target.value }, image.id))}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c[0].toUpperCase() + c.slice(1)}
                    </option>
                  ))}
                </select>
                <div className="flex items-center justify-between">
                  <Switch checked={image.is_active} label="Visible" onChange={(v) => void change(() => saveRow('gallery_images', { is_active: v }, image.id))} />
                  {image.is_sample && <Chip>Sample</Chip>}
                  <span className="flex">
                    <button type="button" className="icon-btn size-8" disabled={i === 0} onClick={() => void move(i, -1)} aria-label="Move earlier">
                      <ArrowLeft className="size-4" />
                    </button>
                    <button type="button" className="icon-btn size-8" disabled={i === gallery.data.length - 1} onClick={() => void move(i, 1)} aria-label="Move later">
                      <ArrowRight className="size-4" />
                    </button>
                    <button type="button" className="icon-btn size-8 text-nonveg" onClick={() => setRemoving(image)} aria-label="Delete photo">
                      <Trash2 className="size-4" />
                    </button>
                  </span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        title="Delete photo?"
        message="It will be removed from the website gallery."
        confirmLabel="Delete"
        danger
        onConfirm={async () => {
          await deleteRow('gallery_images', removing!.id)
          await refresh()
          toast.success('Photo deleted')
        }}
      />
    </>
  )
}
