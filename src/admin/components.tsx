import { ImagePlus, Search, Trash2, Upload, ChevronLeft, ChevronRight } from 'lucide-react'
import { type ReactNode, useId, useState } from 'react'
import { toast } from 'sonner'
import { cx, Spinner } from '@/components/ui'
import { friendlyError } from '@/lib/api'
import { asset } from '@/lib/preview'
import { uploadImage } from './lib'

export function PageTitle({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-3xl sm:text-4xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ink-500">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  )
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (id: T) => void }) {
  return (
    <div className="scrollbar-none mb-5 flex gap-1.5 overflow-x-auto" role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={value === tab.id}
          onClick={() => onChange(tab.id)}
          className={cx(
            'flex min-h-10 shrink-0 cursor-pointer items-center gap-2 rounded-full px-4 text-sm font-semibold transition',
            value === tab.id ? 'bg-forest-800 text-cream-50' : 'bg-cream-50 text-forest-900 hover:bg-cream-200',
          )}
        >
          {tab.label}
          {tab.count !== undefined && tab.count > 0 && (
            <span className={cx('rounded-full px-1.5 text-xs', value === tab.id ? 'bg-gold-400 text-forest-950' : 'bg-cream-200')}>{tab.count}</span>
          )}
        </button>
      ))}
    </div>
  )
}

export function SearchInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="relative block w-full sm:w-72">
      <span className="sr-only">{placeholder}</span>
      <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-400" />
      <input type="search" className="field pl-10" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </label>
  )
}

const TONES = {
  amber: 'bg-gold-200 text-gold-700',
  blue: 'bg-sky-100 text-sky-800',
  violet: 'bg-violet-100 text-violet-800',
  green: 'bg-veg/10 text-veg',
  red: 'bg-nonveg/10 text-nonveg',
  grey: 'bg-cream-200 text-ink-500',
}
export type Tone = keyof typeof TONES

export function Chip({ tone = 'grey', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cx('chip', TONES[tone])}>{children}</span>
}

export function StatCard({ label, value, hint, icon, onClick, tone }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode; onClick?: () => void; tone?: 'alert' }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cx('card flex flex-col gap-1 p-4 text-left', onClick && 'cursor-pointer transition hover:shadow-lift', tone === 'alert' && 'border-gold-400 bg-gold-200/40')}
    >
      <span className="flex items-center justify-between gap-2 text-xs font-bold tracking-wide text-ink-500 uppercase">
        {label}
        {icon && <span className="text-gold-600">{icon}</span>}
      </span>
      <span className="font-display text-3xl font-semibold text-forest-900">{value}</span>
      {hint && <span className="text-xs text-ink-500">{hint}</span>}
    </Tag>
  )
}

function useUpload(folder: string) {
  const [busy, setBusy] = useState(false)
  async function upload(files: FileList | null): Promise<string[]> {
    if (!files?.length) return []
    setBusy(true)
    const urls: string[] = []
    try {
      for (const file of Array.from(files)) urls.push(await uploadImage(file, folder))
    } catch (error) {
      toast.error(friendlyError(error))
    } finally {
      setBusy(false)
    }
    return urls
  }
  return { busy, upload }
}

/** One photo: upload from the device, or paste an image address. */
export function ImageInput({ label, value, onChange, folder }: { label: string; value: string | null; onChange: (url: string | null) => void; folder: string }) {
  const { busy, upload } = useUpload(folder)
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <div className="flex flex-wrap items-start gap-3">
        {value ? (
          <img src={asset(value)} alt="" className="size-24 rounded-xl border border-cream-300 object-cover" />
        ) : (
          <div className="flex size-24 items-center justify-center rounded-xl border border-dashed border-cream-300 text-ink-400">
            <ImagePlus className="size-6" />
          </div>
        )}
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap gap-2">
            <label className="btn btn-outline btn-sm cursor-pointer">
              {busy ? <Spinner className="size-4" /> : <Upload className="size-4" />}
              {value ? 'Replace photo' : 'Upload photo'}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                disabled={busy}
                onChange={async (e) => {
                  const [url] = await upload(e.target.files)
                  if (url) onChange(url)
                  e.target.value = ''
                }}
              />
            </label>
            {value && (
              <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => onChange(null)}>
                <Trash2 className="size-4" /> Remove
              </button>
            )}
          </div>
          <input id={id} className="field text-sm" value={value ?? ''} onChange={(e) => onChange(e.target.value.trim() || null)} placeholder="or paste an image address" />
        </div>
      </div>
    </div>
  )
}

/** Several photos with ordering; the first one is the cover. */
export function ImagesInput({ label, value, onChange, folder }: { label: string; value: string[]; onChange: (urls: string[]) => void; folder: string }) {
  const { busy, upload } = useUpload(folder)
  const move = (from: number, to: number) => {
    const next = [...value]
    const [item] = next.splice(from, 1)
    next.splice(to, 0, item)
    onChange(next)
  }
  return (
    <div>
      <p className="field-label">{label}</p>
      <div className="flex flex-wrap gap-3">
        {value.map((url, i) => (
          <div key={`${url}-${i}`} className="relative w-28">
            <img src={asset(url)} alt="" className="size-28 rounded-xl border border-cream-300 object-cover" />
            {i === 0 && <span className="chip absolute top-1 left-1 bg-forest-900 text-cream-50">Cover</span>}
            <div className="mt-1 flex justify-between">
              <button type="button" className="icon-btn size-8" disabled={i === 0} onClick={() => move(i, i - 1)} aria-label="Move earlier">
                <ChevronLeft className="size-4" />
              </button>
              <button type="button" className="icon-btn size-8 text-nonveg" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label="Remove photo">
                <Trash2 className="size-4" />
              </button>
              <button type="button" className="icon-btn size-8" disabled={i === value.length - 1} onClick={() => move(i, i + 1)} aria-label="Move later">
                <ChevronRight className="size-4" />
              </button>
            </div>
          </div>
        ))}
        <label className="flex size-28 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-forest-800/30 text-xs font-semibold text-forest-900 hover:bg-cream-200/60">
          {busy ? <Spinner /> : <ImagePlus className="size-5" />}
          Add photos
          <input
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            disabled={busy}
            onChange={async (e) => {
              const urls = await upload(e.target.files)
              if (urls.length) onChange([...value, ...urls])
              e.target.value = ''
            }}
          />
        </label>
      </div>
    </div>
  )
}
