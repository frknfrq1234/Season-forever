import { CircleCheck, Clock, Mail, MapPin, Phone, Send } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { useSearchParams } from 'react-router'
import { addressLines } from '@/components/layout/Footer'
import { PageHeader, usePageMeta } from '@/components/shared'
import { WhatsAppIcon } from '@/components/shared/icons'
import { Field, FormError, Honeypot, Spinner } from '@/components/ui'
import { ContactButtons } from '@/components/shared/ContactButtons'
import { useSettings } from '@/hooks/useSite'
import { friendlyError, rpc } from '@/lib/api'
import { hoursSummary } from '@/lib/hours'
import { CATEGORY_LABELS } from '@/lib/labels'
import { safeUrl, telLink, whatsappLink } from '@/lib/links'
import { isPreview } from '@/lib/preview'
import { guestDetails, rememberGuest } from '@/lib/store'
import type { MessageCategory } from '@/lib/types'

export default function Contact() {
  usePageMeta('Contact us', isPreview ? 'How to reach us.' : 'Call, WhatsApp or send us a message about the restaurant, rooms or events.')
  const { settings } = useSettings()
  const [params] = useSearchParams()
  const initialCategory = (params.get('category') ?? 'general') as MessageCategory
  const about = params.get('about')
  const [form, setForm] = useState(() => {
    const g = guestDetails()
    return {
      name: g.name,
      phone: g.phone,
      email: g.email,
      category: initialCategory in CATEGORY_LABELS ? initialCategory : ('general' as MessageCategory),
      message: about ? `I would like to know more about ${about}. ` : '',
      website: '',
    }
  })
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const mapUrl = safeUrl(settings.map_url)

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }))

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (!form.phone.trim() && !form.email.trim()) return setError('Please leave a phone number or email so we can reply.')
    setBusy(true)
    try {
      await rpc('send_message', { p: form })
      rememberGuest({ name: form.name, phone: form.phone, email: form.email })
      setSent(true)
      setForm((f) => ({ ...f, message: '' }))
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  const channels = [
    settings.whatsapp && { label: 'WhatsApp for food orders', text: 'Hello, I would like to order.' },
    settings.whatsapp && { label: 'WhatsApp about rooms', text: 'Hello, I would like to ask about a room.' },
    settings.whatsapp && { label: 'WhatsApp for reservations', text: 'Hello, I would like to reserve a table.' },
    settings.whatsapp && { label: 'WhatsApp support', text: 'Hello, I need help.' },
  ].filter(Boolean) as { label: string; text: string }[]

  return (
    <>
      <PageHeader eyebrow="Say hello" title="Contact us" image="/images/celebration.webp">
        Questions about food, rooms, group bookings or events — we are happy to help.
      </PageHeader>
      <div className="container-page grid items-start gap-8 py-10 lg:grid-cols-[1fr_24rem]">
        <section className="card p-5 sm:p-8">
          {isPreview ? (
            <div className="py-8 text-center">
              <h2 className="text-3xl">Get in touch</h2>
              <p className="mt-2 text-sm text-ink-500">
                {settings.phone || settings.whatsapp
                  ? 'Call or message us to order food, reserve a table or book a room.'
                  : 'Our phone and WhatsApp numbers will be added here soon.'}
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <ContactButtons message="I have a question." fallback={false} />
              </div>
            </div>
          ) : sent ? (
            <div className="py-8 text-center">
              <CircleCheck className="mx-auto size-10 text-veg" />
              <h2 className="mt-3 text-3xl">Message sent</h2>
              <p className="mt-2 text-sm text-ink-500">Thank you, {form.name}. Our team will get back to you soon.</p>
              <button type="button" className="btn btn-outline mt-5" onClick={() => setSent(false)}>
                Send another message
              </button>
            </div>
          ) : (
            <form onSubmit={submit} className="relative grid gap-4 sm:grid-cols-2">
              <h2 className="text-3xl sm:col-span-2">Send an enquiry</h2>
              <Field label="Name">
                <input className="field" required minLength={2} maxLength={80} autoComplete="name" value={form.name} onChange={set('name')} />
              </Field>
              <Field label="Phone">
                <input className="field" type="tel" inputMode="tel" autoComplete="tel" maxLength={20} value={form.phone} onChange={set('phone')} />
              </Field>
              <Field label="Email">
                <input className="field" type="email" autoComplete="email" maxLength={160} value={form.email} onChange={set('email')} />
              </Field>
              <Field label="About">
                <select className="field" value={form.category} onChange={set('category')}>
                  {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Message" className="sm:col-span-2">
                <textarea className="field" required rows={5} minLength={5} maxLength={4000} value={form.message} onChange={set('message')} />
              </Field>
              <Honeypot value={form.website} onChange={(v) => setForm((f) => ({ ...f, website: v }))} />
              <div className="sm:col-span-2">
                <FormError message={error} />
                <button type="submit" className="btn btn-primary btn-lg mt-3 w-full sm:w-auto" disabled={busy}>
                  {busy ? <Spinner className="size-4" /> : <Send className="size-4" />} Send message
                </button>
              </div>
            </form>
          )}
        </section>
        <aside className="space-y-4">
          <div className="card space-y-4 p-5 text-sm">
            <p className="flex gap-3">
              <MapPin className="size-5 shrink-0 text-gold-600" />
              <span>
                {addressLines(settings)}
                {mapUrl && (
                  <a href={mapUrl} target="_blank" rel="noreferrer" className="mt-1 block font-semibold text-gold-700 hover:underline">
                    Get directions
                  </a>
                )}
              </span>
            </p>
            {settings.phone && (
              <p className="flex gap-3">
                <Phone className="size-5 shrink-0 text-gold-600" />
                <a href={telLink(settings.phone, settings.phone_country_code)} className="font-semibold text-forest-900">
                  {settings.phone}
                </a>
              </p>
            )}
            {settings.email && (
              <p className="flex gap-3">
                <Mail className="size-5 shrink-0 text-gold-600" />
                <a href={`mailto:${settings.email}`} className="font-semibold break-all text-forest-900">
                  {settings.email}
                </a>
              </p>
            )}
            {settings.weekly_hours && (
              <div className="flex gap-3">
                <Clock className="size-5 shrink-0 text-gold-600" />
                <dl className="flex-1 space-y-1">
                  {hoursSummary(settings.weekly_hours).map((h) => (
                    <div key={h.days} className="flex justify-between gap-2">
                      <dt className="text-ink-500">{h.days}</dt>
                      <dd className="text-right font-semibold">{h.text}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </div>
          {channels.length > 0 && (
            <div className="grid gap-2">
              {channels.map((c) => (
                <a key={c.label} className="btn btn-outline justify-start" target="_blank" rel="noreferrer" href={whatsappLink(settings.whatsapp, c.text, settings.phone_country_code)}>
                  <WhatsAppIcon className="size-4 text-[#1fa855]" /> {c.label}
                </a>
              ))}
            </div>
          )}
        </aside>
      </div>
    </>
  )
}
