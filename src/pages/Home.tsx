import { ArrowRight, Armchair, BedDouble, Clock, MapPin, PartyPopper, Phone, Quote, ShoppingBag, UtensilsCrossed } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as m from 'motion/react-m'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { addressLines } from '@/components/layout/Footer'
import { CardSkeletons, DishCard, Reveal, RoomCard, SectionHeading, SmartImage, usePageMeta } from '@/components/shared'
import { WhatsAppIcon } from '@/components/shared/icons'
import { cx, Stars } from '@/components/ui'
import { ContactButtons } from '@/components/shared/ContactButtons'
import { useGallery, useMenu, useOffers, useReviews, useRooms, useSettings } from '@/hooks/useSite'
import { formatDate } from '@/lib/format'
import { openStatus } from '@/lib/hours'
import { safeUrl, telLink, whatsappLink } from '@/lib/links'
import { asset, isPreview } from '@/lib/preview'

function Hero() {
  const { settings } = useSettings()
  const images = settings.hero_images.length ? settings.hero_images : ['/images/hero-dining.webp']
  const [index, setIndex] = useState(0)
  const status = openStatus(settings.weekly_hours, settings.timezone)

  useEffect(() => {
    if (images.length < 2) return
    const timer = setInterval(() => setIndex((i) => (i + 1) % images.length), 6500)
    return () => clearInterval(timer)
  }, [images.length])
  const current = images[index % images.length]

  return (
    <section className="relative isolate flex min-h-[max(640px,100svh)] items-end overflow-hidden bg-forest-950">
      <AnimatePresence initial={false}>
        <m.div
          key={current}
          className="absolute inset-0 -z-20"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 1.4 }}
        >
          <img src={asset(current)} alt="" className="size-full animate-[kenburns_9s_ease-out_forwards] object-cover" fetchPriority="high" />
        </m.div>
      </AnimatePresence>
      <div className="absolute inset-0 -z-10 bg-linear-to-t from-forest-950 via-forest-950/45 to-forest-950/25" />
      <div className="absolute inset-0 -z-10 bg-linear-to-r from-forest-950/70 to-transparent" />

      <div className="container-page pt-32 pb-28 sm:pb-24">
        <m.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }} className="max-w-3xl">
          <p className="eyebrow mb-4 text-gold-300">
            Restaurant & rooms · {settings.city}
          </p>
          <h1 className="text-[2.9rem] leading-[1.04] text-cream-50 sm:text-7xl lg:text-[5.25rem]">{settings.hero_title}</h1>
          {settings.hero_subtitle && <p className="mt-5 max-w-xl text-base leading-relaxed text-cream-100/90 sm:text-lg">{settings.hero_subtitle}</p>}
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Link to="/menu" className="btn btn-gold btn-lg">
              <ShoppingBag className="size-4" /> {isPreview ? 'View menu' : 'Order food'}
            </Link>
            {!isPreview && (
              <Link to="/reserve" className="btn btn-outline-light btn-lg">
                <Armchair className="size-4" /> Book a table
              </Link>
            )}
            <Link to="/rooms" className="btn btn-outline-light btn-lg">
              <BedDouble className="size-4" /> {isPreview ? 'See rooms' : 'Book a room'}
            </Link>
          </div>
          {status && (
            <p className="mt-6 inline-flex items-center gap-2 rounded-full bg-cream-50/10 px-4 py-2 text-sm font-semibold text-cream-50 backdrop-blur">
              <span className={cx('size-2 rounded-full', status.open ? 'bg-emerald-400' : 'bg-amber-400')} aria-hidden />
              {status.label}
            </p>
          )}
        </m.div>
        {images.length > 1 && (
          <div className="mt-10 flex gap-2" role="tablist" aria-label="Photos">
            {images.map((src, i) => (
              <button
                key={src}
                type="button"
                role="tab"
                aria-selected={i === index % images.length}
                aria-label={`Show photo ${i + 1}`}
                onClick={() => setIndex(i)}
                className={cx('h-1.5 cursor-pointer rounded-full transition-all', i === index % images.length ? 'w-10 bg-gold-300' : 'w-5 bg-cream-50/40')}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

function About() {
  const { settings } = useSettings()
  const points = [
    { icon: UtensilsCrossed, title: 'Cooked the slow way', text: 'Regional classics and North Indian favourites, made to order.' },
    { icon: ShoppingBag, title: 'Order online', text: 'Takeaway or delivery, with live order tracking on your phone.' },
    { icon: BedDouble, title: 'Stay with us', text: isPreview ? 'Comfortable rooms for your stay.' : 'Request your room online and get confirmation from our team.' },
  ].filter((p) => !isPreview || p.icon !== ShoppingBag)
  return (
    <section className="container-page grid items-center gap-12 py-20 lg:grid-cols-2 lg:py-28">
      <Reveal>
        <div className="relative">
          <SmartImage src={settings.about_image_url} alt="" className="aspect-4/5 w-full rounded-[2rem] shadow-lift sm:aspect-5/4 lg:aspect-4/5" />
          <div className="absolute -right-3 -bottom-6 hidden rounded-2xl bg-forest-900 px-6 py-5 text-cream-50 shadow-lift sm:block">
            <p className="font-display text-3xl text-gold-300">{settings.city}</p>
            <p className="text-xs tracking-widest uppercase">{settings.region}</p>
          </div>
        </div>
      </Reveal>
      <Reveal delay={0.1}>
        <p className="eyebrow mb-3">Welcome to {settings.restaurant_name}</p>
        <h2 className="text-4xl leading-tight sm:text-5xl">{settings.about_title}</h2>
        <p className="mt-5 leading-relaxed whitespace-pre-line text-ink-500">{settings.about_body}</p>
        <ul className="mt-8 space-y-5">
          {points.map((p) => (
            <li key={p.title} className="flex gap-4">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-forest-800 text-gold-300">
                <p.icon className="size-5" />
              </span>
              <span>
                <span className="block font-display text-xl text-forest-900">{p.title}</span>
                <span className="text-sm text-ink-500">{p.text}</span>
              </span>
            </li>
          ))}
        </ul>
      </Reveal>
    </section>
  )
}

function Offers() {
  const { data: offers } = useOffers()
  const visible = offers?.filter((o) => o.show_on_home) ?? []
  if (!visible.length) return null
  return (
    <section className="bg-cream-200/60 py-20">
      <div className="container-page">
        <SectionHeading eyebrow="This season" title="Special offers" />
        <div className={cx('mt-10 grid gap-6', visible.length > 1 && 'md:grid-cols-2')}>
          {visible.slice(0, 4).map((o, i) => (
            <Reveal key={o.id} delay={i * 0.08}>
              <Link
                to={o.scope === 'rooms' || o.scope === 'room' ? '/rooms' : o.scope === 'banner' ? '/contact?category=event' : '/menu'}
                className="group relative flex min-h-64 items-end overflow-hidden rounded-3xl shadow-soft"
              >
                <SmartImage src={o.image_url} alt="" className="absolute inset-0 size-full transition duration-700 group-hover:scale-105" />
                <div className="absolute inset-0 bg-linear-to-t from-forest-950/95 via-forest-950/55 to-transparent" />
                <div className="relative p-6 sm:p-8">
                  {o.badge && <span className="chip mb-3 bg-gold-400 text-forest-950">{o.badge}</span>}
                  <h3 className="text-3xl text-cream-50">{o.title}</h3>
                  <p className="mt-2 max-w-md text-sm text-cream-100/85">{o.description}</p>
                  <p className="mt-3 flex items-center gap-1 text-sm font-semibold text-gold-300">
                    {o.scope === 'banner' ? (isPreview ? 'Contact us' : 'Enquire now') : o.scope === 'rooms' || o.scope === 'room' ? 'See rooms' : isPreview ? 'See menu' : 'Order now'}
                    <ArrowRight className="size-4 transition group-hover:translate-x-1" />
                  </p>
                  {o.ends_on && <p className="mt-2 text-xs text-cream-200/70">Valid until {formatDate(o.ends_on, { day: 'numeric', month: 'long' })}</p>}
                </div>
              </Link>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

function FeaturedDishes() {
  const { data: menu, isLoading } = useMenu()
  const featured = menu?.items.filter((i) => i.is_featured).slice(0, 8) ?? []
  if (!isLoading && !featured.length) return null
  return (
    <section className="container-page py-20 lg:py-24">
      <SectionHeading eyebrow="From our kitchen" title="Guest favourites">
        {isPreview ? 'Freshly cooked in our kitchen.' : 'Freshly cooked and ready for takeaway or delivery.'}
      </SectionHeading>
      <div className="mt-12 grid gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-4">
        {isLoading ? <CardSkeletons count={4} className="h-36 sm:aspect-3/4 sm:h-auto" /> : featured.map((item, i) => (
          <Reveal key={item.id} delay={(i % 4) * 0.07} className="h-full">
            <DishCard item={item} />
          </Reveal>
        ))}
      </div>
      <div className="mt-10 text-center">
        <Link to="/menu" className="btn btn-outline btn-lg">
          View the full menu <ArrowRight className="size-4" />
        </Link>
      </div>
    </section>
  )
}

function Stay() {
  const { settings } = useSettings()
  const { data: rooms, isLoading } = useRooms()
  if (!isLoading && !rooms?.length) return null
  return (
    <section className="bg-forest-900 py-20 lg:py-28">
      <div className="container-page">
        <SectionHeading light eyebrow="Rooms & suites" title={settings.stay_title}>
          {settings.stay_body}
        </SectionHeading>
        <div className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {isLoading ? <CardSkeletons /> : rooms!.slice(0, 3).map((room, i) => (
            <Reveal key={room.id} delay={i * 0.08} className="h-full">
              <RoomCard room={room} />
            </Reveal>
          ))}
        </div>
        <div className="mt-10 text-center">
          <Link to="/rooms" className="btn btn-gold btn-lg">
            {isPreview ? 'See rooms' : 'Check availability'}
          </Link>
        </div>
      </div>
    </section>
  )
}

function Moments() {
  const { data: gallery } = useGallery()
  if (!gallery?.length) return null
  return (
    <section className="py-20">
      <div className="container-page flex flex-wrap items-end justify-between gap-4">
        <SectionHeading align="left" eyebrow="Gallery" title="Moments here" />
        <Link to="/gallery" className="btn btn-outline">
          See all photos <ArrowRight className="size-4" />
        </Link>
      </div>
      <div className="scrollbar-none mt-10 flex snap-x gap-4 overflow-x-auto px-4 sm:px-6 lg:px-8">
        {gallery.slice(0, 8).map((img) => (
          <Link key={img.id} to="/gallery" className="relative w-72 shrink-0 snap-start overflow-hidden rounded-3xl sm:w-96">
            <SmartImage src={img.image_url} alt={img.caption || 'Gallery photo'} className="aspect-4/3 w-full transition duration-700 hover:scale-105" />
          </Link>
        ))}
      </div>
    </section>
  )
}

function Testimonials() {
  const { data } = useReviews(6)
  // Nobody can write one in the preview, so an empty section would only be in the way.
  if (isPreview && !data?.count) return null
  return (
    <section className="bg-cream-200/60 py-20">
      <div className="container-page">
        <SectionHeading eyebrow="Guest reviews" title="What our guests say">
          {data && data.count > 0 ? (
            <span className="inline-flex items-center gap-2">
              <Stars value={data.average} size="size-5" /> <strong className="text-forest-900">{data.average}</strong> from {data.count} review
              {data.count > 1 ? 's' : ''}
            </span>
          ) : (
            'Visited us recently? We would love to hear about it.'
          )}
        </SectionHeading>
        {data && data.reviews.length > 0 && (
          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {data.reviews.slice(0, 3).map((r, i) => (
              <Reveal key={r.id} delay={i * 0.08} className="h-full">
                <figure className="card flex h-full flex-col p-6">
                  <Quote className="size-7 text-gold-500" aria-hidden />
                  <blockquote className="mt-3 flex-1 font-display text-xl leading-relaxed text-forest-900">“{r.comment}”</blockquote>
                  <figcaption className="mt-5 flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{r.customer_name}</span>
                    <Stars value={r.rating} />
                  </figcaption>
                </figure>
              </Reveal>
            ))}
          </div>
        )}
        <div className="mt-8 text-center">
          <Link to="/reviews" className="btn btn-outline">
            {data && data.count > 0 ? 'Read all reviews' : 'Write a review'}
          </Link>
        </div>
      </div>
    </section>
  )
}

function Visit() {
  const { settings } = useSettings()
  const status = openStatus(settings.weekly_hours, settings.timezone)
  const mapUrl = safeUrl(settings.map_url)
  return (
    <section className="container-page py-20">
      <div className="relative overflow-hidden rounded-[2rem] bg-forest-900 px-6 py-12 text-cream-100 sm:px-12 lg:py-16">
        <div className="relative z-10 grid gap-10 lg:grid-cols-2 lg:items-center">
          <div>
            <p className="eyebrow mb-3 text-gold-300">Come and see us</p>
            <h2 className="text-4xl text-cream-50 sm:text-5xl">Planning a gathering?</h2>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-cream-200/85">
              Family lunches, birthdays, group stays and events — tell us what you have in mind and we will take care of the rest.
            </p>
            {isPreview ? (
              <div className="mt-6 flex flex-wrap gap-3">
                <ContactButtons dark message="I would like to plan a gathering." />
              </div>
            ) : (
              <div className="mt-6 flex flex-wrap gap-3">
                <Link to="/contact?category=event" className="btn btn-gold">
                  <PartyPopper className="size-4" /> Event enquiry
                </Link>
                {settings.whatsapp && (
                  <a className="btn btn-outline-light" target="_blank" rel="noreferrer" href={whatsappLink(settings.whatsapp, `Hello ${settings.restaurant_name}, I would like to plan a gathering.`, settings.phone_country_code)}>
                    <WhatsAppIcon className="size-4" /> WhatsApp us
                  </a>
                )}
              </div>
            )}
          </div>
          <ul className="space-y-4 rounded-3xl bg-cream-50/8 p-6 text-sm backdrop-blur">
            <li className="flex gap-3">
              <MapPin className="size-5 shrink-0 text-gold-300" />
              <span>
                {addressLines(settings)}
                {mapUrl && (
                  <a href={mapUrl} target="_blank" rel="noreferrer" className="block font-semibold text-gold-300">
                    Open in Maps
                  </a>
                )}
              </span>
            </li>
            {status && (
              <li className="flex gap-3">
                <Clock className="size-5 shrink-0 text-gold-300" />
                <span>{status.label}</span>
              </li>
            )}
            {settings.phone && (
              <li className="flex gap-3">
                <Phone className="size-5 shrink-0 text-gold-300" />
                <a href={telLink(settings.phone, settings.phone_country_code)}>{settings.phone}</a>
              </li>
            )}
          </ul>
        </div>
      </div>
    </section>
  )
}

export default function Home() {
  usePageMeta()
  return (
    <>
      <Hero />
      <About />
      <FeaturedDishes />
      <Stay />
      <Offers />
      <Moments />
      <Testimonials />
      <Visit />
    </>
  )
}
