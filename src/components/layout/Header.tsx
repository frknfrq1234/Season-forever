import { CalendarCheck, ClipboardList, Menu as MenuIcon, Phone, ShoppingBag } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router'
import { useSettings } from '@/hooks/useSite'
import { telLink } from '@/lib/links'
import { isPreview } from '@/lib/preview'
import { openCart, useCartItems } from '@/lib/store'
import { cx, Drawer } from '../ui'
import { Logo } from '../shared'

const NAV = [
  { to: '/', label: 'Home' },
  { to: '/menu', label: 'Menu' },
  { to: '/rooms', label: 'Rooms' },
  { to: '/reserve', label: 'Book a table' },
  { to: '/gallery', label: 'Gallery' },
  { to: '/contact', label: 'Contact' },
].filter((item) => !isPreview || item.to !== '/reserve')

export function Header() {
  const { pathname } = useLocation()
  const { settings } = useSettings()
  const count = useCartItems().reduce((n, i) => n + i.quantity, 0)
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  useEffect(() => setOpen(false), [pathname])

  // Pages open with a dark hero, so the header starts transparent over it.
  const solid = scrolled
  return (
    <header
      className={cx(
        'fixed inset-x-0 top-0 z-40 transition-all duration-300',
        solid ? 'border-b border-cream-50/10 bg-forest-900/95 shadow-lift backdrop-blur' : 'bg-linear-to-b from-forest-950/70 to-transparent',
      )}
    >
      <div className={cx('container-page flex items-center justify-between gap-3 transition-all', solid ? 'h-16' : 'h-18 sm:h-20')}>
        <Link to="/" aria-label={`${settings.restaurant_name} home`} className="min-w-0">
          <Logo light />
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                cx(
                  'relative rounded-full px-3.5 py-2 text-sm font-semibold transition',
                  isActive ? 'text-gold-300' : 'text-cream-100/85 hover:text-cream-50',
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-1.5 sm:gap-2">
          {!isPreview && (
            <>
              <button type="button" onClick={openCart} className="icon-btn relative text-cream-50 hover:bg-cream-50/10" aria-label={`Cart, ${count} items`}>
                <ShoppingBag className="size-5" />
                {count > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 flex min-w-5 items-center justify-center rounded-full bg-gold-400 px-1 text-[11px] font-bold text-forest-950">
                    {count}
                  </span>
                )}
              </button>
              <Link to="/menu" className="btn btn-gold btn-sm hidden sm:inline-flex">
                Order online
              </Link>
              <Link to="/rooms" className="btn btn-outline-light btn-sm hidden md:inline-flex">
                Book a room
              </Link>
            </>
          )}
          <button type="button" className="icon-btn text-cream-50 hover:bg-cream-50/10 lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
            <MenuIcon className="size-6" />
          </button>
        </div>
      </div>

      <Drawer open={open} onClose={() => setOpen(false)} title={settings.restaurant_name} dark>
        <nav aria-label="Mobile" className="flex flex-col">
          {[...NAV, { to: '/reviews', label: 'Reviews' }].map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                cx('border-b border-cream-50/10 py-3.5 font-display text-2xl', isActive ? 'text-gold-300' : 'text-cream-50')
              }
            >
              {item.label}
            </NavLink>
          ))}
          {!isPreview && (
            <NavLink to="/my" onClick={() => setOpen(false)} className="flex items-center gap-2 py-4 text-sm font-semibold text-cream-200">
              <ClipboardList className="size-4" /> Track my orders & bookings
            </NavLink>
          )}
        </nav>
        <div className="mt-2 grid gap-2">
          {!isPreview && (
            <>
              <Link to="/menu" className="btn btn-gold" onClick={() => setOpen(false)}>
                <ShoppingBag className="size-4" /> Order food
              </Link>
              <Link to="/rooms" className="btn btn-outline-light" onClick={() => setOpen(false)}>
                <CalendarCheck className="size-4" /> Book a room
              </Link>
            </>
          )}
          {settings.phone && (
            <a href={telLink(settings.phone, settings.phone_country_code)} className="btn btn-outline-light">
              <Phone className="size-4" /> Call {settings.phone}
            </a>
          )}
        </div>
      </Drawer>
    </header>
  )
}
