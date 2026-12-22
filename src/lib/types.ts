// Shapes returned by the database (tables and RPC functions).

export type DayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'
export type DayHours = { open: string; close: string; closed: boolean }
export type WeeklyHours = Record<DayKey, DayHours>

export type SocialLinks = Partial<Record<'instagram' | 'facebook' | 'youtube' | 'x' | 'google' | 'tripadvisor', string>>

export type Settings = {
  id: number
  restaurant_name: string
  tagline: string
  logo_url: string | null
  hero_title: string
  hero_subtitle: string
  hero_images: string[]
  about_title: string
  about_body: string
  about_image_url: string | null
  stay_title: string
  stay_body: string
  stay_image_url: string | null
  address: string
  city: string
  region: string
  postal_code: string
  country: string
  map_url: string
  phone: string
  whatsapp: string
  phone_country_code: string
  email: string
  weekly_hours: WeeklyHours
  social: SocialLinks
  seo_title: string
  seo_description: string
  currency_code: string
  locale: string
  timezone: string
  tax_label: string
  food_tax_rate: number
  room_tax_rate: number
  prices_include_tax: boolean
  gstin: string
  accept_online_orders: boolean
  accept_orders_outside_hours: boolean
  delivery_enabled: boolean
  takeaway_enabled: boolean
  delivery_charge: number
  free_delivery_above: number | null
  min_delivery_order: number
  delivery_note: string
  table_reservations_enabled: boolean
  accept_room_bookings: boolean
  check_in_time: string
  check_out_time: string
  booking_hold_hours: number
  max_advance_days: number
  privacy_policy: string
  terms_policy: string
  refund_policy: string
  updated_at: string
}

export type PaymentSettings = {
  cod_enabled: boolean
  counter_enabled: boolean
  property_enabled: boolean
  online_enabled: boolean
  razorpay_key_id: string
}

export type Category = { id: string; name: string; slug: string; description: string; image_url: string | null }

export type MenuItem = {
  id: string
  category_id: string
  name: string
  description: string
  price: number
  final_price: number
  offer_title: string | null
  offer_badge: string | null
  image_url: string | null
  is_veg: boolean
  is_spicy: boolean
  is_sold_out: boolean
  is_featured: boolean
}

export type Menu = { categories: Category[]; items: MenuItem[] }

export type PublicRoom = {
  id: string
  slug: string
  name: string
  summary: string
  description: string
  price_per_night: number
  max_adults: number
  max_children: number
  max_guests: number
  units: number
  bed_type: string
  size_sqm: number | null
  facilities: string[]
  images: string[]
  is_available: boolean
  rate?: number
  offer_title?: string | null
  available_tonight?: number
}

export type StayQuote = {
  nights: number
  base_rate: number
  nightly_rate: number
  subtotal: number
  discount: number
  tax: number
  tax_label: string
  tax_rate: number
  prices_include_tax: boolean
  total: number
  currency: string
  offer_title: string | null
}

export type RoomSearchResult = PublicRoom & { available_units: number; fits: boolean; quote: StayQuote }

export type OrderType = 'takeaway' | 'delivery'
export type PaymentMethod = 'cod' | 'counter' | 'online'
export type PaymentStatus = 'unpaid' | 'paid' | 'failed' | 'refunded'
export type OrderStatus =
  | 'awaiting_payment'
  | 'received'
  | 'accepted'
  | 'preparing'
  | 'ready'
  | 'out_for_delivery'
  | 'completed'
  | 'cancelled'

export type CartLine = {
  id: string
  name: string
  is_veg: boolean
  quantity: number
  list_price: number
  unit_price: number
  line_total: number
  offer_title?: string | null
  instructions: string
}

export type OrderQuote = {
  lines: CartLine[]
  problems: string[]
  subtotal: number
  discount: number
  delivery_charge: number
  tax: number
  tax_label: string
  tax_rate: number
  prices_include_tax: boolean
  total: number
  currency: string
  free_delivery_above: number | null
  min_delivery_order: number
}

export type OrderReceipt = {
  order_no: number
  tracking_token: string
  total: number
  currency: string
  status: OrderStatus
  payment_method: PaymentMethod
  payment_status: PaymentStatus
}

export type OrderView = OrderReceipt & {
  order_type: OrderType
  customer_name: string
  customer_phone: string
  delivery_address: string
  special_instructions: string
  subtotal: number
  discount: number
  tax: number
  delivery_charge: number
  tax_label: string
  estimated_minutes: number | null
  status_note: string
  placed_at: string
  accepted_at: string | null
  items: { name: string; quantity: number; unit_price: number; line_total: number; is_veg: boolean; instructions: string }[]
  history: { status: OrderStatus; at: string }[]
}

export type BookingStatus = 'pending' | 'confirmed' | 'checked_in' | 'checked_out' | 'rejected' | 'cancelled'

export type BookingView = {
  booking_no: number
  tracking_token: string
  status: BookingStatus
  payment_method: 'pay_at_property' | 'online'
  payment_status: PaymentStatus
  room_name: string
  room_slug: string
  room_image: string | null
  check_in: string
  check_out: string
  nights: number
  adults: number
  children: number
  nightly_rate: number
  subtotal: number
  discount: number
  tax: number
  total: number
  currency: string
  offer_title: string | null
  guest_name: string
  guest_phone: string
  special_requests: string
  status_note: string
  created_at: string
  check_in_time: string
  check_out_time: string
  tax_label: string
  online_enabled: boolean
}

export type ReservationStatus = 'pending' | 'confirmed' | 'declined' | 'seated' | 'completed' | 'cancelled' | 'no_show'

export type ReservationView = {
  reservation_no: number
  tracking_token: string
  status: ReservationStatus
  name: string
  phone: string
  date: string
  time: string
  guests: number
  occasion: string
  notes: string
  status_note: string
  created_at: string
}

export type PublicReview = {
  id: string
  customer_name: string
  rating: number
  comment: string
  visit_type: string
  reply: string
  is_featured: boolean
  created_at: string
}

export type ReviewsData = { count: number; average: number; reviews: PublicReview[] }

export type Offer = {
  id: string
  title: string
  description: string
  image_url: string | null
  badge: string
  scope: 'banner' | 'menu' | 'category' | 'item' | 'rooms' | 'room'
  discount_type: 'percent' | 'flat'
  discount_value: number
  category_id: string | null
  item_id: string | null
  room_id: string | null
  starts_on: string | null
  ends_on: string | null
  is_active: boolean
  show_on_home: boolean
  sort_order: number
  is_sample: boolean
}

export type GalleryImage = {
  id: string
  image_url: string
  caption: string
  category: 'restaurant' | 'food' | 'rooms' | 'events' | 'surroundings'
  sort_order: number
  is_active: boolean
  is_sample: boolean
}

// ── Staff-side table rows ────────────────────────────────────────────────────
export type StaffRole = 'owner' | 'manager' | 'staff'

export type AdminUser = {
  user_id: string
  email: string
  full_name: string
  role: StaffRole
  is_active: boolean
  must_change_password: boolean
  created_at: string
}

export type OrderRow = {
  id: string
  order_no: number
  tracking_token: string
  customer_id: string | null
  customer_name: string
  customer_phone: string
  order_type: OrderType
  delivery_address: string
  landmark: string
  special_instructions: string
  payment_method: PaymentMethod
  payment_status: PaymentStatus
  status: OrderStatus
  subtotal: number
  discount: number
  tax: number
  delivery_charge: number
  total: number
  currency: string
  estimated_minutes: number | null
  status_note: string
  placed_at: string
  accepted_at: string | null
  completed_at: string | null
  cancelled_at: string | null
  order_items: OrderItemRow[]
}

export type OrderItemRow = {
  id: string
  food_item_id: string | null
  name: string
  is_veg: boolean
  unit_price: number
  quantity: number
  line_total: number
  instructions: string
  position: number
}

export type CategoryRow = {
  id: string
  name: string
  slug: string
  description: string
  image_url: string | null
  sort_order: number
  is_active: boolean
  is_sample: boolean
}

export type FoodItemRow = {
  id: string
  category_id: string
  name: string
  description: string
  price: number
  image_url: string | null
  is_veg: boolean
  is_available: boolean
  is_sold_out: boolean
  is_featured: boolean
  is_spicy: boolean
  sort_order: number
  is_sample: boolean
}

export type RoomRow = PublicRoom & { is_active: boolean; sort_order: number; is_sample: boolean }

export type BookingRow = {
  id: string
  booking_no: number
  tracking_token: string
  room_id: string
  customer_id: string | null
  guest_name: string
  guest_phone: string
  guest_email: string | null
  check_in: string
  check_out: string
  nights: number
  adults: number
  children: number
  special_requests: string
  nightly_rate: number
  subtotal: number
  discount: number
  tax: number
  total: number
  currency: string
  offer_title: string | null
  status: BookingStatus
  source: 'website' | 'admin' | 'block'
  unit_no: number | null
  payment_method: 'pay_at_property' | 'online'
  payment_status: PaymentStatus
  hold_expires_at: string | null
  status_note: string
  admin_note: string
  created_at: string
  rooms?: { name: string } | null
}

export type ReservationRow = {
  id: string
  reservation_no: number
  customer_id: string | null
  name: string
  phone: string
  email: string | null
  reserve_date: string
  reserve_time: string
  guests: number
  occasion: string
  notes: string
  status: ReservationStatus
  status_note: string
  created_at: string
}

export type MessageCategory = 'general' | 'restaurant' | 'room' | 'group' | 'event' | 'complaint' | 'other'

export type MessageRow = {
  id: string
  category: MessageCategory
  name: string
  phone: string
  email: string
  message: string
  customer_id: string | null
  is_read: boolean
  is_archived: boolean
  replied_at: string | null
  created_at: string
}

export type MessageReply = {
  id: string
  message_id: string
  body: string
  channel: 'whatsapp' | 'email' | 'phone' | 'note'
  created_by_name: string
  created_at: string
}

export type CustomerRow = {
  id: string
  phone: string
  name: string
  email: string | null
  address: string | null
  notes: string
  created_at: string
  last_activity_at: string
}

export type ReviewRow = {
  id: string
  customer_name: string
  phone: string
  rating: number
  comment: string
  visit_type: string
  status: 'pending' | 'approved' | 'hidden'
  is_featured: boolean
  reply: string
  created_at: string
}
