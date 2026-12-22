import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { addDays, asDate } from '@/lib/format'
import { cx } from '../ui'

type Props = {
  today: string
  maxDate: string
  unavailable: Set<string>
  checkIn: string
  checkOut: string
  onChange: (checkIn: string, checkOut: string) => void
}

const monthStart = (ymd: string) => `${ymd.slice(0, 7)}-01`
const addMonths = (ymd: string, n: number) => {
  const d = asDate(ymd)
  d.setUTCMonth(d.getUTCMonth() + n, 1)
  return d.toISOString().slice(0, 10)
}

/** Range calendar: fully booked nights are struck through; the departure day may be a booked night. */
export function AvailabilityCalendar({ today, maxDate, unavailable, checkIn, checkOut, onChange }: Props) {
  const [month, setMonth] = useState(() => monthStart(checkIn || today))

  const nightsFree = (from: string, to: string) => {
    for (let d = from; d < to; d = addDays(d, 1)) if (unavailable.has(d)) return false
    return true
  }
  const choosingCheckOut = Boolean(checkIn && !checkOut)

  function pick(day: string) {
    if (choosingCheckOut && day > checkIn && nightsFree(checkIn, day)) onChange(checkIn, day)
    else if (!unavailable.has(day) && day < maxDate) onChange(day, '')
  }

  const renderMonth = (first: string, className?: string) => {
    const d = asDate(first)
    const days = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
    const offset = (d.getUTCDay() + 6) % 7
    return (
      <div className={className}>
        <p className="mb-2 text-center font-display text-xl text-forest-900">
          {d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })}
        </p>
        <div className="grid grid-cols-7 text-center text-[11px] font-bold text-ink-400 uppercase">
          {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((w) => (
            <span key={w} className="py-1">
              {w}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-y-1 text-center text-sm">
          {Array.from({ length: offset }, (_, i) => (
            <span key={`x${i}`} />
          ))}
          {Array.from({ length: days }, (_, i) => {
            const day = `${first.slice(0, 8)}${String(i + 1).padStart(2, '0')}`
            const past = day < today || day > maxDate
            const booked = unavailable.has(day)
            const canDepart = choosingCheckOut && day > checkIn && nightsFree(checkIn, day)
            const disabled = past || (booked && !canDepart)
            const isStart = day === checkIn
            const isEnd = day === checkOut
            const inRange = checkIn && checkOut && day > checkIn && day < checkOut
            return (
              <button
                key={day}
                type="button"
                disabled={disabled}
                onClick={() => pick(day)}
                aria-pressed={isStart || isEnd}
                aria-label={`${day}${booked ? ', booked' : ''}`}
                className={cx(
                  'mx-auto flex size-9 cursor-pointer items-center justify-center rounded-full font-semibold transition disabled:cursor-default',
                  (isStart || isEnd) && 'bg-forest-800 text-cream-50',
                  inRange && 'bg-gold-200 text-forest-900',
                  !isStart && !isEnd && !inRange && !disabled && 'text-forest-900 hover:bg-gold-200/70',
                  past && 'text-ink-400/50',
                  booked && !past && !isStart && !isEnd && 'text-nonveg/60 line-through',
                )}
              >
                {i + 1}
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  const canBack = month > monthStart(today)
  const canForward = addMonths(month, 1) <= maxDate
  return (
    <div className="@container">
      <div className="flex items-center justify-between">
        <button type="button" className="icon-btn" disabled={!canBack} onClick={() => setMonth(addMonths(month, -1))} aria-label="Previous month">
          <ChevronLeft className="size-5" />
        </button>
        <p className="text-xs font-semibold text-ink-500">{choosingCheckOut ? 'Now choose your check-out date' : 'Choose your check-in date'}</p>
        <button type="button" className="icon-btn" disabled={!canForward} onClick={() => setMonth(addMonths(month, 1))} aria-label="Next month">
          <ChevronRight className="size-5" />
        </button>
      </div>
      <div className="grid gap-6 @lg:grid-cols-2">
        {renderMonth(month)}
        {renderMonth(addMonths(month, 1), 'hidden @lg:block')}
      </div>
      <p className="mt-3 text-xs text-ink-500">
        <span className="line-through">Struck-through</span> dates are fully booked.
      </p>
    </div>
  )
}
