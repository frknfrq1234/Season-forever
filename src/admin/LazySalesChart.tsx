import { lazy, Suspense } from 'react'
import type { DailySales } from './types'

// The charting library is large, so it is fetched only when a chart is shown.
const Chart = lazy(() => import('./SalesChart').then((module) => ({ default: module.SalesChart })))

export function SalesChart(props: { data: DailySales[]; currency: string }) {
  return (
    <Suspense fallback={<div className="skeleton h-72 w-full" aria-label="Loading chart" />}>
      <Chart {...props} />
    </Suspense>
  )
}
