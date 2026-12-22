// Database, security, booking and payment rules, exercised through the same public API the website uses.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, describe, it } from 'node:test'
import { accounts, startBackend } from './helpers/backend.mjs'
import { mockRazorpay, paidResponse, sign } from './helpers/razorpay.mjs'

const tz = 'Asia/Kolkata'
const today = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date())
const day = (offset) => new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86400000).toISOString().slice(0, 10)

const DISH = { rajma: 'f0000000-0000-4000-8000-000000000001', kahwa: 'f0000000-0000-4000-8000-000000000015', naan: 'f0000000-0000-4000-8000-000000000014', gushtaba: 'f0000000-0000-4000-8000-000000000005' }
const ROOM = { hill: 'b0000000-0000-4000-8000-000000000001', suite: 'b0000000-0000-4000-8000-000000000002' }
const OFFER_KAHWA = '0ffe0000-0000-4000-8000-000000000001'

let t, anon, owner, manager, staff, razorpay

const ok = (result) => {
  assert.equal(result.error, null, result.error?.message)
  return result.data
}
const fails = (result, pattern) => {
  assert.ok(result.error, `expected an error matching ${pattern}, got ${JSON.stringify(result.data)}`)
  if (pattern) assert.match(result.error.message, pattern)
  return result.error
}
const orderPayload = (extra = {}) => ({
  name: 'Aisha Khan',
  phone: '98765 43210',
  order_type: 'takeaway',
  payment_method: 'counter',
  client_request_id: randomUUID(),
  items: [{ id: DISH.rajma, quantity: 2 }, { id: DISH.kahwa, quantity: 1, instructions: 'No sugar' }],
  ...extra,
})
const bookingPayload = (extra = {}) => ({
  room_id: ROOM.hill,
  check_in: day(10),
  check_out: day(12),
  adults: 2,
  children: 0,
  name: 'Rahul Sharma',
  phone: '9419012345',
  email: 'rahul@example.com',
  ...extra,
})

before(async () => {
  razorpay = await mockRazorpay()
  t = await startBackend({ functionEnv: { RAZORPAY_API_BASE: razorpay.url } })
  anon = t.anon()
  owner = await t.signedIn('owner')
  manager = await t.signedIn('manager')
  staff = await t.signedIn('staff')
  ok(await t.service.from('business_settings').update({ accept_orders_outside_hours: true }).eq('id', 1))
  ok(await t.service.from('offers').update({ starts_on: null, ends_on: null }).eq('id', OFFER_KAHWA))
})

after(async () => {
  await t?.close()
  razorpay?.close()
})

describe('public website data', () => {
  it('serves the menu with server-side offer pricing', async () => {
    const menu = ok(await anon.rpc('get_menu'))
    assert.equal(menu.categories.length, 6)
    assert.equal(menu.items.length, 19)
    const kahwa = menu.items.find((i) => i.id === DISH.kahwa)
    assert.equal(Number(kahwa.price), 90)
    assert.equal(Number(kahwa.final_price), 81)
    assert.equal(kahwa.offer_badge, '10% OFF')
  })

  it('lists rooms with live availability and no sensitive data', async () => {
    const rooms = ok(await anon.rpc('get_rooms'))
    assert.equal(rooms.length, 3)
    assert.equal(rooms[0].available_tonight, rooms[0].units)
    const reviews = ok(await anon.rpc('get_reviews'))
    assert.equal(reviews.count, 0)
  })
})

describe('anonymous visitors are locked out of private data', () => {
  const privateTables = ['orders', 'order_items', 'order_status_history', 'customers', 'messages', 'message_replies', 'admin_users', 'payments', 'payment_secrets', 'room_bookings', 'room_nights', 'table_reservations', 'reviews', 'food_items', 'food_categories', 'rooms']
  for (const table of privateTables) {
    it(`cannot read ${table}`, async () => {
      fails(await anon.from(table).select('*').limit(1), /permission denied/i)
    })
  }

  it('cannot write anything directly', async () => {
    fails(await anon.from('orders').insert({ customer_name: 'x', customer_phone: '1', order_type: 'takeaway', payment_method: 'cod', subtotal: 0, total: 0 }))
    fails(await anon.from('business_settings').update({ restaurant_name: 'Hacked' }).eq('id', 1))
    fails(await anon.from('payment_settings').update({ online_enabled: true }).eq('id', 1))
    fails(await anon.from('gallery_images').insert({ image_url: 'x' }))
  })

  it('cannot call staff or payment functions', async () => {
    const id = randomUUID()
    fails(await anon.rpc('update_order_status', { p_order_id: id, p_status: 'completed' }), /permission denied/i)
    fails(await anon.rpc('dashboard_stats'), /permission denied/i)
    fails(await anon.rpc('report_data', { p_from: today, p_to: today }), /permission denied/i)
    fails(await anon.rpc('apply_payment_result', { p_provider_order_id: 'x', p_provider_payment_id: 'y', p_status: 'paid', p_via: 'checkout' }), /permission denied/i)
    fails(await anon.rpc('set_payment_secrets', { p_key_secret: 'x' }), /permission denied/i)
    fails(await anon.rpc('remove_sample_content'), /permission denied/i)
  })

  it('cannot register an account', async () => {
    fails(await anon.auth.signUp({ email: 'intruder@example.com', password: 'Intruder-Password-1' }), /signups not allowed/i)
  })

  it('cannot upload images', async () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWmjWwAAAABJRU5ErkJggg==', 'base64')
    fails(await anon.storage.from('media').upload('x.png', png, { contentType: 'image/png' }))
  })
})

describe('online ordering', () => {
  it('prices the cart from the database, including offers and delivery', async () => {
    const quote = ok(await anon.rpc('quote_order', { p: { order_type: 'delivery', items: [{ id: DISH.kahwa, quantity: 2 }] } }))
    assert.equal(Number(quote.subtotal), 180)
    assert.equal(Number(quote.discount), 18)
    assert.equal(Number(quote.delivery_charge), 40)
    assert.equal(Number(quote.total), 202)
  })

  it('creates an order, ignoring any price sent by the browser, and is idempotent', async () => {
    const payload = orderPayload({ items: [{ id: DISH.rajma, quantity: 2, price: 1, unit_price: 1 }], total: 1 })
    const first = ok(await anon.rpc('place_order', { p: payload }))
    assert.equal(Number(first.total), 360)
    assert.equal(first.status, 'received')
    const again = ok(await anon.rpc('place_order', { p: payload }))
    assert.equal(again.order_no, first.order_no)
    const rows = ok(await owner.from('orders').select('id').eq('client_request_id', payload.client_request_id))
    assert.equal(rows.length, 1)
  })

  it('validates the request', async () => {
    fails(await anon.rpc('place_order', { p: orderPayload({ phone: '12345' }) }), /valid mobile/)
    fails(await anon.rpc('place_order', { p: orderPayload({ name: '' }) }), /your name/)
    fails(await anon.rpc('place_order', { p: orderPayload({ items: [] }) }), /cart is empty/)
    fails(await anon.rpc('place_order', { p: orderPayload({ items: [{ id: DISH.rajma, quantity: 500 }] }) }), /quantity/)
    fails(await anon.rpc('place_order', { p: orderPayload({ order_type: 'delivery', payment_method: 'cod' }) }), /delivery address/)
    fails(await anon.rpc('place_order', { p: orderPayload({ payment_method: 'cod' }) }), /payment method/)
    fails(await anon.rpc('place_order', { p: orderPayload({ payment_method: 'online' }) }), /payment method/)
    fails(await anon.rpc('place_order', { p: orderPayload({ website: 'spam' }) }), /rejected/)
  })

  it('refuses sold-out and disabled dishes', async () => {
    ok(await staff.rpc('set_item_sold_out', { p_item_id: DISH.gushtaba, p_sold_out: true }))
    fails(await anon.rpc('place_order', { p: orderPayload({ items: [{ id: DISH.gushtaba, quantity: 1 }] }) }), /sold out/)
    ok(await manager.from('food_items').update({ is_available: false }).eq('id', DISH.gushtaba))
    fails(await anon.rpc('place_order', { p: orderPayload({ items: [{ id: DISH.gushtaba, quantity: 1 }] }) }), /no longer available/)
    const menu = ok(await anon.rpc('get_menu'))
    assert.ok(!menu.items.some((i) => i.id === DISH.gushtaba))
    ok(await manager.from('food_items').update({ is_available: true, is_sold_out: false }).eq('id', DISH.gushtaba))
  })

  it('respects opening hours and the ordering switch', async () => {
    const closed = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, { open: '11:00', close: '22:00', closed: true }]))
    const { weekly_hours } = ok(await owner.from('business_settings').select('weekly_hours').single())
    ok(await owner.from('business_settings').update({ weekly_hours: closed, accept_orders_outside_hours: false }).eq('id', 1))
    fails(await anon.rpc('place_order', { p: orderPayload() }), /closed/)
    ok(await owner.from('business_settings').update({ weekly_hours, accept_orders_outside_hours: true, accept_online_orders: false }).eq('id', 1))
    fails(await anon.rpc('place_order', { p: orderPayload() }), /paused/)
    ok(await owner.from('business_settings').update({ accept_online_orders: true }).eq('id', 1))
  })

  it('lets the guest track with the secret token only, with the phone masked', async () => {
    const placed = ok(await anon.rpc('place_order', { p: orderPayload() }))
    const view = ok(await anon.rpc('get_order', { p_token: placed.tracking_token }))
    assert.equal(view.order_no, placed.order_no)
    assert.match(view.customer_phone, /^••••••\d{4}$/)
    assert.equal(view.items.length, 2)
    assert.equal(ok(await anon.rpc('get_order', { p_token: randomUUID() })), null)
    const found = ok(await anon.rpc('lookup_reference', { p_code: `SF-${placed.order_no}`, p_phone: '+91 98765 43210' }))
    assert.equal(found.token, placed.tracking_token)
    fails(await anon.rpc('lookup_reference', { p_code: `SF-${placed.order_no}`, p_phone: '9000000000' }), /could not find/)
  })
})

describe('order handling by staff', () => {
  it('moves an order forward only, and records cash on completion', async () => {
    const placed = ok(await anon.rpc('place_order', { p: orderPayload() }))
    const order = ok(await staff.from('orders').select('*, order_items(*)').eq('tracking_token', placed.tracking_token).single())
    assert.equal(order.order_items.length, 2)
    assert.equal(order.order_items.find((i) => i.food_item_id === DISH.kahwa).instructions, 'No sugar')
    ok(await staff.rpc('update_order_status', { p_order_id: order.id, p_status: 'accepted', p_eta: 25 }))
    ok(await staff.rpc('update_order_status', { p_order_id: order.id, p_status: 'preparing' }))
    fails(await staff.rpc('update_order_status', { p_order_id: order.id, p_status: 'accepted' }), /cannot move back/)
    fails(await staff.rpc('update_order_status', { p_order_id: order.id, p_status: 'out_for_delivery' }), /Ready for pickup/)
    fails(await anon.rpc('cancel_by_guest', { p_kind: 'order', p_token: placed.tracking_token }), /no longer be cancelled/)
    ok(await staff.rpc('update_order_status', { p_order_id: order.id, p_status: 'ready' }))
    ok(await staff.rpc('update_order_status', { p_order_id: order.id, p_status: 'completed' }))
    fails(await staff.rpc('update_order_status', { p_order_id: order.id, p_status: 'cancelled' }), /already completed/)
    const view = ok(await anon.rpc('get_order', { p_token: placed.tracking_token }))
    assert.equal(view.status, 'completed')
    assert.equal(view.payment_status, 'paid')
    assert.equal(view.estimated_minutes, 25)
    assert.deepEqual(view.history.map((h) => h.status), ['received', 'accepted', 'preparing', 'ready', 'completed'])
    const payments = ok(await owner.from('payments').select('*').eq('order_id', order.id))
    assert.equal(payments.length, 1)
    assert.equal(payments[0].provider, 'cash')
  })

  it('lets a guest cancel before the restaurant accepts', async () => {
    const placed = ok(await anon.rpc('place_order', { p: orderPayload() }))
    ok(await anon.rpc('cancel_by_guest', { p_kind: 'order', p_token: placed.tracking_token }))
    assert.equal(ok(await anon.rpc('get_order', { p_token: placed.tracking_token })).status, 'cancelled')
  })
})

describe('room booking and double-booking prevention', () => {
  const tokens = []

  it('quotes a stay and accepts requests up to the number of rooms', async () => {
    const found = ok(await anon.rpc('search_rooms', { p_check_in: day(10), p_check_out: day(12), p_adults: 2, p_children: 0 }))
    const hill = found.find((r) => r.id === ROOM.hill)
    assert.equal(hill.available_units, 3)
    assert.equal(hill.quote.nights, 2)
    assert.equal(Number(hill.quote.total), 6400)
    for (let i = 0; i < 3; i++) {
      const b = ok(await anon.rpc('request_room_booking', { p: bookingPayload({ phone: `941901234${i}` }) }))
      tokens.push(b.tracking_token)
    }
    fails(await anon.rpc('request_room_booking', { p: bookingPayload({ phone: '9419999999' }) }), /already booked/)
    assert.equal(ok(await anon.rpc('search_rooms', { p_check_in: day(11), p_check_out: day(13) })).find((r) => r.id === ROOM.hill).available_units, 0)
  })

  it('validates dates and capacity', async () => {
    fails(await anon.rpc('request_room_booking', { p: bookingPayload({ check_in: day(-1) }) }), /past/)
    fails(await anon.rpc('request_room_booking', { p: bookingPayload({ check_out: day(10) }) }), /after check-in/)
    fails(await anon.rpc('request_room_booking', { p: bookingPayload({ adults: 5 }) }), /sleeps up to/)
  })

  it('confirms requests but never more stays than rooms', async () => {
    const pending = ok(await owner.from('room_bookings').select('id').in('tracking_token', tokens))
    for (const b of pending) ok(await staff.rpc('update_booking_status', { p_booking_id: b.id, p_status: 'confirmed' }))
    fails(await staff.rpc('create_booking_admin', { p: { room_id: ROOM.hill, check_in: day(11), check_out: day(13), adults: 1, name: 'Walk In' } }), /double booking/i)
    fails(await manager.rpc('block_room_dates', { p_room_id: ROOM.hill, p_from: day(11), p_to: day(12), p_units: 1 }), /already have bookings/i)
    const units = ok(await owner.from('room_nights').select('unit_no').eq('room_id', ROOM.hill).eq('night', day(10)))
    assert.deepEqual(units.map((u) => u.unit_no).sort(), [1, 2, 3])
  })

  it('allows a stay that starts the day another ends', async () => {
    ok(await staff.rpc('create_booking_admin', { p: { room_id: ROOM.hill, check_in: day(12), check_out: day(14), adults: 2, name: 'Back To Back', phone: '9000000001' } }))
  })

  it('frees the room when a booking is cancelled', async () => {
    const [first] = ok(await owner.from('room_bookings').select('id').eq('tracking_token', tokens[0]))
    ok(await staff.rpc('update_booking_status', { p_booking_id: first.id, p_status: 'cancelled', p_note: 'Guest called' }))
    ok(await anon.rpc('request_room_booking', { p: bookingPayload({ phone: '9419000777' }) }))
  })

  it('will not move a booking onto occupied dates', async () => {
    const created = ok(await staff.rpc('create_booking_admin', { p: { room_id: ROOM.hill, check_in: day(20), check_out: day(22), adults: 2, name: 'Mover' } }))
    for (let i = 0; i < 3; i++) ok(await staff.rpc('create_booking_admin', { p: { room_id: ROOM.hill, check_in: day(30), check_out: day(31), adults: 1, name: `Full ${i}` } }))
    fails(await staff.rpc('modify_booking', { p_booking_id: created.id, p_room_id: ROOM.hill, p_check_in: day(30), p_check_out: day(32), p_adults: 2, p_children: 0 }), /double booking/i)
    const unchanged = ok(await owner.from('room_bookings').select('check_in, check_out').eq('id', created.id).single())
    assert.equal(unchanged.check_in, day(20))
    ok(await staff.rpc('modify_booking', { p_booking_id: created.id, p_room_id: ROOM.hill, p_check_in: day(21), p_check_out: day(24), p_adults: 2, p_children: 0 }))
    const nights = ok(await owner.from('room_nights').select('night').eq('booking_id', created.id).order('night'))
    assert.deepEqual(nights.map((n) => n.night), [day(21), day(22), day(23)])
  })

  it('handles check-in and early check-out', async () => {
    const created = ok(await staff.rpc('create_booking_admin', { p: { room_id: ROOM.suite, check_in: today, check_out: day(3), adults: 2, name: 'Arriving Today', phone: '9000000002' } }))
    ok(await staff.rpc('update_booking_status', { p_booking_id: created.id, p_status: 'checked_in' }))
    ok(await staff.rpc('update_booking_status', { p_booking_id: created.id, p_status: 'checked_out' }))
    assert.equal(ok(await owner.from('room_nights').select('night').eq('booking_id', created.id)).length, 0)
    fails(await staff.rpc('update_booking_status', { p_booking_id: created.id, p_status: 'confirmed' }), /cannot be marked/)
  })

  it('rejects duplicate occupancy even with direct database access', async () => {
    await assert.rejects(
      t.sql(`insert into public.room_nights (room_id, unit_no, night, booking_id)
             select room_id, unit_no, night, booking_id from public.room_nights limit 1`),
      /duplicate key|unique/i,
    )
  })

  it('lets staff set a special rate', async () => {
    const created = ok(await staff.rpc('create_booking_admin', { p: { room_id: ROOM.suite, check_in: day(40), check_out: day(42), adults: 2, name: 'Regular Guest', nightly_rate: '2000' } }))
    const saved = ok(await owner.from('room_bookings').select('nightly_rate, subtotal, discount, offer_title').eq('id', created.id).single())
    assert.equal(Number(saved.nightly_rate), 2000)
    assert.equal(Number(saved.subtotal), 4000)
    assert.equal(Number(saved.discount), 0)
    assert.equal(saved.offer_title, null)
    const moved = ok(await staff.rpc('modify_booking', { p_booking_id: created.id, p_room_id: ROOM.suite, p_check_in: day(40), p_check_out: day(43), p_adults: 2, p_children: 0, p_nightly_rate: 1500 }))
    assert.equal(Number(moved.total), 4500)
  })

  it('refuses to shrink the room count below booked units', async () => {
    fails(await manager.from('rooms').update({ units: 1 }).eq('id', ROOM.hill), /upcoming bookings/)
  })

  it('gives guests a private status page', async () => {
    const view = ok(await anon.rpc('get_booking', { p_token: tokens[1] }))
    assert.equal(view.status, 'confirmed')
    assert.equal(view.room_name, 'Hill View Deluxe')
    assert.match(view.guest_phone, /^••••••/)
  })
})

describe('table reservations', () => {
  it('accepts times inside opening hours and lets staff confirm', async () => {
    fails(await anon.rpc('request_table', { p: { name: 'Neha', phone: '9419000001', date: day(1), time: '03:00', guests: 4 } }), /closed at that time/)
    const r = ok(await anon.rpc('request_table', { p: { name: 'Neha', phone: '9419000001', date: day(1), time: '13:00', guests: 4, occasion: 'Birthday' } }))
    const row = ok(await staff.from('table_reservations').select('*').eq('tracking_token', r.tracking_token).single())
    ok(await staff.rpc('update_reservation_status', { p_id: row.id, p_status: 'confirmed' }))
    assert.equal(ok(await anon.rpc('get_reservation', { p_token: r.tracking_token })).status, 'confirmed')
  })
})

describe('enquiries and reviews', () => {
  it('delivers messages to the inbox', async () => {
    fails(await anon.rpc('send_message', { p: { name: 'A B', message: 'Hello there' } }), /phone number or email/)
    ok(await anon.rpc('send_message', { p: { name: 'Vikram', email: 'v@example.com', phone: '9419000002', category: 'event', message: 'Can you host 40 people?' } }))
    const [msg] = ok(await staff.from('messages').select('*').order('created_at', { ascending: false }).limit(1))
    assert.equal(msg.category, 'event')
    assert.equal(msg.is_read, false)
    ok(await staff.from('messages').update({ is_read: true }).eq('id', msg.id))
    ok(await staff.from('message_replies').insert({ message_id: msg.id, body: 'Yes, happy to!', channel: 'whatsapp' }))
    fails(await staff.from('message_replies').insert({ message_id: msg.id, body: 'spoof', created_by: randomUUID() }))
    ok(await staff.from('messages').delete().eq('id', msg.id))
    assert.equal(ok(await staff.from('messages').select('id').eq('id', msg.id)).length, 1, 'staff cannot delete')
    ok(await manager.from('messages').delete().eq('id', msg.id))
    assert.equal(ok(await staff.from('messages').select('id').eq('id', msg.id)).length, 0)
  })

  it('publishes reviews only after approval', async () => {
    ok(await anon.rpc('submit_review', { p: { name: 'Priya', rating: 5, comment: 'Lovely rajma chawal and warm service.' } }))
    assert.equal(ok(await anon.rpc('get_reviews')).count, 0)
    const [review] = ok(await owner.from('reviews').select('*'))
    ok(await manager.from('reviews').update({ status: 'approved', is_featured: true, reply: 'Thank you!' }).eq('id', review.id))
    const published = ok(await anon.rpc('get_reviews'))
    assert.equal(published.count, 1)
    assert.equal(published.reviews[0].reply, 'Thank you!')
    assert.equal(published.reviews[0].phone, undefined)
  })
})

describe('staff roles', () => {
  it('limits what each role can change', async () => {
    ok(await staff.from('food_items').update({ price: 1 }).eq('id', DISH.rajma))
    assert.equal(Number(ok(await owner.from('food_items').select('price').eq('id', DISH.rajma).single()).price), 180, 'staff cannot change prices')
    ok(await manager.from('food_items').update({ price: 190 }).eq('id', DISH.rajma))
    ok(await manager.from('food_items').update({ price: 180 }).eq('id', DISH.rajma))
    ok(await manager.from('payment_settings').update({ cod_enabled: false }).eq('id', 1))
    assert.equal(ok(await anon.from('payment_settings').select('cod_enabled').single()).cod_enabled, true, 'manager cannot change payments')
    fails(await staff.rpc('report_data', { p_from: today, p_to: today }), /permission/)
    fails(await manager.rpc('set_payment_secrets', { p_key_secret: 'x' }), /permission/)
    fails(await manager.rpc('remove_sample_content'), /permission/)
    assert.equal(ok(await staff.rpc('dashboard_stats')).revenue_today, null)
    assert.equal(ok(await staff.from('admin_users').select('user_id')).length, 1, 'staff only see themselves')
    assert.equal(ok(await owner.from('admin_users').select('user_id')).length, 3)
  })

  it('keeps at least one owner', async () => {
    await assert.rejects(t.sql(`update public.admin_users set role = 'staff' where role = 'owner'`), /at least one active owner/)
  })

  it('lets only the owner manage staff accounts', async () => {
    const denied = await staff.functions.invoke('admin-users', { body: { action: 'create', email: 'new@season.test', password: 'Long-Password-12', role: 'staff' } })
    assert.ok(denied.error)
    assert.match((await denied.error.context.json()).error, /only the owner/i)

    const created = await owner.functions.invoke('admin-users', { body: { action: 'create', email: 'new@season.test', password: 'Long-Password-12', role: 'staff', full_name: 'New Hire' } })
    assert.equal(created.error, null, created.error && (await created.error.context.text()))
    const userId = created.data.user_id
    const newHire = t.anon()
    ok(await newHire.auth.signInWithPassword({ email: 'new@season.test', password: 'Long-Password-12' }))
    assert.equal(ok(await newHire.from('admin_users').select('must_change_password').single()).must_change_password, true)
    ok(await newHire.rpc('complete_password_change'))
    assert.equal(ok(await newHire.from('admin_users').select('must_change_password').single()).must_change_password, false)

    const updated = await owner.functions.invoke('admin-users', { body: { action: 'update', user_id: userId, is_active: false } })
    assert.equal(updated.error, null)
    fails(await newHire.rpc('admin_badges'), /permission/)
    const removed = await owner.functions.invoke('admin-users', { body: { action: 'remove', user_id: userId } })
    assert.equal(removed.error, null, removed.error && (await removed.error.context.text()))
    assert.equal(ok(await owner.from('admin_users').select('user_id')).length, 3)
  })
})

describe('reports', () => {
  it('summarises sales, bookings and enquiries', async () => {
    const stats = ok(await owner.rpc('dashboard_stats'))
    assert.ok(stats.orders_total >= 3)
    assert.ok(Number(stats.month_restaurant) > 0)
    assert.equal(stats.last_14_days.length, 14)
    const report = ok(await owner.rpc('report_data', { p_from: day(-30), p_to: day(30) }))
    assert.ok(report.completed_orders >= 1)
    assert.ok(report.cancelled_orders >= 1)
    assert.ok(report.booked_nights > 0)
    assert.ok(Number(report.occupancy_rate) > 0)
    assert.ok(Number(report.room_revenue) > 0)
    assert.ok(report.top_dishes.length > 0)
    assert.equal(report.daily.length, 61)
  })
})

describe('image storage', () => {
  it('lets managers upload public photos', async () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWmjWwAAAABJRU5ErkJggg==', 'base64')
    fails(await staff.storage.from('media').upload('dishes/staff.png', png, { contentType: 'image/png' }))
    ok(await manager.storage.from('media').upload('dishes/test.png', png, { contentType: 'image/png' }))
    const { publicUrl } = manager.storage.from('media').getPublicUrl('dishes/test.png').data
    const res = await fetch(publicUrl)
    assert.equal(res.status, 200)
    fails(await manager.storage.from('media').upload('dishes/evil.svg', Buffer.from('<svg/>'), { contentType: 'image/svg+xml' }))
  })
})

describe('online payments (Razorpay sandbox stand-in)', () => {
  let placed, gateway

  it('stays off until the owner adds keys', async () => {
    ok(await owner.from('payment_settings').update({ online_enabled: true, razorpay_key_id: 'rzp_test_key' }).eq('id', 1))
    ok(await owner.rpc('set_payment_secrets', { p_key_secret: 'rzp_test_secret', p_webhook_secret: 'whsec_test' }))
    assert.deepEqual(ok(await owner.rpc('payment_secrets_status')), { has_key_secret: true, has_webhook_secret: true })
    fails(await owner.from('payment_secrets').select('*'), /permission denied/)
  })

  it('holds the order until payment is verified on the server', async () => {
    placed = ok(await anon.rpc('place_order', { p: orderPayload({ payment_method: 'online' }) }))
    assert.equal(placed.status, 'awaiting_payment')
    const res = await anon.functions.invoke('payments', { body: { action: 'create', kind: 'order', token: placed.tracking_token } })
    assert.equal(res.error, null, res.error && (await res.error.context.text()))
    gateway = res.data
    assert.equal(gateway.amount, Math.round(Number(placed.total) * 100))
    assert.equal(gateway.key_id, 'rzp_test_key')

    const forged = await anon.functions.invoke('payments', {
      body: { action: 'verify', razorpay_order_id: gateway.provider_order_id, razorpay_payment_id: 'pay_1abcd', razorpay_signature: 'f'.repeat(64) },
    })
    assert.ok(forged.error)
    assert.equal(ok(await anon.rpc('get_order', { p_token: placed.tracking_token })).payment_status, 'unpaid')

    const paymentId = gateway.provider_order_id.replace('order_', 'pay_')
    const verified = await anon.functions.invoke('payments', {
      body: { action: 'verify', razorpay_order_id: gateway.provider_order_id, razorpay_payment_id: paymentId, razorpay_signature: sign('rzp_test_secret', `${gateway.provider_order_id}|${paymentId}`) },
    })
    assert.equal(verified.error, null, verified.error && (await verified.error.context.text()))
    const view = ok(await anon.rpc('get_order', { p_token: placed.tracking_token }))
    assert.equal(view.payment_status, 'paid')
    assert.equal(view.status, 'received')
  })

  it('accepts signed webhooks only', async () => {
    const booking = ok(await anon.rpc('request_room_booking', { p: bookingPayload({ check_in: day(40), check_out: day(41), payment_method: 'online' }) }))
    const res = await anon.functions.invoke('payments', { body: { action: 'create', kind: 'booking', token: booking.tracking_token } })
    assert.equal(res.error, null, res.error && (await res.error.context.text()))
    const event = JSON.stringify({
      event: 'payment.captured',
      payload: { payment: { entity: { id: 'pay_hook1', order_id: res.data.provider_order_id, amount: res.data.amount } } },
    })
    const post = (signature) =>
      fetch(`${t.url}/functions/v1/razorpay-webhook`, { method: 'POST', headers: { apikey: t.anonKey, 'x-razorpay-signature': signature }, body: event })
    assert.equal((await post('0'.repeat(64))).status, 401)
    assert.equal(ok(await anon.rpc('get_booking', { p_token: booking.tracking_token })).payment_status, 'unpaid')
    assert.equal((await post(sign('whsec_test', event))).status, 200)
    assert.equal(ok(await anon.rpc('get_booking', { p_token: booking.tracking_token })).payment_status, 'paid')
  })

  it('counts paid orders as sales until they are fully refunded', async () => {
    // Revenue and the average order must describe the same orders.
    const checkSales = async () => {
      const report = ok(await owner.rpc('report_data', { p_from: day(-30), p_to: day(30) }))
      const orders = ok(await t.service.from('orders').select('total, status, payment_status').neq('status', 'awaiting_payment'))
      const sales = orders.filter((o) => o.status !== 'cancelled' && o.payment_status !== 'refunded' && (o.status === 'completed' || o.payment_status === 'paid'))
      const total = sales.reduce((sum, o) => sum + Number(o.total), 0)
      assert.equal(Number(report.restaurant_revenue), total)
      assert.equal(Number(report.average_order), Math.round((total / sales.length) * 100) / 100)
      return total
    }

    // Paid online but not completed, with a total unlike any other test order.
    const order = ok(await anon.rpc('place_order', { p: orderPayload({ payment_method: 'online', items: [{ id: DISH.naan, quantity: 17 }] }) }))
    const created = await anon.functions.invoke('payments', { body: { action: 'create', kind: 'order', token: order.tracking_token } })
    assert.equal(created.error, null, created.error && (await created.error.context.text()))
    const { provider_order_id, amount } = created.data
    const verified = await anon.functions.invoke('payments', { body: { action: 'verify', ...paidResponse(provider_order_id) } })
    assert.equal(verified.error, null, verified.error && (await verified.error.context.text()))
    const before = await checkSales()

    const row = ok(await t.service.from('orders').select('id').eq('tracking_token', order.tracking_token).single())
    ok(await owner.rpc('update_order_status', { p_order_id: row.id, p_status: 'completed' }))
    assert.equal(await checkSales(), before)

    const refund = async (refundStatus) => {
      const entity = { id: 'pay_refund1', order_id: provider_order_id, amount, refund_status: refundStatus }
      const body = JSON.stringify({ event: 'refund.processed', payload: { payment: { entity } } })
      const headers = { apikey: t.anonKey, 'x-razorpay-signature': sign('whsec_test', body) }
      assert.equal((await fetch(`${t.url}/functions/v1/razorpay-webhook`, { method: 'POST', headers, body })).status, 200)
      return ok(await anon.rpc('get_order', { p_token: order.tracking_token })).payment_status
    }
    assert.equal(await refund('partial'), 'paid')
    assert.equal(await checkSales(), before)
    assert.equal(await refund('full'), 'refunded')
    assert.equal(await checkSales(), before - Number(order.total))
  })
})

describe('starter content', () => {
  it('can be removed by the owner in one step', async () => {
    ok(await owner.rpc('remove_sample_content'))
    const menu = ok(await anon.rpc('get_menu'))
    // Rajma Chawal's price was edited by a manager above, so it now counts as real content.
    assert.deepEqual(menu.items.map((i) => i.id), [DISH.rajma])
    const rooms = ok(await anon.rpc('get_rooms'))
    assert.ok(rooms.every((r) => r.id !== 'b0000000-0000-4000-8000-000000000003'))
    const stats = ok(await owner.rpc('dashboard_stats'))
    assert.deepEqual(stats.sample, { items: 0, rooms: 0, gallery: 0 })
  })
})

describe('accounts', () => {
  it('signs staff in with their role', async () => {
    const c = await t.signedIn('manager')
    const me = ok(await c.from('admin_users').select('role, email').single())
    assert.deepEqual(me, { role: 'manager', email: accounts.manager.email })
  })
})
