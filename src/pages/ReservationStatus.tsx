import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, CircleCheck, Clock, Users } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { toast } from 'sonner'
import { PageHeader, usePageMeta } from '@/components/shared'
import { WhatsAppIcon } from '@/components/shared/icons'
import { ConfirmDialog, cx, EmptyState, ErrorState, PageLoader } from '@/components/ui'
import { useLiveStatus } from '@/hooks/useLiveStatus'
import { useSettings } from '@/hooks/useSite'
import { rpc } from '@/lib/api'
import { formatDate, formatTime } from '@/lib/format'
import { RESERVATION_LABELS } from '@/lib/labels'
import { whatsappLink } from '@/lib/links'
import type { ReservationView } from '@/lib/types'

export default function ReservationStatus() {
  const { token = '' } = useParams()
  const location = useLocation()
  const queryClient = useQueryClient()
  const { settings } = useSettings()
  const [cancel, setCancel] = useState(false)
  usePageMeta('Your table reservation')
  const { data, error, isLoading, refetch } = useQuery({
    queryKey: ['reservation', token],
    queryFn: () => rpc<ReservationView | null>('get_reservation', { p_token: token }),
    refetchInterval: 20_000,
  })
  useLiveStatus(`reservation:${token}`, () => void queryClient.invalidateQueries({ queryKey: ['reservation', token] }))

  if (isLoading) return <div className="pt-28"><PageLoader /></div>
  if (error) return <div className="container-page pt-28"><ErrorState error={error} retry={() => void refetch()} /></div>
  if (!data) {
    return (
      <div className="container-page pt-32 pb-16">
        <EmptyState title="Reservation not found">
          <Link to="/my" className="btn btn-primary mt-2">
            Find my reservation
          </Link>
        </EmptyState>
      </div>
    )
  }
  const ref = `SF-T${data.reservation_no}`
  const good = data.status === 'confirmed' || data.status === 'seated' || data.status === 'completed'
  const bad = data.status === 'declined' || data.status === 'cancelled' || data.status === 'no_show'

  return (
    <>
      <PageHeader eyebrow={`Reservation ${ref}`} title={data.status === 'confirmed' ? 'Your table is booked' : RESERVATION_LABELS[data.status]}>
        <p>This page updates by itself when our team responds.</p>
      </PageHeader>
      <div className="container-page max-w-2xl py-10">
        {(location.state as { justBooked?: boolean } | null)?.justBooked && (
          <div className="mb-6 flex items-start gap-3 rounded-2xl border border-veg/30 bg-veg/8 p-4 text-sm">
            <CircleCheck className="mt-0.5 size-5 shrink-0 text-veg" />
            <p>
              <strong className="text-forest-900">Thank you, {data.name}!</strong> We will confirm your table shortly. Reference: <strong>{ref}</strong>.
            </p>
          </div>
        )}
        <div className="card p-6" aria-live="polite">
          <span className={cx('chip', good ? 'bg-veg/10 text-veg' : bad ? 'bg-nonveg/10 text-nonveg' : 'bg-gold-200 text-gold-700')}>{RESERVATION_LABELS[data.status]}</span>
          <ul className="mt-5 space-y-3">
            <li className="flex items-center gap-3">
              <CalendarDays className="size-5 text-gold-600" /> {formatDate(data.date)}
            </li>
            <li className="flex items-center gap-3">
              <Clock className="size-5 text-gold-600" /> {formatTime(data.time)}
            </li>
            <li className="flex items-center gap-3">
              <Users className="size-5 text-gold-600" /> {data.guests} {data.guests === 1 ? 'guest' : 'guests'}
              {data.occasion && ` · ${data.occasion}`}
            </li>
          </ul>
          {data.notes && <p className="mt-4 text-sm text-ink-500">Your note: {data.notes}</p>}
          {data.status_note && <p className="mt-2 text-sm text-ink-500">From the restaurant: {data.status_note}</p>}
          <div className="mt-6 flex flex-wrap gap-3">
            {settings.whatsapp && (
              <a
                className="btn btn-outline"
                target="_blank"
                rel="noreferrer"
                href={whatsappLink(settings.whatsapp, `Hello ${settings.restaurant_name}, about my table reservation ${ref} on ${formatDate(data.date)} at ${formatTime(data.time)} (${data.name}).`, settings.phone_country_code)}
              >
                <WhatsAppIcon className="size-4 text-[#1fa855]" /> WhatsApp us
              </a>
            )}
            {(data.status === 'pending' || data.status === 'confirmed') && (
              <button type="button" className="btn btn-danger-outline" onClick={() => setCancel(true)}>
                Cancel reservation
              </button>
            )}
            <Link to="/menu" className="btn btn-ghost">
              Browse the menu
            </Link>
          </div>
        </div>
      </div>
      <ConfirmDialog
        open={cancel}
        onClose={() => setCancel(false)}
        title="Cancel this reservation?"
        message="Your table will be released."
        confirmLabel="Cancel reservation"
        danger
        onConfirm={async () => {
          await rpc('cancel_by_guest', { p_kind: 'reservation', p_token: token })
          await refetch()
          toast.success('Reservation cancelled.')
        }}
      />
    </>
  )
}
