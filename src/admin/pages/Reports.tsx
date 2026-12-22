import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { useState } from 'react'
import { cx, EmptyState, ErrorState, PageLoader } from '@/components/ui'
import { useSettings } from '@/hooks/useSite'
import { rpc } from '@/lib/api'
import { addDays, formatDate, money, titleCase, todayIn } from '@/lib/format'
import { CATEGORY_LABELS } from '@/lib/labels'
import type { MessageCategory } from '@/lib/types'
import { PageTitle, StatCard } from '../components'
import { downloadCsv } from '../lib'
import { SalesChart } from '../LazySalesChart'
import type { ReportData } from '../types'

type Preset = 'today' | '7d' | '30d' | 'month' | 'last-month' | 'year' | 'custom'
const PRESETS: [Preset, string][] = [
  ['today', 'Today'],
  ['7d', 'Last 7 days'],
  ['30d', 'Last 30 days'],
  ['month', 'This month'],
  ['last-month', 'Last month'],
  ['year', 'Last 12 months'],
  ['custom', 'Custom'],
]

function range(preset: Preset, today: string): [string, string] {
  switch (preset) {
    case 'today':
      return [today, today]
    case '7d':
      return [addDays(today, -6), today]
    case '30d':
      return [addDays(today, -29), today]
    case 'month':
      return [`${today.slice(0, 7)}-01`, today]
    case 'last-month': {
      const end = addDays(`${today.slice(0, 7)}-01`, -1)
      return [`${end.slice(0, 7)}-01`, end]
    }
    case 'year':
      return [addDays(today, -364), today]
    default:
      return [addDays(today, -29), today]
  }
}

const METHOD: Record<string, string> = { cod: 'Cash on delivery', counter: 'At the counter', online: 'Online' }

export default function Reports() {
  const { settings } = useSettings()
  const today = todayIn(settings.timezone)
  const [preset, setPreset] = useState<Preset>('30d')
  const [custom, setCustom] = useState<[string, string]>([addDays(today, -29), today])
  const [from, to] = preset === 'custom' ? custom : range(preset, today)
  const report = useQuery({
    queryKey: ['admin', 'report', from, to],
    queryFn: () => rpc<ReportData>('report_data', { p_from: from, p_to: to }),
    enabled: Boolean(from && to && from <= to),
  })
  const data = report.data
  const fmt = (n: number) => money(n, settings.currency_code, settings.locale)

  function exportCsv() {
    if (!data) return
    downloadCsv(`report-${from}-to-${to}.csv`, [
      ['Season Forever report', `${from} to ${to}`],
      [],
      ['Restaurant revenue', Number(data.restaurant_revenue)],
      ['Room revenue', Number(data.room_revenue)],
      ['Orders', data.orders],
      ['Completed orders', data.completed_orders],
      ['Cancelled orders', data.cancelled_orders],
      ['Average order', Number(data.average_order)],
      ['Room bookings', data.bookings],
      ['Booked nights', data.booked_nights],
      ['Occupancy %', Number(data.occupancy_rate)],
      ['Table reservations', data.reservations],
      ['New customers', data.new_customers],
      ['Enquiries', data.enquiries],
      [],
      ['Day', 'Orders', 'Restaurant', 'Rooms'],
      ...data.daily.map((d) => [d.day, d.orders, Number(d.restaurant), Number(d.rooms)]),
      [],
      ['Dish', 'Quantity', 'Revenue'],
      ...data.top_dishes.map((d) => [d.name, d.quantity, Number(d.revenue)]),
    ])
  }

  return (
    <>
      <PageTitle title="Reports" subtitle={`${formatDate(from)} – ${formatDate(to)}`}>
        <button type="button" className="btn btn-outline" onClick={exportCsv} disabled={!data}>
          <Download className="size-4" /> Export CSV
        </button>
      </PageTitle>
      <div className="scrollbar-none mb-4 flex gap-2 overflow-x-auto" role="group" aria-label="Date range">
        {PRESETS.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={preset === id} onClick={() => setPreset(id)} className={cx('btn btn-sm shrink-0', preset === id ? 'btn-primary' : 'btn-outline')}>
            {label}
          </button>
        ))}
      </div>
      {preset === 'custom' && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <input type="date" className="field w-auto" aria-label="From" value={custom[0]} max={custom[1]} onChange={(e) => setCustom(([, t]) => [e.target.value, t])} />
          <span>to</span>
          <input type="date" className="field w-auto" aria-label="To" value={custom[1]} min={custom[0]} max={today} onChange={(e) => setCustom(([f]) => [f, e.target.value])} />
        </div>
      )}
      {report.error ? (
        <ErrorState error={report.error} retry={() => void report.refetch()} />
      ) : !data ? (
        <PageLoader />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Total revenue" value={fmt(Number(data.restaurant_revenue) + Number(data.room_revenue))} />
            <StatCard label="Restaurant" value={fmt(data.restaurant_revenue)} hint={`${data.completed_orders} of ${data.orders} orders completed`} />
            <StatCard label="Rooms" value={fmt(data.room_revenue)} hint={`${data.booked_nights} room nights · ${Number(data.occupancy_rate)}% occupancy`} />
            <StatCard label="Average order" value={fmt(data.average_order)} hint={`${data.cancelled_orders} cancelled`} />
            <StatCard label="Room bookings" value={data.bookings} hint={`${data.confirmed_bookings} confirmed`} />
            <StatCard label="Table reservations" value={data.reservations} />
            <StatCard label="New customers" value={data.new_customers} />
            <StatCard label="Enquiries" value={data.enquiries} />
          </div>
          <section className="card p-4 sm:p-6">
            <h2 className="mb-3 text-2xl">Daily revenue</h2>
            <SalesChart data={data.daily} currency={settings.currency_code} />
          </section>
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="card p-4 sm:p-6">
              <h2 className="text-2xl">Best-selling dishes</h2>
              {data.top_dishes.length === 0 ? (
                <EmptyState title="No sales yet" />
              ) : (
                <ol className="mt-3 divide-y divide-cream-300 text-sm">
                  {data.top_dishes.map((d, i) => (
                    <li key={d.name} className="flex justify-between gap-3 py-2">
                      <span>
                        <span className="mr-2 text-ink-400">{i + 1}.</span>
                        {d.name}
                      </span>
                      <span className="shrink-0">
                        <strong>{d.quantity}</strong> sold · {fmt(d.revenue)}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
            <section className="card space-y-5 p-4 sm:p-6">
              <Breakdown title="Order type" rows={data.order_types.map((t) => [titleCase(t.type), t.count])} />
              <Breakdown title="How orders were paid" rows={data.payment_methods.map((p) => [`${METHOD[p.method] ?? p.method} (${fmt(p.total)})`, p.count])} />
              <Breakdown title="Booking outcomes" rows={data.booking_statuses.map((s) => [titleCase(s.status), s.count])} />
              <Breakdown title="Enquiries by type" rows={data.enquiries_by_category.map((c) => [CATEGORY_LABELS[c.category as MessageCategory] ?? c.category, c.count])} />
            </section>
          </div>
          <p className="text-xs text-ink-500">
            Restaurant revenue counts completed or paid orders by the day they were placed. Room revenue spreads each confirmed stay across its nights.
          </p>
        </div>
      )}
    </>
  )
}

function Breakdown({ title, rows }: { title: string; rows: [string, number][] }) {
  const total = rows.reduce((n, [, c]) => n + c, 0)
  return (
    <div>
      <h3 className="text-lg">{title}</h3>
      {total === 0 ? (
        <p className="text-sm text-ink-500">No data.</p>
      ) : (
        <ul className="mt-2 space-y-2 text-sm">
          {rows.map(([label, count]) => (
            <li key={label}>
              <div className="flex justify-between gap-2">
                <span>{label}</span>
                <span className="font-semibold">{count}</span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-cream-200">
                <div className="h-full rounded-full bg-forest-700" style={{ width: `${(count / total) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
