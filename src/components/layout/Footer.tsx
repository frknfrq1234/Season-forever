import { Clock, Mail, MapPin, Phone } from 'lucide-react'
import { Link } from 'react-router'
import { useSettings } from '@/hooks/useSite'
import { hoursSummary } from '@/lib/hours'
import { safeUrl, telLink, whatsappLink } from '@/lib/links'
import { isPreview } from '@/lib/preview'
import { Logo } from '../shared'
import { SocialIcon, WhatsAppIcon } from '../shared/icons'

export function addressLines(s: { address: string; city: string; region: string; postal_code: string }) {
  return [s.address, [s.city, s.region].filter(Boolean).join(', '), s.postal_code].filter(Boolean).join(' · ')
}

export function Footer() {
  const { settings } = useSettings()
  const socials = Object.entries(settings.social ?? {})
    .map(([name, url]) => [name, safeUrl(url)] as const)
    .filter(([, url]) => url)
  const mapUrl = safeUrl(settings.map_url)

  return (
    <footer className="bg-forest-950 text-cream-200/80">
      <div className="container-page grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <Logo light />
          <p className="mt-4 text-sm leading-relaxed">{settings.tagline}</p>
          {(socials.length > 0 || settings.whatsapp) && (
            <div className="mt-5 flex gap-2">
              {settings.whatsapp && (
                <a className="icon-btn border border-cream-50/15 hover:bg-cream-50/10" href={whatsappLink(settings.whatsapp, '', settings.phone_country_code)} target="_blank" rel="noreferrer" aria-label="WhatsApp">
                  <WhatsAppIcon />
                </a>
              )}
              {socials.map(([name, url]) => (
                <a key={name} className="icon-btn border border-cream-50/15 hover:bg-cream-50/10" href={url!} target="_blank" rel="noreferrer" aria-label={name}>
                  <SocialIcon name={name} />
                </a>
              ))}
            </div>
          )}
        </div>
        <div>
          <p className="eyebrow mb-4 text-gold-300">Explore</p>
          <ul className="space-y-2.5 text-sm">
            {[
              ['/menu', isPreview ? 'Menu' : 'Menu & online order'],
              ['/rooms', 'Rooms & suites'],
              ['/reserve', 'Reserve a table'],
              ['/gallery', 'Gallery'],
              ['/reviews', 'Guest reviews'],
              ['/my', 'Track orders & bookings'],
              ['/contact', isPreview ? 'Contact' : 'Contact & enquiries'],
            ].filter(([to]) => !isPreview || (to !== '/reserve' && to !== '/my')).map(([to, label]) => (
              <li key={to}>
                <Link to={to} className="hover:text-gold-300">
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="eyebrow mb-4 text-gold-300">Visit</p>
          <ul className="space-y-3 text-sm">
            <li className="flex gap-2.5">
              <MapPin className="mt-0.5 size-4 shrink-0 text-gold-400" />
              <span>
                {addressLines(settings)}
                {mapUrl && (
                  <a href={mapUrl} target="_blank" rel="noreferrer" className="mt-1 block font-semibold text-gold-300 hover:underline">
                    Get directions
                  </a>
                )}
              </span>
            </li>
            {settings.phone && (
              <li className="flex gap-2.5">
                <Phone className="mt-0.5 size-4 shrink-0 text-gold-400" />
                <a href={telLink(settings.phone, settings.phone_country_code)} className="hover:text-gold-300">
                  {settings.phone}
                </a>
              </li>
            )}
            {settings.email && (
              <li className="flex gap-2.5">
                <Mail className="mt-0.5 size-4 shrink-0 text-gold-400" />
                <a href={`mailto:${settings.email}`} className="break-all hover:text-gold-300">
                  {settings.email}
                </a>
              </li>
            )}
          </ul>
        </div>
        <div>
          <p className="eyebrow mb-4 text-gold-300">Hours</p>
          {settings.weekly_hours && (
            <ul className="space-y-2 text-sm">
              {hoursSummary(settings.weekly_hours).map((h) => (
                <li key={h.days} className="flex gap-2.5">
                  <Clock className="mt-0.5 size-4 shrink-0 text-gold-400" />
                  <span>
                    <span className="block font-semibold text-cream-100">{h.days}</span>
                    {h.text}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className="border-t border-cream-50/10">
        <div className="container-page flex flex-col gap-3 py-6 text-xs sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} {settings.restaurant_name}
            {settings.gstin ? ` · GSTIN ${settings.gstin}` : ''}
          </p>
          <nav aria-label="Legal" className="flex flex-wrap gap-4">
            <Link to="/policies/privacy" className="hover:text-gold-300">
              Privacy
            </Link>
            <Link to="/policies/terms" className="hover:text-gold-300">
              Terms
            </Link>
            <Link to="/policies/refunds" className="hover:text-gold-300">
              Cancellations & refunds
            </Link>
          </nav>
        </div>
      </div>
    </footer>
  )
}
