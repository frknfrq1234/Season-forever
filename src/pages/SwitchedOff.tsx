import { Link } from 'react-router'
import { Emblem, usePageMeta } from '@/components/shared'

/** Stands in for ordering, booking and staff pages in the display-only preview. */
export default function SwitchedOff() {
  usePageMeta('Switched off in this preview')
  return (
    <div className="flex min-h-[80vh] flex-col items-center justify-center gap-4 bg-forest-900 px-6 text-center text-cream-100">
      <Emblem className="size-20 text-gold-400" />
      <h1 className="text-4xl text-cream-50 sm:text-5xl">Switched off in this preview</h1>
      <p className="max-w-md text-sm text-cream-200/80">
        This is a display-only copy of the website. Ordering, booking, enquiries and staff sign-in work only on the full version.
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link to="/" className="btn btn-gold">
          Go home
        </Link>
        <Link to="/menu" className="btn btn-outline-light">
          View menu
        </Link>
      </div>
    </div>
  )
}
