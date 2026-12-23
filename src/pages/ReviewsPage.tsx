import { CircleCheck, MessageSquareHeart } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { PageHeader, usePageMeta } from '@/components/shared'
import { EmptyState, ErrorState, Field, FormError, Honeypot, PageLoader, Spinner, StarInput, Stars } from '@/components/ui'
import { useReviews } from '@/hooks/useSite'
import { friendlyError, rpc } from '@/lib/api'
import { formatDate, titleCase } from '@/lib/format'
import { guestDetails } from '@/lib/store'
import { isPreview } from '@/lib/preview'

export default function ReviewsPage() {
  usePageMeta('Guest reviews', isPreview ? 'Read what guests say.' : 'Read what guests say and share your own experience.')
  const { data, isLoading, error: loadError, refetch } = useReviews(60)
  const [form, setForm] = useState(() => ({ name: guestDetails().name, phone: '', rating: 0, visit_type: 'dining', comment: '', website: '' }))
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (!form.rating) return setError('Please choose a star rating.')
    setBusy(true)
    try {
      await rpc('submit_review', { p: form })
      setDone(true)
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader eyebrow="Reviews" title="Guest experiences">
        {data && data.count > 0 && (
          <p className="flex items-center gap-3 text-base">
            <Stars value={data.average} size="size-5" /> {data.average} average from {data.count} review{data.count > 1 ? 's' : ''}
          </p>
        )}
      </PageHeader>
      <div className={`container-page grid items-start gap-8 py-10 ${isPreview ? '' : 'lg:grid-cols-[1fr_24rem]'}`}>
        <section>
          {loadError ? (
            <ErrorState error={loadError} retry={() => void refetch()} />
          ) : isLoading ? (
            <PageLoader />
          ) : !data?.reviews.length ? (
            <EmptyState icon={<MessageSquareHeart className="size-8" />} title="No reviews yet">
              {isPreview ? 'Reviews from guests appear here.' : 'Be the first to share your experience.'}
            </EmptyState>
          ) : (
            <ul className="space-y-4">
              {data.reviews.map((r) => (
                <li key={r.id} className="card p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-forest-900">{r.customer_name}</p>
                    <Stars value={r.rating} />
                  </div>
                  <p className="mt-1 text-xs text-ink-500">
                    {titleCase(r.visit_type)} · {formatDate(r.created_at, { month: 'long', year: 'numeric' })}
                  </p>
                  <p className="mt-3 leading-relaxed">{r.comment}</p>
                  {r.reply && (
                    <div className="mt-3 rounded-xl bg-cream-200/60 p-3 text-sm">
                      <p className="font-semibold text-forest-900">Reply from us</p>
                      <p className="mt-1">{r.reply}</p>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
        {!isPreview && (
          <aside className="card p-5 sm:p-6">
            {done ? (
              <div className="py-6 text-center">
                <CircleCheck className="mx-auto size-10 text-veg" />
                <h2 className="mt-3 text-2xl">Thank you!</h2>
                <p className="mt-2 text-sm text-ink-500">Your review will appear once our team has checked it.</p>
              </div>
            ) : (
              <form onSubmit={submit} className="relative space-y-4">
                <h2 className="text-2xl">Write a review</h2>
                <StarInput value={form.rating} onChange={(rating) => setForm((f) => ({ ...f, rating }))} />
                <Field label="Your name">
                  <input className="field" required minLength={2} maxLength={80} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
                </Field>
                <Field label="Mobile (optional, never shown)">
                  <input className="field" type="tel" maxLength={20} value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
                </Field>
                <Field label="Your visit">
                  <select className="field" value={form.visit_type} onChange={(e) => setForm((f) => ({ ...f, visit_type: e.target.value }))}>
                    <option value="dining">Dined in</option>
                    <option value="takeaway">Takeaway</option>
                    <option value="delivery">Delivery</option>
                    <option value="stay">Stayed</option>
                    <option value="event">Event</option>
                  </select>
                </Field>
                <Field label="Your review">
                  <textarea className="field" required minLength={10} maxLength={2000} rows={4} value={form.comment} onChange={(e) => setForm((f) => ({ ...f, comment: e.target.value }))} />
                </Field>
                <Honeypot value={form.website} onChange={(v) => setForm((f) => ({ ...f, website: v }))} />
                <FormError message={error} />
                <button type="submit" className="btn btn-gold w-full" disabled={busy}>
                  {busy && <Spinner className="size-4" />} Submit review
                </button>
              </form>
            )}
          </aside>
        )}
      </div>
    </>
  )
}
