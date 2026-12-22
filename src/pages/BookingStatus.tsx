import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CircleCheck, CircleX, CreditCard, Hourglass, Phone } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { toast } from 'sonner'
import { PageHeader, SmartImage, usePageMeta } from '@/components/shared'
import { WhatsAppIcon } from '@/components/shared/icons'
import { StatusTimeline } from '@/components/shared/StatusTimeline'
import { ConfirmDialog, EmptyState, ErrorState, PageLoader, Spinner } from '@/components/ui'
import { useLiveStatus } from '@/hooks/useLiveStatus'
import { useSettings } from '@/hooks/useSite'
import { friendlyError, rpc } from '@/lib/api'
import { formatDate, formatTime, money, plural } from '@/lib/format'
import { BOOKING_LABELS } from '@/lib/labels'
import { telLink, whatsappLink } from '@/lib/links'
import { payOnline } from '@/lib/razorpay'
import type { BookingStatus as Status, BookingView } from '@/lib/types'

export default function BookingStatus() {
  const { token = '' } = useParams()
  const location = useLocation()
  const queryClient = useQueryClient()
  const { settings } = useSettings()
  const [cancel, setCancel] = useState(false)
  const [paying, setPaying] = useState(false)
  usePageMeta('Your room booking')
  const { data: booking, error, isLoading, refetch } = useQuery({
    queryKey: ['booking', token],
    queryFn: () => rpc<BookingView | null>('get_booking', { p_token: token }),
    refetchInterval: 20_000,
  })
  useLiveStatus(`booking:${token}`, () => void queryClient.invalidateQueries({ queryKey: ['booking', token] }))

  if (isLoading) return <div className="pt-28"><PageLoader /></div>
  if (error) return <div className="container-page pt-28"><ErrorState error={error} retry={() => void refetch()} /></div>
  if (!booking) {
    return (
      <div className="container-page pt-32 pb-16">
        <EmptyState title="Booking not found">
          <Link to="/my" className="btn btn-primary mt-2">
            Find my booking
          </Link>
        </EmptyState>
      </div>
    )
  }

  const ref = `SF-R${booking.booking_no}`
  const fmt = (n: number) => money(n, booking.currency, settings.locale)
  const closed = booking.status === 'cancelled' || booking.status === 'rejected'
  const headline =
    booking.status === 'pending'
      ? 'Request received'
      : booking.status === 'confirmed'
        ? 'Your stay is confirmed'
        : booking.status === 'checked_in'
          ? 'Enjoy your stay'
          : booking.status === 'checked_out'
            ? 'Thank you for staying'
            : booking.status === 'rejected'
              ? 'We could not confirm this request'
              : 'Booking cancelled'
  const message = `Hello ${settings.restaurant_name}, about booking ${ref}: ${booking.room_name}, ${formatDate(booking.check_in)} to ${formatDate(booking.check_out)}, ${plural(booking.adults, 'adult')}${booking.children ? ` and ${plural(booking.children, 'child', 'children')}` : ''}. Name: ${booking.guest_name}.`
  const canPay = booking.online_enabled && booking.payment_status !== 'paid' && ['pending', 'confirmed'].includes(booking.status)

  return (
    <>
      <PageHeader eyebrow={`Booking ${ref}`} title={headline}>
        <p>This page updates by itself when our team responds. Bookmark it to check back later.</p>
      </PageHeader>
      <div className="container-page grid items-start gap-8 py-10 lg:grid-cols-[1fr_24rem]">
        <div className="space-y-6">
          {(location.state as { justBooked?: boolean } | null)?.justBooked && (
            <div className="flex items-start gap-3 rounded-2xl border border-veg/30 bg-veg/8 p-4">
              <CircleCheck className="mt-0.5 size-5 shrink-0 text-veg" />
              <p className="text-sm">
                <strong className="text-forest-900">Thank you, {booking.guest_name}!</strong> We have your request and will confirm it shortly. Your reference is <strong>{ref}</strong>.
              </p>
            </div>
          )}
          <section className="card p-6" aria-live="polite">
            {closed ? (
              <div className="flex gap-3">
                <CircleX className="mt-0.5 size-6 shrink-0 text-nonveg" />
                <div>
                  <p className="text-lg font-bold text-forest-900">{BOOKING_LABELS[booking.status]}</p>
                  {booking.status_note && <p className="mt-1 text-sm text-ink-500">{booking.status_note}</p>}
                  <Link to="/rooms" className="btn btn-primary mt-4">
                    Look for other dates
                  </Link>
                </div>
              </div>
            ) : (
              <>
                {booking.status === 'pending' && (
                  <p className="mb-5 flex items-center gap-2 rounded-xl bg-gold-200/50 px-4 py-3 text-sm font-semibold text-gold-700">
                    <Hourglass className="size-4" /> Waiting for the team to confirm. The room is held for you meanwhile.
                  </p>
                )}
                <StatusTimeline
                  current={booking.status}
                  steps={(['pending', 'confirmed', 'checked_in', 'checked_out'] as Status[]).map((s) => ({
                    key: s,
                    label: s === 'pending' ? 'Request received' : BOOKING_LABELS[s],
                  }))}
                />
                {booking.status_note && <p className="mt-4 text-sm text-ink-500">Note: {booking.status_note}</p>}
              </>
            )}
          </section>
          <div className="flex flex-wrap gap-3">
            {canPay && (
              <button
                type="button"
                className="btn btn-gold"
                disabled={paying}
                onClick={async () => {
                  setPaying(true)
                  try {
                    if ((await payOnline('booking', token)) === 'paid') toast.success('Payment received. Thank you!')
                  } catch (e) {
                    toast.error(friendlyError(e))
                  } finally {
                    setPaying(false)
                    void refetch()
                  }
                }}
              >
                {paying ? <Spinner className="size-4" /> : <CreditCard className="size-4" />} Pay {fmt(booking.total)} online
              </button>
            )}
            {settings.whatsapp && (
              <a className="btn btn-outline" target="_blank" rel="noreferrer" href={whatsappLink(settings.whatsapp, message, settings.phone_country_code)}>
                <WhatsAppIcon className="size-4 text-[#1fa855]" /> WhatsApp about this booking
              </a>
            )}
            {settings.phone && (
              <a className="btn btn-outline" href={telLink(settings.phone, settings.phone_country_code)}>
                <Phone className="size-4" /> Call us
              </a>
            )}
            {booking.status === 'pending' && (
              <button type="button" className="btn btn-danger-outline" onClick={() => setCancel(true)}>
                Cancel request
              </button>
            )}
          </div>
        </div>
        <aside className="card overflow-hidden">
          <SmartImage src={booking.room_image} alt={booking.room_name} className="aspect-16/10 w-full" />
          <div className="p-5">
            <h2 className="text-2xl">
              <Link to={`/rooms/${booking.room_slug}`}>{booking.room_name}</Link>
            </h2>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs font-bold text-ink-400 uppercase">Check-in</dt>
                <dd className="font-semibold text-forest-900">{formatDate(booking.check_in)}</dd>
                <dd className="text-xs text-ink-500">from {formatTime(booking.check_in_time)}</dd>
              </div>
              <div>
                <dt className="text-xs font-bold text-ink-400 uppercase">Check-out</dt>
                <dd className="font-semibold text-forest-900">{formatDate(booking.check_out)}</dd>
                <dd className="text-xs text-ink-500">by {formatTime(booking.check_out_time)}</dd>
              </div>
              <div>
                <dt className="text-xs font-bold text-ink-400 uppercase">Guests</dt>
                <dd>
                  {plural(booking.adults, 'adult')}
                  {booking.children ? `, ${plural(booking.children, 'child', 'children')}` : ''}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-bold text-ink-400 uppercase">Nights</dt>
                <dd>{booking.nights}</dd>
              </div>
            </dl>
            <dl className="mt-4 space-y-1 border-t border-cream-300 pt-3 text-sm">
              {booking.discount > 0 && (
                <div className="flex justify-between text-veg">
                  <dt>{booking.offer_title ?? 'Discount'}</dt>
                  <dd>− {fmt(booking.discount)}</dd>
                </div>
              )}
              {booking.tax > 0 && (
                <div className="flex justify-between">
                  <dt>{booking.tax_label}</dt>
                  <dd>{fmt(booking.tax)}</dd>
                </div>
              )}
              <div className="flex justify-between text-base font-bold text-forest-900">
                <dt>Total</dt>
                <dd>{fmt(booking.total)}</dd>
              </div>
              <p className={booking.payment_status === 'paid' ? 'font-semibold text-veg' : 'text-ink-500'}>
                {booking.payment_status === 'paid' ? 'Paid' : booking.payment_status === 'refunded' ? 'Refunded' : 'Payable at the property'}
              </p>
            </dl>
            {booking.special_requests && <p className="mt-3 text-xs text-ink-500">Requests: {booking.special_requests}</p>}
          </div>
        </aside>
      </div>
      <ConfirmDialog
        open={cancel}
        onClose={() => setCancel(false)}
        title="Cancel this request?"
        message="The held dates will be released."
        confirmLabel="Cancel request"
        danger
        onConfirm={async () => {
          await rpc('cancel_by_guest', { p_kind: 'booking', p_token: token })
          await refetch()
          toast.success('Booking request cancelled.')
        }}
      />
    </>
  )
}
