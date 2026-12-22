import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Armchair, BedDouble, CircleAlert, IndianRupee, LogIn, LogOut, MessageSquare, ShoppingBag, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { ConfirmDialog, EmptyState, ErrorState, PageLoader } from '@/components/ui'
import { usePaymentSettings, useSettings } from '@/hooks/useSite'
import { rpc, unwrap } from '@/lib/api'
import { formatDate, formatTime, money, plural } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import type { BookingRow, ReservationRow } from '@/lib/types'
import { useAuth, useRole } from '../auth'
import { PageTitle, StatCard } from '../components'
import { SalesChart } from '../LazySalesChart'
import type { DashboardStats } from '../types'

export default function Dashboard() {
  const { profile } = useAuth()
  const { isOwner, canManage } = useRole()
  const { settings, loaded } = useSettings()
  const { data: payments } = usePaymentSettings()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [removing, setRemoving] = useState(false)

  const stats = useQuery({
    queryKey: ['admin', 'dashboard'],
    queryFn: () => rpc<DashboardStats>('dashboard_stats'),
    refetchInterval: 60_000,
  })
  const today = stats.data?.today
  const arrivals = useQuery({
    queryKey: ['admin', 'room_bookings', 'arrivals', today],
    queryFn: () =>
      unwrap<BookingRow[]>(
        supabase.from('room_bookings').select('*, rooms(name)').eq('status', 'confirmed').eq('check_in', today!).neq('source', 'block').order('created_at'),
      ),
    enabled: Boolean(today),
  })
  const tables = useQuery({
    queryKey: ['admin', 'table_reservations', 'today', today],
    queryFn: () =>
      unwrap<ReservationRow[]>(
        supabase.from('table_reservations').select('*').eq('reserve_date', today!).in('status', ['pending', 'confirmed', 'seated']).order('reserve_time'),
      ),
    enabled: Boolean(today),
  })

  if (stats.error) return <ErrorState error={stats.error} retry={() => void stats.refetch()} />
  if (!stats.data) return <PageLoader />
  const s = stats.data
  const fmt = (n: number | null) => money(n ?? 0, settings.currency_code, settings.locale)
  const hour = Number(new Intl.DateTimeFormat('en-IN', { hour: 'numeric', hourCycle: 'h23', timeZone: settings.timezone }).format(new Date()))
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const samples = s.sample.items + s.sample.rooms + s.sample.gallery
  const missing = [
    !settings.phone && 'phone number',
    !settings.whatsapp && 'WhatsApp number',
    !settings.address && 'address',
  ].filter(Boolean) as string[]

  return (
    <>
      <PageTitle title={`${greeting}${profile?.full_name ? `, ${profile.full_name.split(' ')[0]}` : ''}`} subtitle={formatDate(s.today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} />

      <div className="mb-6 space-y-3">
        {samples > 0 && canManage && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-gold-400 bg-gold-200/40 p-4">
            <Sparkles className="size-5 shrink-0 text-gold-700" />
            <p className="min-w-52 flex-1 text-sm">
              <strong>Your website still shows sample content</strong> ({plural(s.sample.items, 'dish', 'dishes')}, {plural(s.sample.rooms, 'room')},{' '}
              {plural(s.sample.gallery, 'photo')}). Edit them with your real details{isOwner ? ', or remove them all' : ''}.
            </p>
            {isOwner && (
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setRemoving(true)}>
                Remove sample content
              </button>
            )}
          </div>
        )}
        {loaded && canManage && missing.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-nonveg/30 bg-nonveg/5 p-4">
            <CircleAlert className="size-5 shrink-0 text-nonveg" />
            <p className="min-w-52 flex-1 text-sm">Guests cannot reach you yet: add your {missing.join(', ')}.</p>
            <Link to="/admin/settings" className="btn btn-outline btn-sm">
              Open settings
            </Link>
          </div>
        )}
        {payments && !payments.online_enabled && isOwner && (
          <p className="rounded-2xl border border-cream-300 bg-cream-50 p-4 text-sm text-ink-500">
            Online payments are off; guests pay on delivery, at the counter or at the property.{' '}
            <Link to="/admin/settings?tab=payments" className="font-semibold text-gold-700 underline">
              Set up Razorpay
            </Link>
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Orders today" value={s.orders_today} hint={`${s.orders_active} in progress`} icon={<ShoppingBag className="size-4" />} onClick={() => navigate('/admin/orders')} tone={s.orders_active ? 'alert' : undefined} />
        <StatCard label="Room requests" value={s.pending_bookings} hint="waiting for you" icon={<BedDouble className="size-4" />} onClick={() => navigate('/admin/bookings')} tone={s.pending_bookings ? 'alert' : undefined} />
        <StatCard label="Tables today" value={s.reservations_today} hint="reservations" icon={<Armchair className="size-4" />} onClick={() => navigate('/admin/reservations')} />
        <StatCard label="Unread messages" value={s.unread_messages} icon={<MessageSquare className="size-4" />} onClick={() => navigate('/admin/messages')} tone={s.unread_messages ? 'alert' : undefined} />
        <StatCard label="Arrivals today" value={s.arrivals_today} icon={<LogIn className="size-4" />} onClick={() => navigate('/admin/bookings?tab=upcoming')} />
        <StatCard label="Departures due" value={s.departures_today} icon={<LogOut className="size-4" />} onClick={() => navigate('/admin/bookings?tab=inhouse')} />
        <StatCard label="Rooms occupied" value={`${s.occupied_tonight}/${s.total_units}`} hint={`${s.in_house} stays checked in`} icon={<BedDouble className="size-4" />} />
        {s.revenue_today !== null ? (
          <StatCard label="Revenue today" value={fmt(s.revenue_today)} hint={`Month: ${fmt((s.month_restaurant ?? 0) + (s.month_rooms ?? 0))}`} icon={<IndianRupee className="size-4" />} onClick={() => navigate('/admin/reports')} />
        ) : (
          <StatCard label="Cancelled today" value={s.cancelled_today} />
        )}
      </div>

      {s.last_14_days && (
        <section className="card mt-6 p-4 sm:p-6">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-2xl">Last 14 days</h2>
            <p className="text-sm text-ink-500">
              This month: restaurant {fmt(s.month_restaurant)} · rooms {fmt(s.month_rooms)}
            </p>
          </div>
          <SalesChart data={s.last_14_days} currency={settings.currency_code} />
          <p className="mt-2 text-xs text-ink-500">Restaurant counts completed or paid orders; rooms count confirmed stays night by night.</p>
        </section>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="text-2xl">Arriving today</h2>
          {arrivals.data?.length ? (
            <ul className="mt-3 divide-y divide-cream-300">
              {arrivals.data.map((b) => (
                <li key={b.id} className="flex justify-between gap-3 py-2.5 text-sm">
                  <span>
                    <span className="font-semibold text-forest-900">{b.guest_name}</span> · {b.rooms?.name}
                  </span>
                  <span className="text-ink-500">{plural(b.nights, 'night')}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-ink-500">No arrivals expected today.</p>
          )}
        </section>
        <section className="card p-5">
          <h2 className="text-2xl">Tables today</h2>
          {tables.data?.length ? (
            <ul className="mt-3 divide-y divide-cream-300">
              {tables.data.map((t) => (
                <li key={t.id} className="flex justify-between gap-3 py-2.5 text-sm">
                  <span>
                    <span className="font-semibold text-forest-900">{formatTime(t.reserve_time)}</span> · {t.name} ({t.guests})
                  </span>
                  <span className={t.status === 'pending' ? 'font-semibold text-gold-700' : 'text-ink-500'}>{t.status}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-ink-500">No table reservations today.</p>
          )}
        </section>
      </div>
      {s.orders_total === 0 && s.bookings_total === 0 && (
        <div className="mt-6">
          <EmptyState title="Waiting for your first order">Share your website link with guests. New orders and bookings appear here with a sound.</EmptyState>
        </div>
      )}

      <ConfirmDialog
        open={removing}
        onClose={() => setRemoving(false)}
        title="Remove sample content?"
        message="This deletes the starter dishes, rooms, offers and photos that you have not edited. Your own content and any dishes or rooms you changed are kept."
        confirmLabel="Remove samples"
        danger
        onConfirm={async () => {
          const result = await rpc<{ items: number; rooms: number; rooms_hidden: number }>('remove_sample_content')
          await queryClient.invalidateQueries()
          toast.success(
            `Removed ${plural(result.items, 'sample dish', 'sample dishes')} and ${plural(result.rooms, 'sample room')}${result.rooms_hidden ? `; hid ${plural(result.rooms_hidden, 'room')} with bookings` : ''}.`,
          )
        }}
      />
    </>
  )
}
