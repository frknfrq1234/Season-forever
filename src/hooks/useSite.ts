// Public content queries. Everything is re-fetched live when the admin changes something.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { rpc, unwrap } from '@/lib/api'
import { supabase } from '@/lib/supabase'
import type { GalleryImage, Menu, Offer, PaymentSettings, PublicRoom, ReviewsData, Settings } from '@/lib/types'
import { todayIn } from '@/lib/format'

const DEFAULT_SETTINGS: Settings = {
  id: 1,
  restaurant_name: 'Season Forever',
  tagline: 'Fine dining & restful stays, in every season',
  logo_url: null,
  hero_title: 'Every season tastes better here',
  hero_subtitle: '',
  hero_images: ['/images/hero-dining.webp'],
  about_title: '',
  about_body: '',
  about_image_url: null,
  stay_title: 'Stay the night',
  stay_body: '',
  stay_image_url: null,
  address: '',
  city: 'Jammu',
  region: 'Jammu & Kashmir',
  postal_code: '',
  country: 'India',
  map_url: '',
  phone: '',
  whatsapp: '',
  phone_country_code: '91',
  email: '',
  weekly_hours: undefined as unknown as Settings['weekly_hours'],
  social: {},
  seo_title: 'Season Forever — Restaurant & Rooms',
  seo_description: '',
  currency_code: 'INR',
  locale: 'en-IN',
  timezone: 'Asia/Kolkata',
  tax_label: 'GST',
  food_tax_rate: 0,
  room_tax_rate: 0,
  prices_include_tax: false,
  gstin: '',
  accept_online_orders: true,
  accept_orders_outside_hours: false,
  delivery_enabled: true,
  takeaway_enabled: true,
  delivery_charge: 0,
  free_delivery_above: null,
  min_delivery_order: 0,
  delivery_note: '',
  table_reservations_enabled: true,
  accept_room_bookings: true,
  check_in_time: '13:00',
  check_out_time: '11:00',
  booking_hold_hours: 24,
  max_advance_days: 365,
  privacy_policy: '',
  terms_policy: '',
  refund_policy: '',
  updated_at: '',
}

export const settingsQuery = {
  queryKey: ['settings'] as const,
  queryFn: () => unwrap<Settings>(supabase.from('business_settings').select('*').eq('id', 1).single()),
  staleTime: 60_000,
}

export function useSettings() {
  const query = useQuery(settingsQuery)
  return { settings: query.data ?? DEFAULT_SETTINGS, loaded: Boolean(query.data), error: query.error }
}

export function usePaymentSettings() {
  return useQuery({
    queryKey: ['payment-settings'],
    queryFn: () => unwrap<PaymentSettings>(supabase.from('payment_settings').select('*').eq('id', 1).single()),
    staleTime: 60_000,
  })
}

export function useMenu() {
  return useQuery({ queryKey: ['menu'], queryFn: () => rpc<Menu>('get_menu'), staleTime: 60_000 })
}

export function useRooms() {
  return useQuery({ queryKey: ['rooms'], queryFn: () => rpc<PublicRoom[]>('get_rooms'), staleTime: 60_000 })
}

export function useOffers() {
  const { settings } = useSettings()
  const today = todayIn(settings.timezone)
  return useQuery({
    queryKey: ['offers', today],
    queryFn: async () => {
      const offers = await unwrap<Offer[]>(supabase.from('offers').select('*').eq('is_active', true).order('sort_order'))
      return offers.filter((o) => (!o.starts_on || o.starts_on <= today) && (!o.ends_on || o.ends_on >= today))
    },
    staleTime: 60_000,
  })
}

export function useGallery() {
  return useQuery({
    queryKey: ['gallery'],
    queryFn: () => unwrap<GalleryImage[]>(supabase.from('gallery_images').select('*').eq('is_active', true).order('sort_order').order('created_at')),
    staleTime: 60_000,
  })
}

export function useReviews(limit = 12) {
  return useQuery({ queryKey: ['reviews', limit], queryFn: () => rpc<ReviewsData>('get_reviews', { p_limit: limit }), staleTime: 60_000 })
}

/** Refreshes public content within seconds of an admin change (and availability after bookings). */
export function useLiveContent() {
  const queryClient = useQueryClient()
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const refresh = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        for (const key of ['settings', 'payment-settings', 'menu', 'rooms', 'offers', 'gallery', 'reviews', 'room-search', 'room-dates', 'quote']) {
          void queryClient.invalidateQueries({ queryKey: [key] })
        }
      }, 400)
    }
    const channel = supabase
      .channel(`site-content-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'site_revision' }, refresh)
      .subscribe()
    return () => {
      clearTimeout(timer)
      void supabase.removeChannel(channel)
    }
  }, [queryClient])
}
