import { addDays, asDate, formatTime, todayIn } from './format'
import type { DayKey, WeeklyHours } from './types'

export const DAY_KEYS: DayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
export const DAY_NAMES: Record<DayKey, string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
}

export const dayKeyOf = (ymd: string): DayKey => DAY_KEYS[(asDate(ymd).getUTCDay() + 6) % 7]

const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

function nowMinutesIn(timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date())
  return minutes(parts)
}

export function openStatus(hours: WeeklyHours | undefined, timeZone: string) {
  if (!hours) return null
  const today = todayIn(timeZone)
  const now = nowMinutesIn(timeZone)
  const day = hours[dayKeyOf(today)]
  const yesterday = hours[dayKeyOf(addDays(today, -1))]

  if (yesterday && !yesterday.closed && minutes(yesterday.close) <= minutes(yesterday.open) && now < minutes(yesterday.close)) {
    return { open: true, label: `Open now · closes ${formatTime(yesterday.close)}` }
  }
  if (day && !day.closed) {
    const open = minutes(day.open)
    const close = minutes(day.close)
    if (now >= open && (close <= open || now < close)) return { open: true, label: `Open now · closes ${formatTime(day.close)}` }
    if (now < open) return { open: false, label: `Closed · opens ${formatTime(day.open)} today` }
  }
  for (let i = 1; i <= 7; i++) {
    const next = addDays(today, i)
    const d = hours[dayKeyOf(next)]
    if (d && !d.closed) {
      return { open: false, label: `Closed · opens ${formatTime(d.open)} ${i === 1 ? 'tomorrow' : DAY_NAMES[dayKeyOf(next)]}` }
    }
  }
  return { open: false, label: 'Temporarily closed' }
}

/** Half-hourly arrival slots inside opening hours for a given date (future times only for today). */
export function timeSlots(hours: WeeklyHours | undefined, date: string, timeZone: string) {
  const day = hours?.[dayKeyOf(date)]
  if (!day || day.closed) return []
  const open = minutes(day.open)
  let close = minutes(day.close)
  if (close <= open) close = 24 * 60
  const earliest = date === todayIn(timeZone) ? nowMinutesIn(timeZone) + 30 : 0
  const slots: string[] = []
  for (let t = open; t <= close - 30; t += 30) {
    if (t >= earliest && t < 24 * 60) slots.push(`${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`)
  }
  return slots
}

/** Groups consecutive days that share the same hours, e.g. "Mon – Thu: 11 AM – 10:30 PM". */
export function hoursSummary(hours: WeeklyHours) {
  const groups: { from: DayKey; to: DayKey; text: string }[] = []
  for (const key of DAY_KEYS) {
    const d = hours[key]
    const text = !d || d.closed ? 'Closed' : `${formatTime(d.open)} – ${formatTime(d.close)}`
    const last = groups.at(-1)
    if (last && last.text === text) last.to = key
    else groups.push({ from: key, to: key, text })
  }
  return groups.map((g) => ({
    days: g.from === g.to ? DAY_NAMES[g.from] : `${DAY_NAMES[g.from].slice(0, 3)} – ${DAY_NAMES[g.to].slice(0, 3)}`,
    text: g.text,
  }))
}
