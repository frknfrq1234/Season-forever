import { Search, UtensilsCrossed } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { CardSkeletons, DishCard, PageHeader, usePageMeta } from '@/components/shared'
import { cx, EmptyState, ErrorState, Switch } from '@/components/ui'
import { useMenu, useSettings } from '@/hooks/useSite'
import { money } from '@/lib/format'
import { openStatus } from '@/lib/hours'
import { isPreview } from '@/lib/preview'

export default function MenuPage() {
  usePageMeta(isPreview ? 'Menu' : 'Menu & online ordering', isPreview ? 'Browse our menu.' : 'Browse our menu and order online for takeaway or delivery.')
  const { data: menu, isLoading, error, refetch } = useMenu()
  const { settings } = useSettings()
  const [vegOnly, setVegOnly] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState('')
  const status = openStatus(settings.weekly_hours, settings.timezone)

  const sections = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (menu?.categories ?? [])
      .map((category) => ({
        category,
        items: (menu?.items ?? []).filter(
          (i) => i.category_id === category.id && (!vegOnly || i.is_veg) && (!q || `${i.name} ${i.description}`.toLowerCase().includes(q)),
        ),
      }))
      .filter((s) => s.items.length > 0)
  }, [menu, vegOnly, query])

  // Highlight the category currently being read.
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
        if (visible) setActive(visible.target.id)
      },
      { rootMargin: '-140px 0px -60% 0px' },
    )
    for (const s of sections) {
      const el = document.getElementById(s.category.slug)
      if (el) observer.observe(el)
    }
    return () => observer.disconnect()
  }, [sections])

  useEffect(() => {
    if (!menu || !window.location.hash) return
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView()
  }, [menu])

  const notice = isPreview
    ? null
    : !settings.accept_online_orders
    ? 'Online ordering is paused at the moment. You can still browse the menu.'
    : status && !status.open && !settings.accept_orders_outside_hours
      ? `We are closed right now (${status.label.replace('Closed · ', '')}). Add dishes to your cart and order when we open.`
      : null

  return (
    <>
      <PageHeader eyebrow={isPreview ? 'Our kitchen' : 'Order online'} title="Our menu" image="/images/hero-feast.webp">
        {!isPreview && settings.delivery_enabled && (
          <p>
            Delivery {Number(settings.delivery_charge) > 0 ? money(settings.delivery_charge, settings.currency_code) : 'free'}
            {settings.free_delivery_above ? ` · free above ${money(settings.free_delivery_above, settings.currency_code)}` : ''}
            {Number(settings.min_delivery_order) > 0 ? ` · minimum ${money(settings.min_delivery_order, settings.currency_code)}` : ''}
            {settings.takeaway_enabled ? ' · Takeaway available' : ''}
          </p>
        )}
        {!isPreview && settings.delivery_note && <p>{settings.delivery_note}</p>}
      </PageHeader>

      <div className="sticky top-16 z-20 border-b border-cream-300 bg-cream-100/95 backdrop-blur">
        <div className="container-page flex flex-col gap-3 py-3 lg:flex-row lg:items-center lg:justify-between">
          <nav aria-label="Menu categories" className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:px-0">
            {sections.map(({ category }) => (
              <a
                key={category.id}
                href={`#${category.slug}`}
                className={cx(
                  'btn btn-sm shrink-0',
                  active === category.slug ? 'btn-primary' : 'border-cream-300 bg-cream-50 text-forest-900 hover:border-forest-800/40',
                )}
              >
                {category.name}
              </a>
            ))}
          </nav>
          <div className="flex shrink-0 items-center gap-4">
            <label className="relative flex-1 lg:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-400" />
              <span className="sr-only">Search dishes</span>
              <input className="field pl-9" type="search" placeholder="Search dishes" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
            <span className="flex items-center gap-2 text-sm font-semibold text-forest-900">
              <Switch checked={vegOnly} onChange={setVegOnly} label="Show vegetarian dishes only" />
              Veg only
            </span>
          </div>
        </div>
      </div>

      <div className="container-page py-10">
        {notice && <p className="mb-8 rounded-2xl border border-gold-400/50 bg-gold-200/40 px-5 py-3 text-sm font-semibold text-gold-700">{notice}</p>}
        {error ? (
          <ErrorState error={error} retry={() => void refetch()} />
        ) : isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
            <CardSkeletons count={8} className="h-36 sm:aspect-3/4 sm:h-auto" />
          </div>
        ) : sections.length === 0 ? (
          <EmptyState icon={<UtensilsCrossed className="size-8" />} title={menu?.items.length ? 'No dishes match' : 'Menu coming soon'}>
            {menu?.items.length ? 'Try a different search or turn off “Veg only”.' : 'We are updating our menu. Please check back shortly.'}
          </EmptyState>
        ) : (
          sections.map(({ category, items }) => (
            <section key={category.id} id={category.slug} className="scroll-mt-44 pb-14 lg:scroll-mt-36">
              <h2 className="text-4xl">{category.name}</h2>
              {category.description && <p className="mt-1 text-sm text-ink-500">{category.description}</p>}
              <div className="mt-6 grid gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
                {items.map((item) => (
                  <DishCard key={item.id} item={item} />
                ))}
              </div>
            </section>
          ))
        )}
        <p className="text-center text-xs text-ink-500">
          {settings.prices_include_tax ? `Prices include ${settings.tax_label}.` : Number(settings.food_tax_rate) > 0 ? `${settings.tax_label} of ${settings.food_tax_rate}% is added at checkout.` : ''}
        </p>
      </div>
    </>
  )
}
