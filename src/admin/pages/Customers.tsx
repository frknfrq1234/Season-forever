import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Phone, Trash2, Users } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { WhatsAppIcon } from '@/components/shared/icons'
import { ConfirmDialog, EmptyState, ErrorState, Modal, PageLoader } from '@/components/ui'
import { useSettings } from '@/hooks/useSite'
import { friendlyError, unwrap } from '@/lib/api'
import { formatDate, money, timeAgo } from '@/lib/format'
import { BOOKING_LABELS, ORDER_LABELS, RESERVATION_LABELS } from '@/lib/labels'
import { formatPhone, telLink, whatsappLink } from '@/lib/links'
import { supabase } from '@/lib/supabase'
import type { BookingRow, CustomerRow, OrderRow, ReservationRow } from '@/lib/types'
import { useRole } from '../auth'
import { PageTitle, SearchInput } from '../components'
import { deleteRow, downloadCsv, saveRow } from '../lib'

export default function Customers() {
  const queryClient = useQueryClient()
  const { canManage } = useRole()
  const { settings } = useSettings()
  const [search, setSearch] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const customers = useQuery({
    queryKey: ['admin', 'customers'],
    queryFn: () => unwrap<CustomerRow[]>(supabase.from('customers').select('*').order('last_activity_at', { ascending: false }).limit(1000)),
  })
  const term = search.trim().toLowerCase()
  const list = (customers.data ?? []).filter((c) => !term || `${c.name} ${c.phone} ${c.email ?? ''}`.toLowerCase().includes(term))
  const current = customers.data?.find((c) => c.id === openId) ?? null

  function exportCsv() {
    downloadCsv(`customers-${new Date().toISOString().slice(0, 10)}.csv`, [
      ['Name', 'Phone', 'Email', 'Address', 'First seen', 'Last activity', 'Notes'],
      ...list.map((c) => [c.name, c.phone, c.email, c.address, c.created_at.slice(0, 10), c.last_activity_at.slice(0, 10), c.notes]),
    ])
  }

  return (
    <>
      <PageTitle title="Customers" subtitle="Built automatically from orders, bookings and messages.">
        <SearchInput value={search} onChange={setSearch} placeholder="Name, phone or email" />
        {canManage && (
          <button type="button" className="btn btn-outline" onClick={exportCsv} disabled={!list.length}>
            <Download className="size-4" /> Export CSV
          </button>
        )}
      </PageTitle>
      {customers.error ? (
        <ErrorState error={customers.error} retry={() => void customers.refetch()} />
      ) : !customers.data ? (
        <PageLoader />
      ) : list.length === 0 ? (
        <EmptyState icon={<Users className="size-8" />} title="No customers yet" />
      ) : (
        <ul className="card divide-y divide-cream-300">
          {list.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => setOpenId(c.id)} className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left hover:bg-cream-100">
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-forest-900">{c.name}</span>
                  <span className="text-sm text-ink-500">{formatPhone(c.phone)}</span>
                </span>
                <span className="shrink-0 text-xs text-ink-500">{timeAgo(c.last_activity_at)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {current && (
        <CustomerModal
          key={current.id}
          customer={current}
          canDelete={canManage}
          currency={settings.currency_code}
          countryCode={settings.phone_country_code}
          onClose={() => setOpenId(null)}
          onChanged={() => queryClient.invalidateQueries({ queryKey: ['admin', 'customers'] })}
        />
      )}
    </>
  )
}

function CustomerModal({
  customer,
  canDelete,
  currency,
  countryCode,
  onClose,
  onChanged,
}: {
  customer: CustomerRow
  canDelete: boolean
  currency: string
  countryCode: string
  onClose: () => void
  onChanged: () => Promise<unknown>
}) {
  const [notes, setNotes] = useState(customer.notes)
  const [remove, setRemove] = useState(false)
  const activity = useQuery({
    queryKey: ['admin', 'customers', customer.id, 'activity'],
    queryFn: async () => {
      const [orders, bookings, tables] = await Promise.all([
        unwrap<Pick<OrderRow, 'id' | 'order_no' | 'total' | 'status' | 'placed_at'>[]>(supabase.from('orders').select('id, order_no, total, status, placed_at').eq('customer_id', customer.id).order('placed_at', { ascending: false }).limit(20)),
        unwrap<Pick<BookingRow, 'id' | 'booking_no' | 'total' | 'status' | 'check_in'>[]>(supabase.from('room_bookings').select('id, booking_no, total, status, check_in').eq('customer_id', customer.id).order('check_in', { ascending: false }).limit(20)),
        unwrap<Pick<ReservationRow, 'id' | 'reservation_no' | 'guests' | 'status' | 'reserve_date'>[]>(supabase.from('table_reservations').select('id, reservation_no, guests, status, reserve_date').eq('customer_id', customer.id).order('reserve_date', { ascending: false }).limit(20)),
      ])
      return { orders, bookings, tables }
    },
  })

  return (
    <>
      <Modal
        open={!remove}
        onClose={onClose}
        title={customer.name}
        size="lg"
        footer={
          canDelete ? (
            <button type="button" className="btn btn-danger-outline mr-auto" onClick={() => setRemove(true)}>
              <Trash2 className="size-4" /> Delete customer
            </button>
          ) : undefined
        }
      >
        <div className="grid gap-6 text-sm md:grid-cols-2">
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <a className="btn btn-outline btn-sm" href={telLink(customer.phone, countryCode)}>
                <Phone className="size-4" /> {formatPhone(customer.phone)}
              </a>
              <a className="btn btn-outline btn-sm" target="_blank" rel="noreferrer" href={whatsappLink(customer.phone, '', countryCode)}>
                <WhatsAppIcon className="size-4 text-[#1fa855]" /> WhatsApp
              </a>
            </div>
            {customer.email && <p className="break-all">{customer.email}</p>}
            {customer.address && <p>{customer.address}</p>}
            <p className="text-ink-500">Customer since {formatDate(customer.created_at.slice(0, 10))}</p>
            <label className="block">
              <span className="field-label">Staff notes</span>
              <textarea className="field" rows={3} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Preferences, allergies…" />
            </label>
            {notes !== customer.notes && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={async () => {
                  try {
                    await saveRow('customers', { notes }, customer.id)
                    await onChanged()
                    toast.success('Saved')
                  } catch (e) {
                    toast.error(friendlyError(e))
                  }
                }}
              >
                Save notes
              </button>
            )}
          </div>
          <div className="space-y-4">
            {activity.isLoading && <PageLoader />}
            {activity.data && (
              <>
                <History title="Orders" rows={activity.data.orders.map((o) => [`SF-${o.order_no}`, `${money(o.total, currency)} · ${ORDER_LABELS[o.status]}`, o.placed_at.slice(0, 10)])} />
                <History title="Room bookings" rows={activity.data.bookings.map((b) => [`SF-R${b.booking_no}`, BOOKING_LABELS[b.status], b.check_in])} />
                <History title="Table reservations" rows={activity.data.tables.map((t) => [`SF-T${t.reservation_no}`, `${t.guests} guests · ${RESERVATION_LABELS[t.status]}`, t.reserve_date])} />
              </>
            )}
          </div>
        </div>
      </Modal>
      <ConfirmDialog
        open={remove}
        onClose={() => setRemove(false)}
        title="Delete customer?"
        message="Their contact card is removed. Past orders and bookings are kept."
        confirmLabel="Delete"
        danger
        onConfirm={async () => {
          await deleteRow('customers', customer.id)
          await onChanged()
          toast.success('Customer deleted')
          onClose()
        }}
      />
    </>
  )
}

function History({ title, rows }: { title: string; rows: string[][] }) {
  if (!rows.length) return null
  return (
    <div>
      <h3 className="text-lg">{title}</h3>
      <ul className="mt-1 divide-y divide-cream-300">
        {rows.map(([ref, detail, date]) => (
          <li key={ref} className="flex justify-between gap-2 py-1.5">
            <span>
              <strong>{ref}</strong> · {detail}
            </span>
            <span className="shrink-0 text-ink-500">{formatDate(date, { day: 'numeric', month: 'short' })}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
