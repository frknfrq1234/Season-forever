import { Link } from 'react-router'
import { Emblem, usePageMeta } from '@/components/shared'
import { ContactButtons } from '@/components/shared/ContactButtons'

/** Stands in for ordering, booking and order-tracking pages where they are not offered online. */
export default function SwitchedOff() {
  usePageMeta('Order or book by contacting us')
  return (
    <div className="flex min-h-[80vh] flex-col items-center justify-center gap-4 bg-forest-900 px-6 text-center text-cream-100">
      <Emblem className="size-20 text-gold-400" />
      <h1 className="text-4xl text-cream-50 sm:text-5xl">Please contact us</h1>
      <p className="max-w-md text-sm text-cream-200/80">Ordering and booking are not available on the website yet. Get in touch and we will help.</p>
      <div className="flex flex-wrap justify-center gap-3">
        <ContactButtons dark message="I would like to order or book." />
        <Link to="/menu" className="btn btn-outline-light">
          View menu
        </Link>
      </div>
    </div>
  )
}
