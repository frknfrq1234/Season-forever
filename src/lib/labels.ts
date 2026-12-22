import type { BookingStatus, MessageCategory, OrderStatus, ReservationStatus } from './types'

export const ORDER_LABELS: Record<OrderStatus, string> = {
  awaiting_payment: 'Waiting for payment',
  received: 'Order received',
  accepted: 'Accepted by restaurant',
  preparing: 'Preparing',
  ready: 'Ready for pickup',
  out_for_delivery: 'Out for delivery',
  completed: 'Completed',
  cancelled: 'Cancelled',
}

export const BOOKING_LABELS: Record<BookingStatus, string> = {
  pending: 'Awaiting confirmation',
  confirmed: 'Confirmed',
  checked_in: 'Checked in',
  checked_out: 'Checked out',
  rejected: 'Not available',
  cancelled: 'Cancelled',
}

export const RESERVATION_LABELS: Record<ReservationStatus, string> = {
  pending: 'Awaiting confirmation',
  confirmed: 'Confirmed',
  declined: 'Not available',
  seated: 'Seated',
  completed: 'Completed',
  cancelled: 'Cancelled',
  no_show: 'Missed',
}

export const CATEGORY_LABELS: Record<MessageCategory, string> = {
  general: 'General enquiry',
  restaurant: 'Restaurant',
  room: 'Room enquiry',
  group: 'Group booking',
  event: 'Event booking',
  complaint: 'Complaint',
  other: 'Other',
}
