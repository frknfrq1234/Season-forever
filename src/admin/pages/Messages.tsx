import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Archive, ArchiveRestore, Mail, MessageSquare, Phone, StickyNote, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { WhatsAppIcon } from '@/components/shared/icons'
import { ConfirmDialog, cx, EmptyState, ErrorState, Modal, PageLoader } from '@/components/ui'
import { useSettings } from '@/hooks/useSite'
import { friendlyError, unwrap } from '@/lib/api'
import { formatDateTime, timeAgo } from '@/lib/format'
import { CATEGORY_LABELS } from '@/lib/labels'
import { formatPhone, telLink, whatsappLink } from '@/lib/links'
import { supabase } from '@/lib/supabase'
import type { MessageReply, MessageRow } from '@/lib/types'
import { useAuth, useRole } from '../auth'
import { Chip, PageTitle, SearchInput, Tabs } from '../components'
import { deleteRow, saveRow } from '../lib'

type Tab = 'inbox' | 'unread' | 'archived'

export default function Messages() {
  const queryClient = useQueryClient()
  const { canManage } = useRole()
  const [tab, setTab] = useState<Tab>('inbox')
  const [search, setSearch] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [remove, setRemove] = useState<MessageRow | null>(null)

  const messages = useQuery({
    queryKey: ['admin', 'messages', tab === 'archived'],
    queryFn: () =>
      unwrap<MessageRow[]>(supabase.from('messages').select('*').eq('is_archived', tab === 'archived').order('created_at', { ascending: false }).limit(300)),
    refetchInterval: 30_000,
  })
  const term = search.trim().toLowerCase()
  const list = (messages.data ?? []).filter(
    (m) => (tab !== 'unread' || !m.is_read) && (!term || `${m.name} ${m.phone} ${m.email} ${m.message}`.toLowerCase().includes(term)),
  )
  const current = messages.data?.find((m) => m.id === openId) ?? null
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin'] })

  async function open(m: MessageRow) {
    setOpenId(m.id)
    if (!m.is_read) {
      try {
        await saveRow('messages', { is_read: true }, m.id)
        await refresh()
      } catch (e) {
        toast.error(friendlyError(e))
      }
    }
  }

  async function archive(m: MessageRow, archived: boolean) {
    try {
      await saveRow('messages', { is_archived: archived, is_read: true }, m.id)
      setOpenId(null)
      await refresh()
      toast.success(archived ? 'Message archived' : 'Moved to inbox')
    } catch (e) {
      toast.error(friendlyError(e))
    }
  }

  return (
    <>
      <PageTitle title="Messages" subtitle="Enquiries from your website's contact form.">
        <SearchInput value={search} onChange={setSearch} placeholder="Search messages" />
      </PageTitle>
      <Tabs<Tab>
        tabs={[
          { id: 'inbox', label: 'Inbox' },
          { id: 'unread', label: 'Unread', count: tab === 'archived' ? undefined : messages.data?.filter((m) => !m.is_read).length },
          { id: 'archived', label: 'Archived' },
        ]}
        value={tab}
        onChange={setTab}
      />
      {messages.error ? (
        <ErrorState error={messages.error} retry={() => void messages.refetch()} />
      ) : messages.isLoading ? (
        <PageLoader />
      ) : list.length === 0 ? (
        <EmptyState icon={<MessageSquare className="size-8" />} title="No messages" />
      ) : (
        <ul className="card divide-y divide-cream-300 overflow-hidden">
          {list.map((m) => (
            <li key={m.id}>
              <button type="button" onClick={() => void open(m)} className={cx('flex w-full cursor-pointer gap-3 px-4 py-3 text-left hover:bg-cream-100', !m.is_read && 'bg-gold-200/25')}>
                <span className={cx('mt-2 size-2 shrink-0 rounded-full', m.is_read ? 'bg-transparent' : 'bg-gold-600')} />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-forest-900">{m.name}</span>
                    <span className="text-xs text-ink-500">{timeAgo(m.created_at)}</span>
                  </span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-2">
                    <Chip tone={m.category === 'complaint' ? 'red' : 'grey'}>{CATEGORY_LABELS[m.category]}</Chip>
                    {m.replied_at && <Chip tone="green">Replied</Chip>}
                  </span>
                  <span className="mt-1 line-clamp-2 block text-sm text-ink-500">{m.message}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {current && (
        <MessageModal
          message={current}
          onClose={() => setOpenId(null)}
          onArchive={() => void archive(current, !current.is_archived)}
          onDelete={canManage ? () => setRemove(current) : undefined}
          onRefresh={refresh}
        />
      )}
      <ConfirmDialog
        open={Boolean(remove)}
        onClose={() => setRemove(null)}
        title="Delete message?"
        message="This cannot be undone."
        confirmLabel="Delete"
        danger
        onConfirm={async () => {
          await deleteRow('messages', remove!.id)
          setOpenId(null)
          await refresh()
          toast.success('Message deleted')
        }}
      />
    </>
  )
}

function MessageModal({
  message: m,
  onClose,
  onArchive,
  onDelete,
  onRefresh,
}: {
  message: MessageRow
  onClose: () => void
  onArchive: () => void
  onDelete?: () => void
  onRefresh: () => Promise<unknown>
}) {
  const { settings } = useSettings()
  const { profile } = useAuth()
  const queryClient = useQueryClient()
  const [reply, setReply] = useState(`Hello ${m.name}, thank you for writing to ${settings.restaurant_name}. `)
  const replies = useQuery({
    queryKey: ['admin', 'message_replies', m.id],
    queryFn: () => unwrap<MessageReply[]>(supabase.from('message_replies').select('*').eq('message_id', m.id).order('created_at')),
  })

  async function log(channel: MessageReply['channel']) {
    const body = reply.trim()
    if (!body) return toast.error('Write your reply first.')
    try {
      await saveRow('message_replies', { message_id: m.id, body, channel, created_by_name: profile?.full_name || profile?.email || '' })
      if (channel !== 'note') await saveRow('messages', { replied_at: new Date().toISOString(), is_read: true }, m.id)
      await queryClient.invalidateQueries({ queryKey: ['admin', 'message_replies', m.id] })
      await onRefresh()
      setReply('')
      toast.success(channel === 'note' ? 'Note saved' : 'Reply recorded')
    } catch (e) {
      toast.error(friendlyError(e))
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={m.name}
      footer={
        <>
          {onDelete && (
            <button type="button" className="btn btn-danger-outline mr-auto" onClick={onDelete}>
              <Trash2 className="size-4" /> Delete
            </button>
          )}
          <button type="button" className="btn btn-outline" onClick={onArchive}>
            {m.is_archived ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
            {m.is_archived ? 'Move to inbox' : 'Archive'}
          </button>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone={m.category === 'complaint' ? 'red' : 'grey'}>{CATEGORY_LABELS[m.category]}</Chip>
          <span className="text-ink-500">{formatDateTime(m.created_at, settings.timezone)}</span>
        </div>
        <p className="rounded-2xl bg-cream-200/60 p-4 text-base whitespace-pre-line">{m.message}</p>
        <div className="flex flex-wrap gap-2">
          {m.phone && (
            <a className="btn btn-outline btn-sm" href={telLink(m.phone, settings.phone_country_code)}>
              <Phone className="size-4" /> {formatPhone(m.phone)}
            </a>
          )}
          {m.email && (
            <a className="btn btn-outline btn-sm break-all" href={`mailto:${m.email}`}>
              <Mail className="size-4" /> {m.email}
            </a>
          )}
        </div>
        {replies.data && replies.data.length > 0 && (
          <ul className="space-y-2">
            {replies.data.map((r) => (
              <li key={r.id} className="rounded-xl border border-cream-300 p-3">
                <p className="whitespace-pre-line">{r.body}</p>
                <p className="mt-1 text-xs text-ink-500">
                  {r.channel === 'note' ? 'Note' : `Sent by ${r.channel}`} · {r.created_by_name} · {formatDateTime(r.created_at, settings.timezone)}
                </p>
              </li>
            ))}
          </ul>
        )}
        <label className="block">
          <span className="field-label">Your reply</span>
          <textarea className="field" rows={4} maxLength={4000} value={reply} onChange={(e) => setReply(e.target.value)} />
        </label>
        <div className="flex flex-wrap gap-2">
          {m.phone && (
            <a
              className="btn btn-primary btn-sm"
              target="_blank"
              rel="noreferrer"
              href={whatsappLink(m.phone, reply, settings.phone_country_code)}
              onClick={() => void log('whatsapp')}
            >
              <WhatsAppIcon className="size-4" /> Send on WhatsApp
            </a>
          )}
          {m.email && (
            <a
              className="btn btn-outline btn-sm"
              href={`mailto:${m.email}?subject=${encodeURIComponent(`Re: your message to ${settings.restaurant_name}`)}&body=${encodeURIComponent(reply)}`}
              onClick={() => void log('email')}
            >
              <Mail className="size-4" /> Send by email
            </a>
          )}
          {m.phone && (
            <button type="button" className="btn btn-outline btn-sm" onClick={() => void log('phone')}>
              <Phone className="size-4" /> Replied by phone
            </button>
          )}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void log('note')}>
            <StickyNote className="size-4" /> Save as note
          </button>
        </div>
      </div>
    </Modal>
  )
}
