import { ShoppingBag } from 'lucide-react'
import * as m from 'motion/react-m'
import { useEffect } from 'react'
import { Outlet, ScrollRestoration, useLocation } from 'react-router'
import { useLiveContent, useMenu, useSettings } from '@/hooks/useSite'
import { money } from '@/lib/format'
import { safeUrl, whatsappLink } from '@/lib/links'
import { isPreview } from '@/lib/preview'
import { openCart, useCartItems } from '@/lib/store'
import { WhatsAppIcon } from '../shared/icons'
import { cx } from '../ui'
import { CartDrawer } from './CartDrawer'
import { Footer } from './Footer'
import { Header } from './Header'

/** Structured data so search engines understand this is a restaurant with rooms. */
function StructuredData() {
  const { settings, loaded } = useSettings()
  useEffect(() => {
    if (!loaded) return
    const data = {
      '@context': 'https://schema.org',
      '@type': ['Restaurant', 'LodgingBusiness'],
      name: settings.restaurant_name,
      description: settings.seo_description,
      url: window.location.origin,
      image: new URL(settings.hero_images[0] ?? '/images/og.jpg', window.location.origin).href,
      servesCuisine: ['Kashmiri', 'Dogra', 'North Indian'],
      telephone: settings.phone || undefined,
      email: settings.email || undefined,
      address: {
        '@type': 'PostalAddress',
        streetAddress: settings.address || undefined,
        addressLocality: settings.city,
        addressRegion: settings.region,
        postalCode: settings.postal_code || undefined,
        addressCountry: settings.country,
      },
      sameAs: Object.values(settings.social ?? {}).map(safeUrl).filter(Boolean),
      acceptsReservations: settings.table_reservations_enabled,
    }
    let script = document.getElementById('ld-business') as HTMLScriptElement | null
    if (!script) {
      script = document.createElement('script')
      script.id = 'ld-business'
      script.type = 'application/ld+json'
      document.head.appendChild(script)
    }
    script.textContent = JSON.stringify(data)
  }, [settings, loaded])
  return null
}

function FloatingActions() {
  const { settings } = useSettings()
  const { pathname } = useLocation()
  const items = useCartItems()
  const { data: menu } = useMenu()
  const count = items.reduce((n, i) => n + i.quantity, 0)
  const total = items.reduce((sum, i) => sum + Number(menu?.items.find((m) => m.id === i.id)?.final_price ?? 0) * i.quantity, 0)
  const showCartBar = count > 0 && (pathname === '/menu' || pathname === '/')
  // Keep totals and the pay button unobstructed at checkout.
  const showWhatsApp = Boolean(settings.whatsapp) && pathname !== '/checkout'

  return (
    <div className={cx('pointer-events-none fixed inset-x-0 z-30 flex flex-col items-end gap-3 p-4 pb-safe', isPreview ? 'bottom-10' : 'bottom-0')}>
      {showWhatsApp && (
        <a
          href={whatsappLink(settings.whatsapp, `Hello ${settings.restaurant_name}, I have a question.`, settings.phone_country_code)}
          target="_blank"
          rel="noreferrer"
          aria-label="Chat with us on WhatsApp"
          className="pointer-events-auto flex size-14 items-center justify-center rounded-full bg-[#25d366] text-white shadow-lift transition hover:scale-105"
        >
          <WhatsAppIcon className="size-8" />
        </a>
      )}
      {showCartBar && (
        <button
          type="button"
          onClick={openCart}
          className="pointer-events-auto flex w-full cursor-pointer items-center justify-between rounded-2xl bg-forest-900 px-5 py-3.5 text-cream-50 shadow-lift sm:w-auto sm:min-w-80 lg:hidden"
        >
          <span className="flex items-center gap-2 text-sm font-semibold">
            <ShoppingBag className="size-4 text-gold-300" />
            {count} item{count > 1 ? 's' : ''} · {money(total, settings.currency_code, settings.locale)}
          </span>
          <span className="text-sm font-bold text-gold-300">View cart →</span>
        </button>
      )}
    </div>
  )
}

export function PublicLayout() {
  const { pathname } = useLocation()
  useLiveContent()
  return (
    <div className={isPreview ? 'flex min-h-dvh flex-col pb-10' : 'flex min-h-dvh flex-col'}>
      <a href="#content" className="sr-only z-50 rounded-full bg-gold-400 px-4 py-2 font-semibold text-forest-950 focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        Skip to content
      </a>
      <Header />
      <m.main id="content" key={pathname} className="flex-1" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.35 }}>
        <Outlet />
      </m.main>
      <Footer />
      {isPreview ? (
        <p className="fixed inset-x-0 bottom-0 z-30 bg-gold-400 px-4 pt-2.5 pb-safe text-center text-xs font-semibold text-forest-950 sm:text-sm">
          Preview only: ordering and booking are switched off.
        </p>
      ) : (
        <>
          <CartDrawer />
          <StructuredData />
        </>
      )}
      <FloatingActions />
      <ScrollRestoration />
    </div>
  )
}
