import * as m from 'motion/react-m'
import { BedDouble, Flame, Users } from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useSettings } from '@/hooks/useSite'
import { money } from '@/lib/format'
import { asset, isPreview, PREVIEW_DESCRIPTION } from '@/lib/preview'
import { cart, useCartItems } from '@/lib/store'
import type { MenuItem, PublicRoom } from '@/lib/types'
import { cx, QuantityStepper } from '../ui'

export function Emblem({ className = 'size-9' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <circle cx="32" cy="32" r="30" fill="none" stroke="currentColor" strokeWidth="2.5" opacity="0.55" />
      <path
        d="M32 10c8 8 8 17 0 22-8 5-8 14 0 22M17 22c8 1 13 5 15 10 2 5 7 9 15 10M47 22c-8 1-13 5-15 10-2 5-7 9-15 10"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function Logo({ light = false, compact = false }: { light?: boolean; compact?: boolean }) {
  const { settings } = useSettings()
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      {settings.logo_url ? (
        <img src={asset(settings.logo_url)} alt="" className="size-10 shrink-0 rounded-full object-cover" />
      ) : (
        <Emblem className={cx('size-9 shrink-0', light ? 'text-gold-300' : 'text-gold-600')} />
      )}
      <span
        className={cx(
          'truncate font-display font-semibold tracking-wide',
          compact ? 'text-xl' : 'text-[1.35rem] sm:text-2xl',
          light ? 'text-cream-50' : 'text-forest-900',
        )}
      >
        {settings.restaurant_name}
      </span>
    </span>
  )
}

/** Sets the browser title and description for the current page (useful for search engines and sharing). */
export function usePageMeta(title?: string, description?: string) {
  const { settings, loaded } = useSettings()
  useEffect(() => {
    if (!loaded) return
    document.title = title ? `${title} · ${settings.restaurant_name}` : settings.seo_title
    const content = description ?? (isPreview ? PREVIEW_DESCRIPTION : settings.seo_description)
    for (const selector of ['meta[name="description"]', 'meta[property="og:description"]']) {
      document.querySelector(selector)?.setAttribute('content', content)
    }
    document.querySelector('meta[property="og:title"]')?.setAttribute('content', document.title)
  }, [title, description, loaded, settings])
}

export function Reveal({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  return (
    <m.div
      className={className}
      initial={{ opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '0px 0px -60px 0px' }}
      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1], delay }}
    >
      {children}
    </m.div>
  )
}

export function SectionHeading({
  eyebrow,
  title,
  children,
  align = 'center',
  light = false,
}: {
  eyebrow?: string
  title: ReactNode
  children?: ReactNode
  align?: 'center' | 'left'
  light?: boolean
}) {
  return (
    <div className={cx('max-w-2xl', align === 'center' && 'mx-auto text-center')}>
      {eyebrow && <p className={cx('eyebrow mb-3', light && 'text-gold-300')}>{eyebrow}</p>}
      <h2 className={cx('text-4xl leading-tight sm:text-5xl', light && 'text-cream-50')}>{title}</h2>
      {children && <p className={cx('mt-4 text-[15px] leading-relaxed', light ? 'text-cream-200/85' : 'text-ink-500')}>{children}</p>}
    </div>
  )
}

export function PageHeader({ eyebrow, title, children, image }: { eyebrow: string; title: string; children?: ReactNode; image?: string }) {
  return (
    <section className="relative isolate overflow-hidden bg-forest-900 pt-28 pb-12 sm:pt-36 sm:pb-16">
      {image && <img src={asset(image)} alt="" className="absolute inset-0 -z-20 size-full object-cover opacity-35" />}
      <div className="absolute inset-0 -z-10 bg-linear-to-t from-forest-950/90 via-forest-900/60 to-forest-900/80" />
      <div className="container-page">
        <p className="eyebrow mb-3 text-gold-300">{eyebrow}</p>
        <h1 className="text-4xl text-cream-50 sm:text-6xl">{title}</h1>
        {children && <div className="mt-4 max-w-2xl text-[15px] leading-relaxed text-cream-200/85">{children}</div>}
      </div>
    </section>
  )
}

/** Lazy image with a designed placeholder when a photo has not been uploaded (or fails to load). */
export function SmartImage({ src, alt, className, eager = false }: { src: string | null | undefined; alt: string; className?: string; eager?: boolean }) {
  const [failed, setFailed] = useState(false)
  useEffect(() => setFailed(false), [src])
  if (!src || failed) {
    return (
      <div role="img" aria-label={alt} className={cx('flex items-center justify-center bg-linear-to-br from-forest-800 to-forest-950', className)}>
        <Emblem className="size-1/4 max-h-16 min-h-8 text-gold-400/60" />
      </div>
    )
  }
  return (
    <img
      src={asset(src)}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setFailed(true)}
      className={cx('object-cover', className)}
    />
  )
}

export function VegMark({ veg, className }: { veg: boolean; className?: string }) {
  return (
    <span
      className={cx('inline-flex size-4 shrink-0 items-center justify-center rounded-[3px] border-[1.5px]', veg ? 'border-veg' : 'border-nonveg', className)}
      role="img"
      aria-label={veg ? 'Vegetarian' : 'Non-vegetarian'}
      title={veg ? 'Vegetarian' : 'Non-vegetarian'}
    >
      {veg ? (
        <span className="size-2 rounded-full bg-veg" />
      ) : (
        <span className="size-0 border-x-4 border-b-[7px] border-x-transparent border-b-nonveg" />
      )}
    </span>
  )
}

export function Price({ price, finalPrice }: { price: number; finalPrice?: number }) {
  const { settings } = useSettings()
  const discounted = finalPrice !== undefined && Number(finalPrice) < Number(price)
  return (
    <span className="flex items-baseline gap-1.5">
      <span className="text-lg font-bold text-forest-900">{money(discounted ? finalPrice : price, settings.currency_code, settings.locale)}</span>
      {discounted && <span className="text-sm text-ink-400 line-through">{money(price, settings.currency_code, settings.locale)}</span>}
    </span>
  )
}

export function AddToCart({ item }: { item: MenuItem }) {
  const items = useCartItems()
  const inCart = items.find((i) => i.id === item.id)
  if (item.is_sold_out) return <span className="chip bg-cream-200 text-ink-500">Sold out</span>
  if (isPreview) return null
  if (inCart) {
    return <QuantityStepper small value={inCart.quantity} onChange={(q) => cart.setQuantity(item.id, q)} label={item.name} />
  }
  return (
    <button type="button" className="btn btn-primary btn-sm" onClick={() => cart.add(item.id)} aria-label={`Add ${item.name} to cart`}>
      Add +
    </button>
  )
}

/** A compact row on phones (easy to scan), a photo card on larger screens. */
export function DishCard({ item }: { item: MenuItem }) {
  return (
    <article className="card group flex h-full flex-row-reverse overflow-hidden transition duration-300 hover:shadow-lift sm:flex-col sm:hover:-translate-y-1">
      <div
        className={cx(
          'relative m-3 ml-0 aspect-square w-28 shrink-0 self-start overflow-hidden rounded-xl sm:m-0 sm:aspect-4/3 sm:w-full sm:rounded-none',
          !item.image_url && 'max-sm:hidden',
        )}
      >
        <SmartImage src={item.image_url} alt={item.name} className={cx('size-full transition duration-500 group-hover:scale-105', item.is_sold_out && 'grayscale')} />
        {item.offer_badge && <span className="chip absolute top-3 left-3 bg-gold-400 text-forest-950 shadow max-sm:hidden">{item.offer_badge}</span>}
        {item.is_sold_out && <span className="chip absolute top-3 right-3 bg-forest-950/80 text-cream-50 max-sm:hidden">Sold out today</span>}
      </div>
      <div className="flex min-w-0 flex-1 flex-col p-3.5 sm:p-4">
        {item.offer_badge && <span className="chip mb-1.5 self-start bg-gold-200 text-forest-950 sm:hidden">{item.offer_badge}</span>}
        <div className="flex items-start gap-2">
          <VegMark veg={item.is_veg} className="mt-1 sm:mt-1.5" />
          <h3 className="text-xl leading-snug sm:text-[1.35rem]">
            {item.name}
            {item.is_spicy && <Flame className="ml-1.5 inline size-4 align-[-0.1em] text-nonveg" aria-label="Spicy" />}
          </h3>
        </div>
        {item.description && <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-ink-500 sm:mt-1.5 sm:line-clamp-3 sm:text-sm">{item.description}</p>}
        <div className="mt-auto flex items-center justify-between gap-2 pt-3 sm:pt-4">
          <Price price={item.price} finalPrice={item.final_price} />
          <AddToCart item={item} />
        </div>
      </div>
    </article>
  )
}

export function RoomCard({ room, children, query = '' }: { room: PublicRoom; children?: ReactNode; query?: string }) {
  const { settings } = useSettings()
  const unavailable = !room.is_available
  return (
    <article className="card group flex h-full flex-col overflow-hidden transition duration-300 hover:-translate-y-1 hover:shadow-lift">
      <Link to={`/rooms/${room.slug}${query}`} className="relative block aspect-3/2 overflow-hidden" tabIndex={-1} aria-hidden>
        <SmartImage src={room.images[0]} alt={room.name} className="size-full transition duration-700 group-hover:scale-105" />
        {unavailable && <span className="chip absolute top-3 left-3 bg-forest-950/85 text-cream-50">Currently unavailable</span>}
        {room.offer_title && !unavailable && <span className="chip absolute top-3 left-3 bg-gold-400 text-forest-950">{room.offer_title}</span>}
      </Link>
      <div className="flex flex-1 flex-col p-5">
        <h3 className="text-2xl">
          <Link to={`/rooms/${room.slug}${query}`} className="hover:text-forest-700">
            {room.name}
          </Link>
        </h3>
        <p className="mt-1 text-sm leading-relaxed text-ink-500">{room.summary}</p>
        <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ink-700">
          <span className="inline-flex items-center gap-1.5">
            <Users className="size-4 text-gold-600" aria-hidden /> Up to {room.max_guests} guests
          </span>
          {room.bed_type && (
            <span className="inline-flex items-center gap-1.5">
              <BedDouble className="size-4 text-gold-600" aria-hidden /> {room.bed_type}
            </span>
          )}
        </p>
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {room.facilities.slice(0, 4).map((f) => (
            <li key={f} className="chip bg-cream-200/80 font-medium text-ink-700">
              {f}
            </li>
          ))}
          {room.facilities.length > 4 && <li className="chip bg-cream-200/80 font-medium text-ink-500">+{room.facilities.length - 4}</li>}
        </ul>
        {children}
        <div className="mt-auto flex items-end justify-between gap-3 pt-5">
          <p>
            <span className="text-xl font-bold text-forest-900">{money(room.rate ?? room.price_per_night, settings.currency_code, settings.locale)}</span>
            <span className="text-sm text-ink-500"> / night</span>
            {room.rate !== undefined && Number(room.rate) < Number(room.price_per_night) && (
              <span className="ml-1.5 text-sm text-ink-400 line-through">{money(room.price_per_night, settings.currency_code, settings.locale)}</span>
            )}
          </p>
          <Link to={`/rooms/${room.slug}${query}`} className="btn btn-primary btn-sm">
            {isPreview ? 'View room' : 'View & book'}
          </Link>
        </div>
      </div>
    </article>
  )
}

export function CardSkeletons({ count = 3, className = 'aspect-3/4' }: { count?: number; className?: string }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={cx('skeleton rounded-2xl', className)} aria-hidden />
      ))}
    </>
  )
}
