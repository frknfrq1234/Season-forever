import type { ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import { EmptyState, ErrorState, PageLoader } from '@/components/ui'
import { AdminLayout } from './AdminLayout'
import { AuthProvider, useAuth, useRole } from './auth'
import { AccessDenied, ForcedPasswordChange, Login } from './Login'
import Bookings from './pages/Bookings'
import Customers from './pages/Customers'
import Dashboard from './pages/Dashboard'
import GalleryAdmin from './pages/GalleryAdmin'
import MenuAdmin from './pages/MenuAdmin'
import Messages from './pages/Messages'
import Offers from './pages/Offers'
import Orders from './pages/Orders'
import Reports from './pages/Reports'
import Reservations from './pages/Reservations'
import Reviews from './pages/Reviews'
import RoomsAdmin from './pages/RoomsAdmin'
import SettingsPage from './pages/Settings'
import Team from './pages/Team'

function Guard({ allow, children }: { allow: boolean; children: ReactNode }) {
  if (!allow) return <EmptyState title="Not available for your role">Ask the owner if you need access to this page.</EmptyState>
  return children
}

function Gate() {
  const { loading, session, profile, denied, error, reload, signOut } = useAuth()
  const { canManage, isOwner } = useRole()
  if (loading) return <PageLoader />
  if (!session) return <Login />
  if (error) return <ErrorState error={error} retry={() => void reload()} />
  if (denied) return <AccessDenied email={session.user.email ?? ''} onSignOut={() => void signOut()} />
  if (!profile) return <PageLoader />
  if (profile.must_change_password) return <ForcedPasswordChange onDone={() => void reload()} onSignOut={() => void signOut()} />

  return (
    <Routes>
      <Route element={<AdminLayout />}>
        <Route index element={<Dashboard />} />
        <Route path="orders" element={<Orders />} />
        <Route path="bookings" element={<Bookings />} />
        <Route path="reservations" element={<Reservations />} />
        <Route path="messages" element={<Messages />} />
        <Route path="customers" element={<Customers />} />
        <Route path="menu" element={<MenuAdmin />} />
        <Route path="rooms" element={<Guard allow={canManage}><RoomsAdmin /></Guard>} />
        <Route path="offers" element={<Guard allow={canManage}><Offers /></Guard>} />
        <Route path="gallery" element={<Guard allow={canManage}><GalleryAdmin /></Guard>} />
        <Route path="reviews" element={<Guard allow={canManage}><Reviews /></Guard>} />
        <Route path="reports" element={<Guard allow={canManage}><Reports /></Guard>} />
        <Route path="settings" element={<Guard allow={canManage}><SettingsPage /></Guard>} />
        <Route path="team" element={<Guard allow={isOwner}><Team /></Guard>} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Route>
    </Routes>
  )
}

export default function AdminApp() {
  return (
    <AuthProvider>
      <Gate />
    </AuthProvider>
  )
}
