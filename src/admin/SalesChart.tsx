import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatDate, money } from '@/lib/format'
import type { DailySales } from './types'

const compact = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 })

export function SalesChart({ data, currency }: { data: DailySales[]; currency: string }) {
  const rows = data.map((d) => ({ ...d, restaurant: Number(d.restaurant), rooms: Number(d.rooms) }))
  if (rows.every((d) => d.restaurant === 0 && d.rooms === 0)) {
    return <p className="flex h-72 items-center justify-center rounded-xl bg-cream-100 px-6 text-center text-sm text-ink-500">No revenue recorded in this period yet.</p>
  }
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2d5b7" />
          <XAxis dataKey="day" tick={{ fontSize: 11 }} tickFormatter={(d: string) => formatDate(d, { day: 'numeric', month: 'short' })} minTickGap={12} />
          <YAxis tick={{ fontSize: 11 }} tickFormatter={(v: number) => compact.format(v)} width={44} />
          <Tooltip formatter={(value) => money(Number(value), currency)} labelFormatter={(label) => formatDate(String(label))} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="restaurant" name="Restaurant" stackId="sales" fill="#1b4d39" />
          <Bar dataKey="rooms" name="Rooms" stackId="sales" fill="#d6b266" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
