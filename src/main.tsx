import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { domAnimation, LazyMotion, MotionConfig } from 'motion/react'
import { type ComponentType, StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, useRouteError } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { Toaster } from 'sonner'
import '@fontsource-variable/cormorant-garamond'
import '@fontsource-variable/manrope'
import './index.css'
import { PublicLayout } from '@/components/layout/PublicLayout'
import { PageLoader } from '@/components/ui'
import { isPreview } from '@/lib/preview'
import { isConfigured } from '@/lib/supabase'
import Home from '@/pages/Home'
import MenuPage from '@/pages/MenuPage'

const AdminApp = isPreview ? null : lazy(() => import('@/admin/AdminApp'))

/** Pages beyond the home page and menu are downloaded when first visited. */
const page = (load: () => Promise<{ default: ComponentType }>) => async () => ({ Component: (await load()).default })

function RouteError() {
  const error = useRouteError() as Error
  // A new deployment can leave an open tab pointing at old file names: reload once to pick up the new version.
  if (/dynamically imported module|Importing a module script failed/i.test(error?.message ?? '') && !sessionStorage.getItem('sf.reloaded')) {
    sessionStorage.setItem('sf.reloaded', '1')
    window.location.reload()
  }
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-4xl">Something went wrong</h1>
      <p className="max-w-md text-sm text-ink-500">Please refresh the page. If the problem continues, contact the restaurant.</p>
      <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
        Refresh
      </button>
    </div>
  )
}

/** Ordering, booking and order tracking. The display-only preview has none of them. */
const transactions = isPreview
  ? ['/checkout', '/order/:token', '/booking/:token', '/reserve', '/reservation/:token', '/my', '/admin/*'].map((path) => ({
      path,
      lazy: page(() => import('@/pages/SwitchedOff')),
    }))
  : [
      { path: '/checkout', lazy: page(() => import('@/pages/Checkout')) },
      { path: '/order/:token', lazy: page(() => import('@/pages/OrderStatus')) },
      { path: '/booking/:token', lazy: page(() => import('@/pages/BookingStatus')) },
      { path: '/reserve', lazy: page(() => import('@/pages/Reserve')) },
      { path: '/reservation/:token', lazy: page(() => import('@/pages/ReservationStatus')) },
      { path: '/my', lazy: page(() => import('@/pages/MyBookings')) },
    ]

const router = createBrowserRouter(
  [
    {
      element: <PublicLayout />,
      errorElement: <RouteError />,
      hydrateFallbackElement: <PageLoader />,
      children: [
        { path: '/', element: <Home /> },
        { path: '/menu', element: <MenuPage /> },
        { path: '/rooms', lazy: page(() => import('@/pages/Rooms')) },
        { path: '/rooms/:slug', lazy: page(() => import('@/pages/RoomDetail')) },
        { path: '/gallery', lazy: page(() => import('@/pages/GalleryPage')) },
        { path: '/contact', lazy: page(() => import('@/pages/Contact')) },
        { path: '/reviews', lazy: page(() => import('@/pages/ReviewsPage')) },
        { path: '/policies/:slug', lazy: page(() => import('@/pages/Policy')) },
        ...transactions,
        { path: '*', lazy: page(() => import('@/pages/NotFound')) },
      ],
    },
    ...(AdminApp
      ? [
          {
            path: '/admin/*',
            errorElement: <RouteError />,
            element: (
              <Suspense fallback={<PageLoader label="Opening the dashboard…" />}>
                <AdminApp />
              </Suspense>
            ),
          },
        ]
      : []),
  ],
  // The preview is published in a sub-folder; an ordinary build sits at the root.
  { basename: import.meta.env.BASE_URL.replace(/\/$/, '') || '/' },
)

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: true } },
})

function Unconfigured() {
  return (
    <div className="mx-auto max-w-lg px-6 py-24 text-center">
      <h1 className="text-4xl">Almost ready</h1>
      <p className="mt-4 text-sm">
        This build has no database settings. Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> and build again.
      </p>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <LazyMotion features={domAnimation} strict>
        <MotionConfig reducedMotion="user">
          {isConfigured ? <RouterProvider router={router} /> : <Unconfigured />}
          <Toaster position="top-center" richColors closeButton style={{ fontFamily: 'var(--font-sans)' }} />
        </MotionConfig>
      </LazyMotion>
    </QueryClientProvider>
  </StrictMode>,
)
