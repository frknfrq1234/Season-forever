import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Save } from 'lucide-react'
import { type FormEvent, type ReactNode, useState } from 'react'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { ErrorState, Field, FormError, PageLoader, Spinner, Switch } from '@/components/ui'
import { usePaymentSettings } from '@/hooks/useSite'
import { friendlyError, rpc, unwrap } from '@/lib/api'
import { DAY_KEYS, DAY_NAMES } from '@/lib/hours'
import { supabase, supabaseUrl } from '@/lib/supabase'
import type { PaymentSettings, Settings } from '@/lib/types'
import { useRole } from '../auth'
import { Chip, ImageInput, ImagesInput, PageTitle, Tabs } from '../components'
import { saveRow } from '../lib'

type Tab = 'business' | 'website' | 'hours' | 'ordering' | 'rooms' | 'tax' | 'policies' | 'payments'

export default function SettingsPage() {
  const { isOwner } = useRole()
  const [params, setParams] = useSearchParams()
  const tab = (params.get('tab') as Tab) || 'business'
  const tabs: { id: Tab; label: string }[] = [
    { id: 'business', label: 'Business' },
    { id: 'website', label: 'Website' },
    { id: 'hours', label: 'Opening hours' },
    { id: 'ordering', label: 'Ordering' },
    { id: 'rooms', label: 'Rooms' },
    { id: 'tax', label: 'Tax & currency' },
    { id: 'policies', label: 'Policies' },
    ...(isOwner ? [{ id: 'payments' as const, label: 'Payments' }] : []),
  ]
  const settings = useQuery({
    queryKey: ['admin', 'business_settings'],
    queryFn: () => unwrap<Settings>(supabase.from('business_settings').select('*').eq('id', 1).single()),
  })

  return (
    <>
      <PageTitle title="Settings" />
      <Tabs tabs={tabs} value={tab} onChange={(t) => setParams({ tab: t }, { replace: true })} />
      {tab === 'payments' && isOwner && <Payments />}
      {settings.error ? (
        tab !== 'payments' && <ErrorState error={settings.error} retry={() => void settings.refetch()} />
      ) : !settings.data ? (
        tab !== 'payments' && <PageLoader />
      ) : (
        // Stays mounted while you switch tabs, so unsaved edits are not lost.
        <div hidden={tab === 'payments'}>
          <BusinessForm key={settings.data.updated_at} settings={settings.data} tab={tab} />
        </div>
      )}
    </>
  )
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-cream-300 bg-white px-4 py-3">
      <div>
        <p className="text-sm font-semibold text-forest-900">{label}</p>
        {hint && <p className="text-xs text-ink-500">{hint}</p>}
      </div>
      <Switch checked={checked} label={label} onChange={onChange} />
    </div>
  )
}

function Card({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <section className="card p-5 sm:p-6">
      {title && <h2 className="mb-4 text-2xl">{title}</h2>}
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  )
}

function BusinessForm({ settings, tab }: { settings: Settings; tab: Tab }) {
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState(settings)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const changed = (Object.keys(draft) as (keyof Settings)[]).filter((k) => JSON.stringify(draft[k]) !== JSON.stringify(settings[k]))

  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => setDraft((d) => ({ ...d, [key]: value }))
  const text = (key: keyof Settings, label: string, props: React.InputHTMLAttributes<HTMLInputElement> & { hint?: string; wide?: boolean } = {}) => {
    const { hint, wide, ...rest } = props
    return (
      <Field label={label} hint={hint} className={wide ? 'sm:col-span-2' : undefined}>
        <input className="field" value={(draft[key] as string | null) ?? ''} onChange={(e) => set(key, e.target.value as never)} {...rest} />
      </Field>
    )
  }
  const area = (key: keyof Settings, label: string, rows = 3, hint?: string) => (
    <Field label={label} hint={hint} className="sm:col-span-2">
      <textarea className="field" rows={rows} value={(draft[key] as string) ?? ''} onChange={(e) => set(key, e.target.value as never)} />
    </Field>
  )
  const number = (key: keyof Settings, label: string, props: React.InputHTMLAttributes<HTMLInputElement> & { hint?: string; optional?: boolean } = {}) => {
    const { hint, optional, ...rest } = props
    return (
      <Field label={label} hint={hint}>
        <input
          className="field"
          type="number"
          min={0}
          required={!optional}
          value={(draft[key] as number | null) ?? ''}
          onChange={(e) => set(key, (e.target.value === '' ? (optional ? null : 0) : Number(e.target.value)) as never)}
          {...rest}
        />
      </Field>
    )
  }
  const toggle = (key: keyof Settings, label: string, hint?: string) => (
    <Toggle label={label} hint={hint} checked={Boolean(draft[key])} onChange={(v) => set(key, v as never)} />
  )

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!changed.length) return
    setError('')
    if (draft.currency_code && !/^[A-Z]{3}$/.test(draft.currency_code)) return setError('Currency must be a three-letter code such as INR.')
    if (!/^[0-9]{1,4}$/.test(draft.phone_country_code)) return setError('Country code should be digits only, e.g. 91.')
    try {
      new Intl.DateTimeFormat('en-IN', { timeZone: draft.timezone })
    } catch {
      return setError('Unknown time zone. Use a name like Asia/Kolkata.')
    }
    setBusy(true)
    try {
      await saveRow('business_settings', Object.fromEntries(changed.map((k) => [k, draft[k]])), 1)
      await queryClient.invalidateQueries({ queryKey: ['admin'] })
      await queryClient.invalidateQueries({ queryKey: ['settings'] })
      toast.success('Settings saved. The website updates within seconds.')
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={save} className="space-y-5">
      {tab === 'business' && (
        <>
          <Card title="Name and logo">
            {text('restaurant_name', 'Business name', { required: true, maxLength: 120 })}
            {text('tagline', 'Tagline', { maxLength: 160 })}
            <div className="sm:col-span-2">
              <ImageInput label="Logo (optional, square works best)" folder="brand" value={draft.logo_url} onChange={(url) => set('logo_url', url)} />
            </div>
          </Card>
          <Card title="Contact">
            {text('phone', 'Phone', { type: 'tel', placeholder: '98765 43210' })}
            {text('whatsapp', 'WhatsApp number', { type: 'tel', hint: 'Orders and enquiries are sent to this number.' })}
            {text('phone_country_code', 'Country code', { inputMode: 'numeric', hint: 'Added to 10-digit numbers.' })}
            {text('email', 'Email', { type: 'email' })}
            {text('address', 'Street address', { wide: true })}
            {text('city', 'City')}
            {text('region', 'State / region')}
            {text('postal_code', 'PIN / postal code')}
            {text('country', 'Country')}
            {text('map_url', 'Google Maps link', { wide: true, hint: 'Open Google Maps, search your business, tap Share → Copy link.' })}
            {text('gstin', 'GSTIN (printed on receipts)')}
          </Card>
          <Card title="Social media">
            {(['instagram', 'facebook', 'youtube', 'x', 'google', 'tripadvisor'] as const).map((key) => (
              <Field key={key} label={key === 'x' ? 'X (Twitter)' : key === 'google' ? 'Google reviews link' : key[0].toUpperCase() + key.slice(1)}>
                <input className="field" type="url" placeholder="https://" value={draft.social?.[key] ?? ''} onChange={(e) => set('social', { ...draft.social, [key]: e.target.value || undefined })} />
              </Field>
            ))}
          </Card>
        </>
      )}
      {tab === 'website' && (
        <>
          <Card title="Home page banner">
            {text('hero_title', 'Headline', { wide: true, required: true, maxLength: 120 })}
            {area('hero_subtitle', 'Sub-headline', 2)}
            <div className="sm:col-span-2">
              <ImagesInput label="Banner photos (they rotate)" folder="site" value={draft.hero_images} onChange={(v) => set('hero_images', v)} />
            </div>
          </Card>
          <Card title="About us">
            {text('about_title', 'Heading', { wide: true })}
            {area('about_body', 'Text', 4)}
            <div className="sm:col-span-2">
              <ImageInput label="Photo" folder="site" value={draft.about_image_url} onChange={(v) => set('about_image_url', v)} />
            </div>
          </Card>
          <Card title="Rooms section">
            {text('stay_title', 'Heading', { wide: true })}
            {area('stay_body', 'Text', 3)}
            <div className="sm:col-span-2">
              <ImageInput label="Photo" folder="site" value={draft.stay_image_url} onChange={(v) => set('stay_image_url', v)} />
            </div>
          </Card>
          <Card title="Search engines & sharing">
            {text('seo_title', 'Page title', { wide: true, maxLength: 70 })}
            {area('seo_description', 'Description', 2, 'About 150 characters work best.')}
          </Card>
        </>
      )}
      {tab === 'hours' && (
        <Card title="Opening hours">
          <div className="space-y-2 sm:col-span-2">
            {DAY_KEYS.map((day) => {
              const value = draft.weekly_hours[day] ?? { open: '11:00', close: '22:00', closed: false }
              const update = (patch: Partial<typeof value>) => set('weekly_hours', { ...draft.weekly_hours, [day]: { ...value, ...patch } })
              return (
                <div key={day} className="flex flex-wrap items-center gap-3 rounded-xl border border-cream-300 bg-white px-3 py-2">
                  <span className="w-24 text-sm font-semibold">{DAY_NAMES[day]}</span>
                  <label className="flex items-center gap-2 text-xs">
                    <Switch checked={!value.closed} label={`${DAY_NAMES[day]} open`} onChange={(open) => update({ closed: !open })} />
                    {value.closed ? 'Closed' : 'Open'}
                  </label>
                  {!value.closed && (
                    <span className="ml-auto flex items-center gap-2">
                      <input type="time" className="field w-32 py-1.5" required value={value.open} onChange={(e) => update({ open: e.target.value })} aria-label={`${DAY_NAMES[day]} opening time`} />
                      <span className="text-sm">to</span>
                      <input type="time" className="field w-32 py-1.5" required value={value.close} onChange={(e) => update({ close: e.target.value })} aria-label={`${DAY_NAMES[day]} closing time`} />
                    </span>
                  )}
                </div>
              )
            })}
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => set('weekly_hours', Object.fromEntries(DAY_KEYS.map((d) => [d, { ...draft.weekly_hours.mon }])) as Settings['weekly_hours'])}
            >
              Copy Monday to every day
            </button>
          </div>
        </Card>
      )}
      {tab === 'ordering' && (
        <>
          <Card title="Online ordering">
            {toggle('accept_online_orders', 'Accept online orders', 'Turn off when the kitchen is overloaded.')}
            {toggle('accept_orders_outside_hours', 'Allow orders outside opening hours')}
            {toggle('delivery_enabled', 'Home delivery')}
            {toggle('takeaway_enabled', 'Takeaway')}
            {number('delivery_charge', 'Delivery charge', { step: '0.01' })}
            {number('free_delivery_above', 'Free delivery above (optional)', { step: '0.01', optional: true })}
            {number('min_delivery_order', 'Minimum order for delivery', { step: '0.01' })}
            {text('delivery_note', 'Delivery note', { hint: 'e.g. “We deliver within 6 km.”', maxLength: 160 })}
          </Card>
          <Card title="Table reservations">{toggle('table_reservations_enabled', 'Accept table reservations online')}</Card>
        </>
      )}
      {tab === 'rooms' && (
        <Card title="Room bookings">
          {toggle('accept_room_bookings', 'Accept room bookings online')}
          <span />
          {text('check_in_time', 'Check-in from', { type: 'time', required: true })}
          {text('check_out_time', 'Check-out by', { type: 'time', required: true })}
          {number('booking_hold_hours', 'Hold unconfirmed requests (hours)', { min: 1, max: 168 })}
          {number('max_advance_days', 'How far ahead guests can book (days)', { min: 1, max: 730 })}
        </Card>
      )}
      {tab === 'tax' && (
        <Card title="Tax & currency">
          {text('tax_label', 'Tax name', { maxLength: 20 })}
          <span />
          {number('food_tax_rate', 'Tax on food (%)', { step: '0.01', max: 100 })}
          {number('room_tax_rate', 'Tax on rooms (%)', { step: '0.01', max: 100 })}
          {toggle('prices_include_tax', 'Menu and room prices already include tax')}
          <span />
          {text('currency_code', 'Currency code', { maxLength: 3 })}
          {text('locale', 'Number format', { hint: 'en-IN shows ₹1,00,000' })}
          {text('timezone', 'Time zone', { wide: true })}
          <p className="text-xs text-ink-500 sm:col-span-2">Ask your accountant for the correct tax rates. They apply to new orders and bookings only.</p>
        </Card>
      )}
      {tab === 'policies' && (
        <Card title="Policies shown on the website">
          <p className="text-sm text-ink-500 sm:col-span-2">These are starter texts. Please review them to match how you actually work.</p>
          {area('privacy_policy', 'Privacy policy', 8, 'Separate paragraphs with a blank line.')}
          {area('terms_policy', 'Terms of service', 8)}
          {area('refund_policy', 'Cancellations & refunds', 8)}
        </Card>
      )}
      <FormError message={error} />
      <div className="sticky bottom-20 z-10 flex items-center justify-end gap-3 lg:bottom-4">
        {changed.length > 0 && <span className="rounded-full bg-gold-200 px-3 py-1 text-xs font-semibold shadow-soft">Unsaved changes</span>}
        <button type="submit" className="btn btn-primary shadow-lift" disabled={busy || changed.length === 0}>
          {busy ? <Spinner className="size-4" /> : <Save className="size-4" />} Save changes
        </button>
      </div>
    </form>
  )
}

function Payments() {
  const payments = usePaymentSettings()
  const secrets = useQuery({
    queryKey: ['admin', 'payment-secrets'],
    queryFn: () => rpc<{ has_key_secret: boolean; has_webhook_secret: boolean }>('payment_secrets_status'),
  })
  if (payments.error || secrets.error) return <ErrorState error={payments.error ?? secrets.error} />
  if (!payments.data || !secrets.data) return <PageLoader />
  return <PaymentsForm key={JSON.stringify([payments.data, secrets.data])} settings={payments.data} status={secrets.data} />
}

function PaymentsForm({ settings, status }: { settings: PaymentSettings; status: { has_key_secret: boolean; has_webhook_secret: boolean } }) {
  const queryClient = useQueryClient()
  const [f, setF] = useState(settings)
  const [keySecret, setKeySecret] = useState('')
  const [webhookSecret, setWebhookSecret] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const webhookUrl = `${supabaseUrl}/functions/v1/razorpay-webhook`
  const toggle = (key: 'cod_enabled' | 'counter_enabled' | 'property_enabled' | 'online_enabled', label: string, hint: string) => (
    <Toggle label={label} hint={hint} checked={f[key]} onChange={(v) => setF((x) => ({ ...x, [key]: v }))} />
  )

  async function save(e: FormEvent) {
    e.preventDefault()
    setError('')
    const keyId = f.razorpay_key_id.trim()
    if (keyId && !/^rzp_(test|live)_[A-Za-z0-9]+$/.test(keyId)) return setError('The Key ID should look like rzp_live_… or rzp_test_….')
    if (f.online_enabled && (!keyId || !(keySecret || status.has_key_secret))) return setError('Add your Razorpay Key ID and Key Secret before turning on online payments.')
    setBusy(true)
    try {
      if (keySecret || webhookSecret) {
        await rpc('set_payment_secrets', { p_key_secret: keySecret || null, p_webhook_secret: webhookSecret || null })
      }
      await saveRow(
        'payment_settings',
        { cod_enabled: f.cod_enabled, counter_enabled: f.counter_enabled, property_enabled: f.property_enabled, online_enabled: f.online_enabled, razorpay_key_id: keyId },
        1,
      )
      await queryClient.invalidateQueries({ queryKey: ['payment-settings'] })
      await queryClient.invalidateQueries({ queryKey: ['admin', 'payment-secrets'] })
      setKeySecret('')
      setWebhookSecret('')
      toast.success('Payment settings saved')
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={save} className="space-y-5">
      <Card title="Ways to pay">
        {toggle('cod_enabled', 'Cash on delivery', 'Food delivery')}
        {toggle('counter_enabled', 'Pay at the restaurant', 'Takeaway')}
        {toggle('property_enabled', 'Pay at the property', 'Room bookings')}
        {toggle('online_enabled', 'Online payments (Razorpay)', 'UPI, cards, netbanking')}
      </Card>
      <Card title="Razorpay account">
        <p className="text-sm text-ink-500 sm:col-span-2">
          In the Razorpay dashboard open Settings → API keys and generate a key. Use a <strong>test</strong> key first. Secrets are stored privately and never shown again.
        </p>
        <Field label="Key ID" hint={f.razorpay_key_id.startsWith('rzp_test_') ? 'Test mode: no real money moves.' : undefined}>
          <input className="field" autoComplete="off" value={f.razorpay_key_id} onChange={(e) => setF((x) => ({ ...x, razorpay_key_id: e.target.value }))} placeholder="rzp_test_…" />
        </Field>
        <Field label={<span className="flex items-center gap-2">Key Secret {status.has_key_secret && <Chip tone="green">Saved</Chip>}</span>}>
          <input className="field" type="password" autoComplete="new-password" value={keySecret} onChange={(e) => setKeySecret(e.target.value)} placeholder={status.has_key_secret ? 'Leave empty to keep' : ''} />
        </Field>
        <div className="sm:col-span-2">
          <p className="field-label">Webhook (recommended)</p>
          <div className="flex gap-2">
            <input className="field text-sm" readOnly value={webhookUrl} aria-label="Webhook URL" onFocus={(e) => e.target.select()} />
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => void navigator.clipboard.writeText(webhookUrl).then(() => toast.success('Copied'))}
            >
              <Copy className="size-4" /> Copy
            </button>
          </div>
          <p className="field-hint">
            Razorpay dashboard → Settings → Webhooks → add this URL with events payment.captured, payment.failed, order.paid and refund.processed. Then enter the same webhook secret below.
          </p>
        </div>
        <Field label={<span className="flex items-center gap-2">Webhook secret {status.has_webhook_secret && <Chip tone="green">Saved</Chip>}</span>}>
          <input className="field" type="password" autoComplete="new-password" value={webhookSecret} onChange={(e) => setWebhookSecret(e.target.value)} placeholder={status.has_webhook_secret ? 'Leave empty to keep' : ''} />
        </Field>
      </Card>
      <FormError message={error} />
      <div className="flex justify-end">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? <Spinner className="size-4" /> : <Save className="size-4" />} Save payment settings
        </button>
      </div>
    </form>
  )
}
