import { LoaderCircle, Minus, Plus, Star, TriangleAlert, X } from 'lucide-react'
import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { friendlyError } from '@/lib/api'

export function cx(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(' ')
}

export function Spinner({ className = 'size-5' }: { className?: string }) {
  return <LoaderCircle className={cx('animate-spin', className)} aria-hidden />
}

export function PageLoader({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 text-ink-500" role="status">
      <Spinner className="size-7 text-gold-600" />
      <span className="text-sm">{label}</span>
    </div>
  )
}

export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <div className="mx-auto my-10 flex max-w-md flex-col items-center gap-3 rounded-2xl border border-nonveg/20 bg-nonveg/5 p-6 text-center">
      <TriangleAlert className="size-6 text-nonveg" aria-hidden />
      <p className="text-sm">{friendlyError(error)}</p>
      {retry && (
        <button type="button" className="btn btn-outline btn-sm" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  )
}

export function EmptyState({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-cream-300 bg-cream-50/60 px-6 py-12 text-center">
      {icon && <div className="text-gold-600">{icon}</div>}
      <p className="font-display text-2xl text-forest-900">{title}</p>
      {children && <div className="max-w-md text-sm text-ink-500">{children}</div>}
    </div>
  )
}

/** Accessible dialog built on the native <dialog> element (focus trapping and Esc come for free). */
export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  size = 'md',
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  children: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg' | 'xl'
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])
  const widths = { sm: 'sm:max-w-sm', md: 'sm:max-w-lg', lg: 'sm:max-w-3xl', xl: 'sm:max-w-5xl' }
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => e.target === ref.current && onClose()}
      className={cx(
        'm-0 mx-auto mt-auto max-h-[92dvh] w-full max-w-full overflow-hidden rounded-t-3xl bg-cream-50 p-0 text-ink-700 shadow-lift backdrop:bg-forest-950/60 sm:my-auto sm:w-[calc(100%-2rem)] sm:rounded-3xl',
        widths[size],
      )}
    >
      {open && (
        <div className="flex max-h-[92dvh] flex-col">
          <header className="flex items-center justify-between gap-3 border-b border-cream-300 px-5 py-4">
            <h2 id={titleId} className="text-2xl">
              {title}
            </h2>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <X className="size-5" />
            </button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5">{children}</div>
          {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-cream-300 bg-cream-100/60 px-5 py-4 pb-safe">{footer}</footer>}
        </div>
      )}
    </dialog>
  )
}

/** Side panel, also a native dialog. */
export function Drawer({
  open,
  onClose,
  title,
  children,
  footer,
  side = 'right',
  dark = false,
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  children: ReactNode
  footer?: ReactNode
  side?: 'left' | 'right'
  dark?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => e.target === ref.current && onClose()}
      className={cx(
        'm-0 h-dvh max-h-dvh w-[min(100%,26rem)] max-w-full p-0 shadow-lift backdrop:bg-forest-950/60',
        side === 'right' ? 'ml-auto' : 'mr-auto',
        dark ? 'bg-forest-900 text-cream-100' : 'bg-cream-50 text-ink-700',
      )}
    >
      {open && (
        <div className={cx('flex h-full flex-col', side === 'right' ? 'animate-[slide-in-right_.25s_ease-out]' : 'animate-[slide-in-left_.25s_ease-out]')}>
          <header className={cx('flex items-center justify-between gap-3 border-b px-5 py-4', dark ? 'border-cream-50/10' : 'border-cream-300')}>
            <h2 id={titleId} className={cx('text-2xl', dark && 'text-cream-50')}>
              {title}
            </h2>
            <button type="button" className={cx('icon-btn', dark && 'hover:bg-cream-50/10')} onClick={onClose} aria-label="Close">
              <X className="size-5" />
            </button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
          {footer && <footer className={cx('border-t px-5 py-4 pb-safe', dark ? 'border-cream-50/10' : 'border-cream-300')}>{footer}</footer>}
        </div>
      )}
    </dialog>
  )
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  danger = false,
  withNote,
  noteLabel = 'Note (optional)',
  onConfirm,
  onClose,
}: {
  open: boolean
  title: string
  message: ReactNode
  confirmLabel?: string
  danger?: boolean
  withNote?: boolean
  noteLabel?: string
  onConfirm: (note: string) => Promise<unknown> | void
  onClose: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    if (open) {
      setNote('')
      setError('')
    }
  }, [open])
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose}>
            Go back
          </button>
          <button
            type="button"
            className={cx('btn', danger ? 'btn-danger' : 'btn-primary')}
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              setError('')
              try {
                await onConfirm(note.trim())
                onClose()
              } catch (e) {
                setError(friendlyError(e))
              } finally {
                setBusy(false)
              }
            }}
          >
            {busy && <Spinner className="size-4" />}
            {confirmLabel}
          </button>
        </>
      }
    >
      <div className="text-sm leading-relaxed">{message}</div>
      <FormError message={error} />
      {withNote && (
        <label className="mt-4 block">
          <span className="field-label">{noteLabel}</span>
          <textarea className="field" rows={3} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
        </label>
      )}
    </Modal>
  )
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'bg-forest-600' : 'bg-cream-300',
      )}
    >
      <span className={cx('inline-block size-5 rounded-full bg-white shadow transition', checked ? 'translate-x-5.5' : 'translate-x-0.5')} />
    </button>
  )
}

export function Stars({ value, size = 'size-4' }: { value: number; size?: string }) {
  return (
    <span className="inline-flex gap-0.5" role="img" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={cx(size, n <= Math.round(value) ? 'fill-gold-400 text-gold-500' : 'text-cream-300')} aria-hidden />
      ))}
    </span>
  )
}

export function StarInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex gap-1" role="radiogroup" aria-label="Your rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} star${n > 1 ? 's' : ''}`}
          className="icon-btn"
          onClick={() => onChange(n)}
        >
          <Star className={cx('size-7 transition', n <= value ? 'fill-gold-400 text-gold-500' : 'text-ink-400')} aria-hidden />
        </button>
      ))}
    </div>
  )
}

export function QuantityStepper({
  value,
  onChange,
  label,
  min = 0,
  max = 50,
  small = false,
}: {
  value: number
  onChange: (v: number) => void
  label: string
  min?: number
  max?: number
  small?: boolean
}) {
  const btn = cx('inline-flex cursor-pointer items-center justify-center rounded-full hover:bg-forest-800/10 disabled:opacity-40', small ? 'size-8' : 'size-10')
  return (
    <div className="inline-flex items-center rounded-full border border-forest-800/20 bg-white">
      <button type="button" className={btn} onClick={() => onChange(value - 1)} disabled={value <= min} aria-label={`Fewer ${label}`}>
        <Minus className="size-4" />
      </button>
      <span className="min-w-7 text-center text-sm font-bold text-forest-900" aria-live="polite">
        {value}
      </span>
      <button type="button" className={btn} onClick={() => onChange(value + 1)} disabled={value >= max} aria-label={`More ${label}`}>
        <Plus className="size-4" />
      </button>
    </div>
  )
}

export function Field({ label, hint, children, className }: { label: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cx('block', className)}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint block">{hint}</span>}
    </label>
  )
}

/** Hidden field that only bots fill in; the server rejects submissions where it is set. */
export function Honeypot({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
      <label>
        Website
        <input tabIndex={-1} autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} name="website" />
      </label>
    </div>
  )
}

export function FormError({ message }: { message?: string | null }) {
  if (!message) return null
  return (
    <p role="alert" className="mt-3 flex items-start gap-2 rounded-xl border border-nonveg/25 bg-nonveg/8 px-3 py-2 text-sm text-nonveg">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{message}</span>
    </p>
  )
}
