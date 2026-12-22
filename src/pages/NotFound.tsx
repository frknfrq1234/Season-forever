import { Link } from 'react-router'
import { Emblem, usePageMeta } from '@/components/shared'

export default function NotFound() {
  usePageMeta('Page not found')
  return (
    <div className="flex min-h-[80vh] flex-col items-center justify-center gap-4 bg-forest-900 px-6 text-center text-cream-100">
      <Emblem className="size-20 text-gold-400" />
      <h1 className="text-5xl text-cream-50">Page not found</h1>
      <p className="max-w-md text-sm text-cream-200/80">The page you are looking for has moved or never existed.</p>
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
