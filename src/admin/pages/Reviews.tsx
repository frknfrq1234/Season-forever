import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, EyeOff, MessageSquareReply, Star, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog, cx, EmptyState, ErrorState, Modal, PageLoader, Stars } from '@/components/ui'
import { useSettings } from '@/hooks/useSite'
import { friendlyError, unwrap } from '@/lib/api'
import { formatDateTime, titleCase } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import type { ReviewRow } from '@/lib/types'
import { formatPhone } from '@/lib/links'
import { Chip, PageTitle, Tabs } from '../components'
import { deleteRow, saveRow } from '../lib'

type Tab = ReviewRow['status']

export default function Reviews() {
  const queryClient = useQueryClient()
  const { settings } = useSettings()
  const [tab, setTab] = useState<Tab>('pending')
  const [replying, setReplying] = useState<ReviewRow | null>(null)
  const [removing, setRemoving] = useState<ReviewRow | null>(null)
  const reviews = useQuery({
    queryKey: ['admin', 'reviews'],
    queryFn: () => unwrap<ReviewRow[]>(supabase.from('reviews').select('*').order('created_at', { ascending: false }).limit(500)),
  })
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['admin'] })
    await queryClient.invalidateQueries({ queryKey: ['reviews'] })
  }
  async function update(review: ReviewRow, values: Record<string, unknown>, message: string) {
    try {
      await saveRow('reviews', values, review.id)
      await refresh()
      toast.success(message)
    } catch (e) {
      toast.error(friendlyError(e))
    }
  }
  const list = (reviews.data ?? []).filter((r) => r.status === tab)

  return (
    <>
      <PageTitle title="Reviews" subtitle="Only approved reviews appear on the website." />
      <Tabs<Tab>
        tabs={[
          { id: 'pending', label: 'Waiting', count: reviews.data?.filter((r) => r.status === 'pending').length },
          { id: 'approved', label: 'Published' },
          { id: 'hidden', label: 'Hidden' },
        ]}
        value={tab}
        onChange={setTab}
      />
      {reviews.error ? (
        <ErrorState error={reviews.error} retry={() => void reviews.refetch()} />
      ) : !reviews.data ? (
        <PageLoader />
      ) : list.length === 0 ? (
        <EmptyState icon={<Star className="size-8" />} title="Nothing here" />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {list.map((r) => (
            <li key={r.id} className="card p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-forest-900">{r.customer_name}</p>
                <Stars value={r.rating} />
              </div>
              <p className="text-xs text-ink-500">
                {titleCase(r.visit_type)} · {formatDateTime(r.created_at, settings.timezone)}
                {r.phone ? ` · ${formatPhone(r.phone)}` : ''}
              </p>
              <p className="mt-2 text-sm whitespace-pre-line">{r.comment}</p>
              {r.reply && <p className="mt-2 rounded-xl bg-cream-200/60 p-2 text-sm">Your reply: {r.reply}</p>}
              {r.is_featured && (
                <div className="mt-2">
                  <Chip tone="amber">Featured on home page</Chip>
                </div>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                {r.status !== 'approved' && (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => void update(r, { status: 'approved' }, 'Published')}>
                    <Check className="size-4" /> Publish
                  </button>
                )}
                {r.status !== 'hidden' && (
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => void update(r, { status: 'hidden', is_featured: false }, 'Hidden')}>
                    <EyeOff className="size-4" /> Hide
                  </button>
                )}
                {r.status === 'approved' && (
                  <button type="button" className="btn btn-outline btn-sm" aria-pressed={r.is_featured} onClick={() => void update(r, { is_featured: !r.is_featured }, r.is_featured ? 'Unfeatured' : 'Featured')}>
                    <Star className={cx('size-4', r.is_featured && 'fill-gold-400 text-gold-500')} /> {r.is_featured ? 'Unfeature' : 'Feature'}
                  </button>
                )}
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setReplying(r)}>
                  <MessageSquareReply className="size-4" /> Reply
                </button>
                <button type="button" className="icon-btn ml-auto size-9 text-nonveg" onClick={() => setRemoving(r)} aria-label="Delete review">
                  <Trash2 className="size-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {replying && (
        <ReplyModal
          review={replying}
          onClose={() => setReplying(null)}
          onSave={async (reply) => {
            await update(replying, { reply, replied_at: reply ? new Date().toISOString() : null }, reply ? 'Reply saved' : 'Reply removed')
            setReplying(null)
          }}
        />
      )}
      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        title="Delete review?"
        message="Hiding keeps a record; deleting removes it for good."
        confirmLabel="Delete"
        danger
        onConfirm={async () => {
          await deleteRow('reviews', removing!.id)
          await refresh()
          toast.success('Review deleted')
        }}
      />
    </>
  )
}

function ReplyModal({ review, onClose, onSave }: { review: ReviewRow; onClose: () => void; onSave: (reply: string) => Promise<void> }) {
  const [reply, setReply] = useState(review.reply || `Thank you, ${review.customer_name}. `)
  return (
    <Modal
      open
      onClose={onClose}
      title="Public reply"
      footer={
        <>
          {review.reply && (
            <button type="button" className="btn btn-danger-outline mr-auto" onClick={() => void onSave('')}>
              Remove reply
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={() => void onSave(reply.trim())}>
            Save reply
          </button>
        </>
      }
    >
      <p className="mb-3 rounded-xl bg-cream-200/60 p-3 text-sm">“{review.comment}”</p>
      <textarea className="field" rows={4} maxLength={1000} value={reply} onChange={(e) => setReply(e.target.value)} aria-label="Reply" />
    </Modal>
  )
}
