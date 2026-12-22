export type Badges = {
  new_orders: number
  pending_bookings: number
  pending_reservations: number
  unread_messages: number
  pending_reviews: number
}

export type DailySales = { day: string; restaurant: number; rooms: number; orders: number }

export type DashboardStats = {
  today: string
  orders_today: number
  orders_active: number
  orders_total: number
  cancelled_today: number
  bookings_total: number
  pending_bookings: number
  arrivals_today: number
  departures_today: number
  in_house: number
  occupied_tonight: number
  total_units: number
  reservations_today: number
  unread_messages: number
  revenue_today: number | null
  month_restaurant: number | null
  month_rooms: number | null
  last_14_days: DailySales[] | null
  sample: { items: number; rooms: number; gallery: number }
}

export type ReportData = {
  from: string
  to: string
  orders: number
  completed_orders: number
  cancelled_orders: number
  average_order: number
  restaurant_revenue: number
  room_revenue: number
  bookings: number
  confirmed_bookings: number
  booked_nights: number
  occupancy_rate: number
  reservations: number
  new_customers: number
  enquiries: number
  enquiries_by_category: { category: string; count: number }[]
  order_types: { type: string; count: number }[]
  payment_methods: { method: string; count: number; total: number }[]
  booking_statuses: { status: string; count: number }[]
  top_dishes: { name: string; quantity: number; revenue: number }[]
  daily: DailySales[]
}
