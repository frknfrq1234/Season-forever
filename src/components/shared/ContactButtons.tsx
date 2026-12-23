import { Phone } from 'lucide-react'
import { Link } from 'react-router'
import { useSettings } from '@/hooks/useSite'
import { telLink, whatsappLink } from '@/lib/links'
import { WhatsAppIcon } from './icons'

/**
 * Call and WhatsApp buttons for whichever numbers the owner has saved. Used where ordering or booking
 * is not available online. With no number saved yet, links to the contact page unless `fallback` is off.
 */
export function ContactButtons({ message, dark = false, fallback = true }: { message: string; dark?: boolean; fallback?: boolean }) {
  const { settings } = useSettings()
  const main = dark ? 'btn btn-gold' : 'btn btn-primary'
  const other = dark ? 'btn btn-outline-light' : 'btn btn-outline'
  if (!settings.phone && !settings.whatsapp) {
    return fallback ? (
      <Link to="/contact" className={main}>
        Contact us
      </Link>
    ) : null
  }
  return (
    <>
      {settings.phone && (
        <a href={telLink(settings.phone, settings.phone_country_code)} className={main}>
          <Phone className="size-4" /> Call us
        </a>
      )}
      {settings.whatsapp && (
        <a href={whatsappLink(settings.whatsapp, `Hello ${settings.restaurant_name}, ${message}`, settings.phone_country_code)} target="_blank" rel="noreferrer" className={settings.phone ? other : main}>
          <WhatsAppIcon className="size-4" /> WhatsApp us
        </a>
      )}
    </>
  )
}
