import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Armchair, Phone, Users } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { WhatsAppIcon } from '@/components/shared/icons'
import { ConfirmDialog, cx, EmptyState, ErrorState, PageLoader } from '@/components/ui'
import { useSettings } from '@/hooks/useSite'
import { rpc, unwrap } from '@/lib/api'
import { addDays, formatDate, formatTime, todayIn } from '@/lib/format'
import { telLink, whatsappLink } from '@/lib/links'
import { supabase } from '@/lib/supabase'
import type { ReservationRow, ReservationStatus } from '@/lib/types'
import { Chip, PageTitle, SearchInput, Tabs, type Tone } from '../components'

const LABEL: Record<ReservationStatus, string> = {
  pending: 'Request',
  confirmed: 'Confirmed',
  declined: 'Declined',
  seated: 'Seated',
  completed: 'Completed',
  cancelled: 'Cancelled',
  no_show: 'No show',
}
const TONE: Record<ReservationStatus, Tone> = { pending: 'amber', confirmed: 'blue', declined: 'red', seated: 'green', completed: 'grey', cancelled: 'red', no_show: 'red' }

type Tab = 'requests' | 'today' | 'upcoming' | 'past'
type Action = { row: ReservationRow; status: ReservationStatus; label: string; danger?: boolean }

export default function Reservations() {
  const queryClient = useQueryClient()
  const { settings } = useSettings()
  const today = todayIn(settings.timezone)
  const [tab, setTab] = useState<Tab>('requests')
  const [search, setSearch] = useState('')
  const [action, setAction] = useState<Action | null>(null)

  const upcoming = useQuery({
    queryKey: ['admin', 'table_reservations', 'upcoming', today],
    queryFn: () =>
      unwrap<ReservationRow[]>(supabase.from('table_reservations').select('*').gte('reserve_date', today).order('reserve_date').order('reserve_time')),
    refetchInterval: 30_000,
  })
  const past = useQuery({
    queryKey: ['admin', 'table_reservations', 'past', today],
    queryFn: () =>
      unwrap<ReservationRow[]>(
        supabase.from('table_reservations').select('*').lt('reserve_date', today).order('reserve_date', { ascending: false }).order('reserve_time').limit(200),
      ),
    enabled: tab === 'past',
  })
  const rows = upcoming.data ?? []
  const lists: Record<Tab, ReservationRow[]> = {
    requests: rows.filter((r) => r.status === 'pending'),
    today: rows.filter((r) => r.reserve_date === today && ['pending', 'confirmed', 'seated'].includes(r.status)),
    upcoming: rows.filter((r) => ['pending', 'confirmed', 'seated'].includes(r.status)),
    past: past.data ?? [],
  }
  const term = search.trim().toLowerCase().replace(/^sf-?t?/, '')
  const list = lists[tab].filter((r) => !term || String(r.reservation_no).includes(term) || r.name.toLowerCase().includes(term) || r.phone.includes(term))
  const dates = [...new Set(list.map((r) => r.reserve_date))]
  const source = tab === 'past' ? past : upcoming

  const dayLabel = (d: string) => (d === today ? 'Today' : d === addDays(today, 1) ? 'Tomorrow' : formatDate(d, { weekday: 'long', day: 'numeric', month: 'short' }))

  return (
    <>
      <PageTitle title="Table reservations">
        <SearchInput value={search} onChange={setSearch} placeholder="Ref, name or phone" />
      </PageTitle>
      <Tabs<Tab>
        tabs={[
          { id: 'requests', label: 'Requests', count: lists.requests.length },
          { id: 'today', label: 'Today', count: lists.today.length },
          { id: 'upcoming', label: 'Upcoming' },
          { id: 'past', label: 'Past' },
        ]}
        value={tab}
        onChange={setTab}
      />
      {source.error ? (
        <ErrorState error={source.error} retry={() => void source.refetch()} />
      ) : source.isLoading ? (
        <PageLoader />
      ) : list.length === 0 ? (
        <EmptyState icon={<Armchair className="size-8" />} title={tab === 'requests' ? 'No pending requests' : 'No reservations'} />
      ) : (
        <div className="space-y-6">
          {dates.map((date) => {
            const day = list.filter((r) => r.reserve_date === date)
            return (
              <section key={date}>
                <h2 className="mb-2 flex items-baseline gap-3 text-2xl">
                  {dayLabel(date)}
                  <span className="font-sans text-sm font-normal text-ink-500">
                    {day.reduce((n, r) => n + (['confirmed', 'seated'].includes(r.status) ? r.guests : 0), 0)} confirmed guests
                  </span>
                </h2>
                <ul className="grid gap-3 md:grid-cols-2">
                  {day.map((r) => (
                    <li key={r.id} className={cx('card p-4', r.status === 'pending' && 'border-2 border-gold-400')}>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-lg font-bold text-forest-900">{formatTime(r.reserve_time)}</p>
                          <p className="font-semibold">{r.name}</p>
                        </div>
                        <div className="text-right">
                          <Chip tone={TONE[r.status]}>{LABEL[r.status]}</Chip>
                          <p className="mt-1 flex items-center justify-end gap-1 text-sm font-semibold">
                            <Users className="size-4" /> {r.guests}
                          </p>
                        </div>
                      </div>
                      <p className="mt-1 text-xs text-ink-500">
                        SF-T{r.reservation_no}
                        {r.occasion ? ` · ${r.occasion}` : ''}
                      </p>
                      {r.notes && <p className="mt-2 rounded-lg bg-cream-200/60 px-2 py-1 text-xs">{r.notes}</p>}
                      <div className="mt-3 flex flex-wrap gap-2">
                        {r.status === 'pending' && (
                          <>
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => setAction({ row: r, status: 'confirmed', label: 'Confirm' })}>
                              Confirm
                            </button>
                            <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => setAction({ row: r, status: 'declined', label: 'Decline', danger: true })}>
                              Decline
                            </button>
                          </>
                        )}
                        {r.status === 'confirmed' && (
                          <>
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => setAction({ row: r, status: 'seated', label: 'Seated' })}>
                              Seated
                            </button>
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => setAction({ row: r, status: 'no_show', label: 'No show', danger: true })}>
                              No show
                            </button>
                            <button type="button" className="btn btn-danger-outline btn-sm" onClick={() => setAction({ row: r, status: 'cancelled', label: 'Cancel', danger: true })}>
                              Cancel
                            </button>
                          </>
                        )}
                        {r.status === 'seated' && (
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => setAction({ row: r, status: 'completed', label: 'Complete' })}>
                            Completed
                          </button>
                        )}
                        <a className="icon-btn ml-auto size-9" href={telLink(r.phone, settings.phone_country_code)} aria-label={`Call ${r.name}`}>
                          <Phone className="size-4" />
                        </a>
                        <a
                          className="icon-btn size-9"
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`WhatsApp ${r.name}`}
                          href={whatsappLink(
                            r.phone,
                            `Hello ${r.name}, this is ${settings.restaurant_name} about your table for ${r.guests} on ${formatDate(r.reserve_date)} at ${formatTime(r.reserve_time)}.`,
                            settings.phone_country_code,
                          )}
                        >
                          <WhatsAppIcon className="size-4 text-[#1fa855]" />
                        </a>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )
          })}
        </div>
      )}
      <ConfirmDialog
        open={Boolean(action)}
        onClose={() => setAction(null)}
        title={action ? `${action.label} reservation?` : ''}
        message={action ? `${action.row.name}, ${action.row.guests} guests on ${formatDate(action.row.reserve_date)} at ${formatTime(action.row.reserve_time)}.` : ''}
        confirmLabel={action?.label}
        danger={action?.danger}
        withNote={action?.status === 'confirmed' || action?.status === 'declined' || action?.status === 'cancelled'}
        noteLabel="Note to guest (optional)"
        onConfirm={async (note) => {
          if (!action) return
          await rpc('update_reservation_status', { p_id: action.row.id, p_status: action.status, p_note: note })
          await queryClient.invalidateQueries({ queryKey: ['admin'] })
          toast.success(`SF-T${action.row.reservation_no}: ${LABEL[action.status].toLowerCase()}`)
        }}
      />
    </>
  )
}
