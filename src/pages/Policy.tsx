import { useParams } from 'react-router'
import { PageHeader, usePageMeta } from '@/components/shared'
import { useSettings } from '@/hooks/useSite'
import NotFound from './NotFound'

const PAGES = {
  privacy: ['Privacy policy', 'privacy_policy'],
  terms: ['Terms of service', 'terms_policy'],
  refunds: ['Cancellations & refunds', 'refund_policy'],
} as const

export default function Policy() {
  const { slug = '' } = useParams()
  const { settings } = useSettings()
  const page = PAGES[slug as keyof typeof PAGES]
  usePageMeta(page?.[0])
  if (!page) return <NotFound />
  const [title, key] = page
  return (
    <>
      <PageHeader eyebrow={settings.restaurant_name} title={title} />
      <div className="container-page max-w-3xl py-10">
        <div className="prose-policy card p-6 sm:p-8">
          {settings[key] ? settings[key].split(/\n\n+/).map((p, i) => <p key={i}>{p}</p>) : <p>This policy has not been published yet.</p>}
        </div>
      </div>
    </>
  )
}
