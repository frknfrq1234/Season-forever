import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Armchair,
  BadgePercent,
  BedDouble,
  Bell,
  BellOff,
  ChartColumn,
  DoorOpen,
  ExternalLink,
  Images,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu as MenuIcon,
  MessageSquare,
  Settings as SettingsIcon,
  ShoppingBag,
  Star,
  UserCog,
  Users,
  UtensilsCrossed,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { Emblem } from '@/components/shared'
import { cx, Drawer, Modal } from '@/components/ui'
import { useLiveContent, useSettings } from '@/hooks/useSite'
import { rpc } from '@/lib/api'
import { plural, titleCase } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { useAuth, useRole } from './auth'
import { ChangePasswordForm } from './Login'
import { chime, unlockAudio } from './lib'
import type { Badges } from './types'

type Item = { to: string; label: string; short?: string; icon: typeof Bell; badge?: keyof Badges; need?: 'manage' | 'owner' }

const NAV: Item[] = [
  { to: '/admin', label: 'Dashboard', short: 'Home', icon: LayoutDashboard },
  { to: '/admin/orders', label: 'Orders', icon: ShoppingBag, badge: 'new_orders' },
  { to: '/admin/bookings', label: 'Room bookings', short: 'Rooms', icon: BedDouble, badge: 'pending_bookings' },
  { to: '/admin/reservations', label: 'Table bookings', short: 'Tables', icon: Armchair, badge: 'pending_reservations' },
  { to: '/admin/messages', label: 'Messages', icon: MessageSquare, badge: 'unread_messages' },
  { to: '/admin/menu', label: 'Menu', icon: UtensilsCrossed },
  { to: '/admin/rooms', label: 'Rooms', icon: DoorOpen, need: 'manage' },
  { to: '/admin/offers', label: 'Offers', icon: BadgePercent, need: 'manage' },
  { to: '/admin/gallery', label: 'Gallery', icon: Images, need: 'manage' },
  { to: '/admin/reviews', label: 'Reviews', icon: Star, badge: 'pending_reviews', need: 'manage' },
  { to: '/admin/customers', label: 'Customers', icon: Users },
  { to: '/admin/reports', label: 'Reports', icon: ChartColumn, need: 'manage' },
  { to: '/admin/settings', label: 'Settings', icon: SettingsIcon, need: 'manage' },
  { to: '/admin/team', label: 'Team', icon: UserCog, need: 'owner' },
]

const ALERTS: { key: keyof Badges; one: string; many: string; to: string }[] = [
  { key: 'new_orders', one: 'New food order', many: 'new food orders', to: '/admin/orders' },
  { key: 'pending_bookings', one: 'New room booking request', many: 'new room requests', to: '/admin/bookings' },
  { key: 'pending_reservations', one: 'New table reservation', many: 'new table reservations', to: '/admin/reservations' },
  { key: 'unread_messages', one: 'New message', many: 'new messages', to: '/admin/messages' },
]

const LIVE_TABLES = ['orders', 'room_bookings', 'table_reservations', 'messages', 'reviews']

function useLiveDashboard(alertsOn: boolean) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  useEffect(() => {
    const channel = supabase.channel(`staff-live-${Math.random().toString(36).slice(2)}`)
    for (const table of LIVE_TABLES) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => {
        void queryClient.invalidateQueries({ queryKey: ['admin', table] })
        void queryClient.invalidateQueries({ queryKey: ['admin', 'badges'] })
        void queryClient.invalidateQueries({ queryKey: ['admin', 'dashboard'] })
      })
    }
    channel.subscribe()
    return () => void supabase.removeChannel(channel)
  }, [queryClient])

  // Polling backs up the live connection, and keeps running when the tab is in the background.
  const badges = useQuery({
    queryKey: ['admin', 'badges'],
    queryFn: () => rpc<Badges>('admin_badges'),
    refetchInterval: 20_000,
    refetchIntervalInBackground: true,
  })

  const previous = useRef<Badges | null>(null)
  useEffect(() => {
    const next = badges.data
    if (!next) return
    const before = previous.current
    previous.current = next
    if (!before) return
    for (const alert of ALERTS) {
      const added = next[alert.key] - before[alert.key]
      if (added <= 0) continue
      const text = added === 1 ? alert.one : `${added} ${alert.many}`
      toast.info(text, { duration: 12_000, action: { label: 'View', onClick: () => navigate(alert.to) } })
      void queryClient.invalidateQueries({ queryKey: ['admin'] })
      if (alertsOn) {
        chime()
        if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
          new Notification(text, { icon: '/icon-192.png', tag: alert.key })
        }
      }
    }
  }, [badges.data, alertsOn, navigate, queryClient])

  return badges.data
}

export function AdminLayout() {
  const { profile, signOut } = useAuth()
  const { role, isOwner, canManage } = useRole()
  const { settings } = useSettings()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [password, setPassword] = useState(false)
  const [alertsOn, setAlertsOn] = useState(() => localStorage.getItem('sf.alerts') !== 'off')
  const badges = useLiveDashboard(alertsOn)
  useLiveContent()

  useEffect(() => setMenuOpen(false), [location.pathname])
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [location.pathname])
  useEffect(() => {
    const unlock = () => unlockAudio()
    window.addEventListener('pointerdown', unlock, { once: true })
    return () => window.removeEventListener('pointerdown', unlock)
  }, [])

  const items = NAV.filter((i) => !i.need || (i.need === 'owner' ? isOwner : canManage))
  const waiting = badges ? badges.new_orders + badges.pending_bookings + badges.pending_reservations : 0
  const current = [...items].reverse().find((i) => location.pathname === i.to || location.pathname.startsWith(`${i.to}/`))

  useEffect(() => {
    document.title = `${waiting ? `(${waiting}) ` : ''}${current?.label ?? 'Dashboard'} · ${settings.restaurant_name} admin`
  }, [waiting, current?.label, settings.restaurant_name])

  function toggleAlerts() {
    const next = !alertsOn
    setAlertsOn(next)
    localStorage.setItem('sf.alerts', next ? 'on' : 'off')
    if (next) {
      unlockAudio()
      setTimeout(chime, 100)
      if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission()
      toast.success('Sound alerts on. Keep this tab open to hear new orders.')
    } else {
      toast.message('Sound alerts off')
    }
  }

  const count = (item: Item) => (item.badge && badges ? badges[item.badge] : 0)

  const nav = (
    <ul className="space-y-0.5">
      {items.map((item) => (
        <li key={item.to}>
          <NavLink
            to={item.to}
            end={item.to === '/admin'}
            className={({ isActive }) =>
              cx(
                'flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold transition lg:min-h-9',
                isActive ? 'bg-cream-50/12 text-gold-300' : 'text-cream-200/85 hover:bg-cream-50/8 hover:text-cream-50',
              )
            }
          >
            <item.icon className="size-[1.15rem]" />
            <span className="flex-1">{item.label}</span>
            {count(item) > 0 && <span className="rounded-full bg-gold-400 px-2 text-xs font-bold text-forest-950">{count(item)}</span>}
          </NavLink>
        </li>
      ))}
    </ul>
  )

  const account = (
    <div className="border-t border-cream-50/10 pt-3 text-sm">
      <p className="truncate px-3 font-semibold text-cream-50">{profile?.full_name || profile?.email}</p>
      <p className="px-3 text-xs text-cream-200/60">{titleCase(role)}</p>
      <div className="mt-2 space-y-0.5">
        <Link to="/" target="_blank" className="flex min-h-10 items-center gap-3 rounded-xl px-3 text-cream-200/85 hover:bg-cream-50/8">
          <ExternalLink className="size-4" /> View website
        </Link>
        <button type="button" onClick={() => setPassword(true)} className="flex min-h-10 w-full cursor-pointer items-center gap-3 rounded-xl px-3 text-cream-200/85 hover:bg-cream-50/8">
          <KeyRound className="size-4" /> Change password
        </button>
        <button type="button" onClick={() => void signOut()} className="flex min-h-10 w-full cursor-pointer items-center gap-3 rounded-xl px-3 text-cream-200/85 hover:bg-cream-50/8">
          <LogOut className="size-4" /> Sign out
        </button>
      </div>
    </div>
  )

  const bell = (
    <button
      type="button"
      className="icon-btn relative"
      onClick={toggleAlerts}
      aria-pressed={alertsOn}
      aria-label={alertsOn ? 'Turn sound alerts off' : 'Turn sound alerts on'}
      title={alertsOn ? 'Sound alerts on' : 'Sound alerts off'}
    >
      {alertsOn ? <Bell className="size-5" /> : <BellOff className="size-5 text-ink-400" />}
      {waiting > 0 && (
        <span className="absolute -top-0.5 -right-0.5 flex size-4.5 items-center justify-center rounded-full bg-nonveg text-[10px] font-bold text-white">
          {waiting > 9 ? '9+' : waiting}
        </span>
      )}
      <span className="sr-only">{plural(waiting, 'item')} waiting</span>
    </button>
  )

  return (
    <div className="min-h-dvh bg-cream-100 lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col bg-forest-900 px-3 py-4 lg:flex">
        <Link to="/admin" className="mb-4 flex items-center gap-2.5 px-2">
          <Emblem className="size-9 shrink-0 text-gold-300" />
          <span className="truncate font-display text-xl text-cream-50">{settings.restaurant_name}</span>
        </Link>
        <nav className="scrollbar-none min-h-0 flex-1 overflow-y-auto" aria-label="Dashboard">
          {nav}
        </nav>
        {account}
      </aside>

      <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-cream-300 bg-cream-50/95 px-3 backdrop-blur lg:justify-end lg:px-8">
        <button type="button" className="icon-btn lg:hidden" onClick={() => setMenuOpen(true)} aria-label="Open menu">
          <MenuIcon className="size-5" />
        </button>
        <span className="min-w-0 flex-1 truncate font-display text-xl text-forest-900 lg:hidden">{current?.label ?? 'Dashboard'}</span>
        {bell}
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-6 pb-28 lg:px-8 lg:pb-12">
        <Outlet />
      </main>

      <nav className="pb-safe fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-cream-300 bg-cream-50 pt-1 lg:hidden" aria-label="Main sections">
        {items.slice(0, 5).map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/admin'}
            className={({ isActive }) => cx('relative flex flex-col items-center gap-0.5 py-1.5 text-[11px] font-semibold', isActive ? 'text-forest-900' : 'text-ink-400')}
          >
            <item.icon className="size-5" />
            {item.short ?? item.label}
            {count(item) > 0 && (
              <span className="absolute top-0 left-1/2 ml-1.5 rounded-full bg-nonveg px-1.5 text-[10px] font-bold text-white">{count(item)}</span>
            )}
          </NavLink>
        ))}
      </nav>

      <Drawer open={menuOpen} onClose={() => setMenuOpen(false)} title={settings.restaurant_name} side="left" dark footer={account}>
        <nav aria-label="Dashboard">{nav}</nav>
      </Drawer>
      <Modal open={password} onClose={() => setPassword(false)} title="Change password" size="sm">
        <ChangePasswordForm
          onDone={() => {
            setPassword(false)
            toast.success('Password changed.')
          }}
        />
      </Modal>
    </div>
  )
}
