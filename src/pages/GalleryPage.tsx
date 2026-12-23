import { ChevronLeft, ChevronRight, Images, X } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as m from 'motion/react-m'
import { useEffect, useRef, useState } from 'react'
import { PageHeader, SmartImage, usePageMeta } from '@/components/shared'
import { asset } from '@/lib/preview'
import { cx, EmptyState, ErrorState, PageLoader } from '@/components/ui'
import { useGallery } from '@/hooks/useSite'
import type { GalleryImage } from '@/lib/types'

const FILTERS = [
  ['all', 'All'],
  ['restaurant', 'Restaurant'],
  ['food', 'Food'],
  ['rooms', 'Rooms'],
  ['events', 'Events'],
  ['surroundings', 'Surroundings'],
] as const

function Lightbox({ images, index, onClose, onIndex }: { images: GalleryImage[]; index: number; onClose: () => void; onIndex: (i: number) => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') onIndex((index + 1) % images.length)
      if (e.key === 'ArrowLeft') onIndex((index - 1 + images.length) % images.length)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [index, images.length, onIndex])
  const image = images[index]
  return (
    <dialog
      ref={ref}
      onCancel={onClose}
      className="m-0 flex h-dvh max-h-dvh w-full max-w-full flex-col items-center justify-center bg-forest-950/95 p-4 text-cream-50 backdrop:bg-forest-950"
    >
      <button type="button" className="icon-btn absolute top-4 right-4 bg-cream-50/10 hover:bg-cream-50/20" onClick={onClose} aria-label="Close">
        <X />
      </button>
      <img src={asset(image.image_url)} alt={image.caption || 'Gallery photo'} className="max-h-[80dvh] max-w-full rounded-xl object-contain" />
      <p className="mt-3 text-sm">{image.caption}</p>
      {images.length > 1 && (
        <div className="mt-3 flex gap-3">
          <button type="button" className="icon-btn bg-cream-50/10 hover:bg-cream-50/20" onClick={() => onIndex((index - 1 + images.length) % images.length)} aria-label="Previous">
            <ChevronLeft />
          </button>
          <button type="button" className="icon-btn bg-cream-50/10 hover:bg-cream-50/20" onClick={() => onIndex((index + 1) % images.length)} aria-label="Next">
            <ChevronRight />
          </button>
        </div>
      )}
    </dialog>
  )
}

export default function GalleryPage() {
  usePageMeta('Gallery', 'Photos of our food, dining room, rooms and surroundings.')
  const { data, isLoading, error, refetch } = useGallery()
  const [filter, setFilter] = useState<string>('all')
  const [open, setOpen] = useState<number | null>(null)
  const images = (data ?? []).filter((i) => filter === 'all' || i.category === filter)
  const available = new Set((data ?? []).map((i) => i.category))

  return (
    <>
      <PageHeader eyebrow="Gallery" title="A look around" image="/images/terrace.webp">
        Our food, our rooms and the moments in between.
      </PageHeader>
      <div className="container-page py-10">
        <div className="scrollbar-none mb-8 flex gap-2 overflow-x-auto" role="group" aria-label="Filter photos">
          {FILTERS.filter(([key]) => key === 'all' || available.has(key)).map(([key, label]) => (
            <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)} className={cx('btn btn-sm shrink-0', filter === key ? 'btn-primary' : 'btn-outline')}>
              {label}
            </button>
          ))}
        </div>
        {error ? (
          <ErrorState error={error} retry={() => void refetch()} />
        ) : isLoading ? (
          <PageLoader />
        ) : images.length === 0 ? (
          <EmptyState icon={<Images className="size-8" />} title="Photos coming soon" />
        ) : (
          <m.ul className="columns-1 gap-4 sm:columns-2 lg:columns-3">
            <AnimatePresence>
              {images.map((img, i) => (
                <m.li key={img.id} initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className="mb-4 break-inside-avoid">
                  <button type="button" onClick={() => setOpen(i)} className="group relative block w-full cursor-zoom-in overflow-hidden rounded-2xl">
                    <SmartImage src={img.image_url} alt={img.caption || 'Gallery photo'} className="w-full transition duration-500 group-hover:scale-105" />
                    {img.caption && (
                      <span className="absolute inset-x-0 bottom-0 bg-linear-to-t from-forest-950/80 to-transparent px-4 pt-8 pb-3 text-left text-sm font-semibold text-cream-50">
                        {img.caption}
                      </span>
                    )}
                  </button>
                </m.li>
              ))}
            </AnimatePresence>
          </m.ul>
        )}
      </div>
      {open !== null && images[open] && <Lightbox images={images} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />}
    </>
  )
}
