-- Season Forever — staff actions on orders, bookings, reservations and payments.

-- ─────────────────────────────────────────────────────────────────────────────
-- Staff actions
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function private.order_rank(p_status text)
returns integer language sql immutable set search_path = '' as $$
  select case p_status
    when 'awaiting_payment' then 0 when 'received' then 1 when 'accepted' then 2 when 'preparing' then 3
    when 'ready' then 4 when 'out_for_delivery' then 4 when 'completed' then 5 else 9 end
$$;

create or replace function public.update_order_status(p_order_id uuid, p_status text, p_note text default '', p_eta integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  v_note text := private.clean_text(p_note, 300);
begin
  perform private.require_staff();
  select * into o from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Order not found.';
  end if;
  if o.status = p_status then
    return jsonb_build_object('ok', true, 'status', o.status);
  end if;
  if o.status in ('completed', 'cancelled') then
    raise exception 'This order is already %.', o.status;
  end if;
  if p_status not in ('accepted', 'preparing', 'ready', 'out_for_delivery', 'completed', 'cancelled') then
    raise exception 'Unknown status.';
  end if;
  if p_status <> 'cancelled' then
    if o.status = 'awaiting_payment' then
      raise exception 'This order is waiting for online payment.';
    end if;
    if private.order_rank(p_status) <= private.order_rank(o.status) then
      raise exception 'An order cannot move back to an earlier step.';
    end if;
    if p_status = 'ready' and o.order_type <> 'takeaway' then
      raise exception 'Delivery orders are marked "Out for delivery".';
    end if;
    if p_status = 'out_for_delivery' and o.order_type <> 'delivery' then
      raise exception 'Takeaway orders are marked "Ready for pickup".';
    end if;
  end if;

  update public.orders set
    status = p_status,
    status_note = v_note,
    estimated_minutes = coalesce(p_eta, estimated_minutes),
    accepted_at = case when p_status <> 'cancelled' then coalesce(accepted_at, now()) else accepted_at end,
    completed_at = case when p_status = 'completed' then now() else completed_at end,
    cancelled_at = case when p_status = 'cancelled' then now() else cancelled_at end
  where id = o.id
  returning * into o;

  -- Cash is collected when a cash order is completed.
  if p_status = 'completed' and o.payment_status = 'unpaid' and o.payment_method in ('cod', 'counter') then
    update public.orders set payment_status = 'paid' where id = o.id;
    insert into public.payments (order_id, provider, amount, currency, status, verified_via, recorded_by)
    values (o.id, 'cash', o.total, o.currency, 'paid', 'manual', auth.uid());
  end if;

  insert into public.order_status_history (order_id, status, note, changed_by) values (o.id, p_status, v_note, auth.uid());
  return jsonb_build_object('ok', true, 'status', p_status);
end $$;

create or replace function public.record_payment(p_order_id uuid default null, p_booking_id uuid default null, p_method text default 'cash')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_amount numeric;
  v_currency text;
  v_status text;
begin
  perform private.require_staff();
  if p_method not in ('cash', 'upi', 'card', 'bank') then
    raise exception 'Unknown payment method.';
  end if;
  if p_order_id is not null then
    select total, currency, payment_status into v_amount, v_currency, v_status from public.orders where id = p_order_id for update;
    if not found then raise exception 'Order not found.'; end if;
    if v_status = 'paid' then raise exception 'This order is already marked as paid.'; end if;
    update public.orders set payment_status = 'paid' where id = p_order_id;
  elsif p_booking_id is not null then
    select total, currency, payment_status into v_amount, v_currency, v_status from public.room_bookings where id = p_booking_id for update;
    if not found then raise exception 'Booking not found.'; end if;
    if v_status = 'paid' then raise exception 'This booking is already marked as paid.'; end if;
    update public.room_bookings set payment_status = 'paid' where id = p_booking_id;
  else
    raise exception 'Nothing to record a payment for.';
  end if;
  insert into public.payments (order_id, booking_id, provider, amount, currency, status, verified_via, recorded_by)
  values (p_order_id, p_booking_id, p_method, v_amount, v_currency, 'paid', 'manual', auth.uid());
  return jsonb_build_object('ok', true);
end $$;

create or replace function private.assign_nights(p_booking public.room_bookings)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_unit integer;
begin
  select u.unit_no into v_unit
  from public.rooms r
  cross join lateral generate_series(1, r.units) as u(unit_no)
  where r.id = p_booking.room_id
    and not exists (
      select 1 from public.room_nights n
      where n.room_id = p_booking.room_id and n.unit_no = u.unit_no
        and n.night >= p_booking.check_in and n.night < p_booking.check_out)
  order by u.unit_no
  limit 1;
  if v_unit is null then
    raise exception 'Double booking prevented: this room is already booked for those dates.' using errcode = '23P01';
  end if;
  begin
    insert into public.room_nights (room_id, unit_no, night, booking_id)
    select p_booking.room_id, v_unit, g.night::date, p_booking.id
    from generate_series(p_booking.check_in::timestamp, (p_booking.check_out - 1)::timestamp, interval '1 day') as g(night);
  exception when unique_violation then
    raise exception 'Double booking prevented: this room is already booked for those dates.' using errcode = '23P01';
  end;
  return v_unit;
end $$;

create or replace function public.update_booking_status(p_booking_id uuid, p_status text, p_note text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  b public.room_bookings;
  v_note text := private.clean_text(p_note, 300);
  v_today date := private.local_today();
  v_unit integer;
begin
  perform private.require_staff();
  select * into b from public.room_bookings where id = p_booking_id for update;
  if not found then
    raise exception 'Booking not found.';
  end if;
  perform 1 from public.rooms where id = b.room_id for update;

  if b.status = p_status then
    return jsonb_build_object('ok', true, 'status', b.status);
  end if;

  if p_status = 'confirmed' and b.status = 'pending' then
    if b.check_out <= v_today then
      raise exception 'These dates have already passed.';
    end if;
    -- Confirmed stays are the hard limit (other pending requests are only soft holds, the admin
    -- chooses which one to approve). assign_nights() refuses if every room is taken on any night.
    v_unit := private.assign_nights(b);
    update public.room_bookings set status = 'confirmed', unit_no = v_unit, confirmed_at = now(), hold_expires_at = null, status_note = v_note
    where id = b.id;
  elsif (p_status = 'rejected' and b.status = 'pending') or (p_status = 'cancelled' and b.status in ('pending', 'confirmed')) then
    delete from public.room_nights where booking_id = b.id;
    update public.room_bookings set status = p_status, cancelled_at = now(), hold_expires_at = null, status_note = v_note
    where id = b.id;
  elsif p_status = 'checked_in' and b.status = 'confirmed' then
    if b.check_in > v_today + 1 then
      raise exception 'This guest is not due to arrive yet.';
    end if;
    update public.room_bookings set status = 'checked_in', checked_in_at = now(), status_note = v_note where id = b.id;
  elsif p_status = 'checked_out' and b.status in ('checked_in', 'confirmed') then
    -- an early departure releases the remaining nights for new guests
    delete from public.room_nights where booking_id = b.id and night >= v_today;
    update public.room_bookings set status = 'checked_out', checked_out_at = now(), status_note = v_note where id = b.id;
  else
    raise exception 'A % booking cannot be marked as %.', replace(b.status, '_', ' '), replace(p_status, '_', ' ');
  end if;
  return jsonb_build_object('ok', true, 'status', p_status);
end $$;

create or replace function public.modify_booking(
  p_booking_id uuid, p_room_id uuid, p_check_in date, p_check_out date, p_adults integer, p_children integer,
  p_nightly_rate numeric default null, p_note text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  b public.room_bookings;
  r public.rooms;
  v_quote jsonb;
  v_unit integer;
  v_today date := private.local_today();
  v_rate numeric := p_nightly_rate;
begin
  perform private.require_staff();
  select * into b from public.room_bookings where id = p_booking_id for update;
  if not found then
    raise exception 'Booking not found.';
  end if;
  if b.status not in ('pending', 'confirmed', 'checked_in') then
    raise exception 'A % booking can no longer be changed.', replace(b.status, '_', ' ');
  end if;
  perform 1 from public.rooms where id in (b.room_id, p_room_id) order by id for update;
  select * into r from public.rooms where id = p_room_id;
  if not found then
    raise exception 'Room not found.';
  end if;
  if p_check_in is null or p_check_out is null or p_check_out <= p_check_in then
    raise exception 'Check-out must be after check-in.';
  end if;
  if p_check_out - p_check_in > 90 then
    raise exception 'Stays can be at most 90 nights.';
  end if;
  if b.status <> 'checked_in' and p_check_in < v_today and p_check_in <> b.check_in then
    raise exception 'Check-in date cannot be in the past.';
  end if;
  if b.source <> 'block' and (p_adults < 1 or p_adults > r.max_adults or p_children < 0 or p_children > r.max_children
     or p_adults + p_children > r.max_guests) then
    raise exception 'This room sleeps up to % guests (% adults, % children).', r.max_guests, r.max_adults, r.max_children;
  end if;
  if v_rate is null and r.id = b.room_id then
    v_rate := b.nightly_rate;  -- keep the agreed rate unless the room changes
  end if;
  if b.source = 'block' then
    v_rate := 0;
  end if;

  if b.status in ('confirmed', 'checked_in') then
    delete from public.room_nights where booking_id = b.id;
    b.room_id := r.id;
    b.check_in := p_check_in;
    b.check_out := p_check_out;
    v_unit := private.assign_nights(b);  -- raises (and rolls back everything) if the new dates are taken
  else
    if private.available_units(r.id, p_check_in, p_check_out, b.id) < 1 then
      raise exception 'Double booking prevented: this room is already booked for those dates.' using errcode = '23P01';
    end if;
  end if;

  v_quote := private.stay_quote(r, p_check_in, p_check_out, v_rate);
  update public.room_bookings set
    room_id = r.id, check_in = p_check_in, check_out = p_check_out, adults = p_adults, children = p_children,
    unit_no = coalesce(v_unit, unit_no),
    nightly_rate = (v_quote ->> 'nightly_rate')::numeric,
    subtotal = (v_quote ->> 'subtotal')::numeric,
    discount = (v_quote ->> 'discount')::numeric,
    tax = (v_quote ->> 'tax')::numeric,
    total = (v_quote ->> 'total')::numeric,
    status_note = private.clean_text(p_note, 300)
  where id = b.id;
  return jsonb_build_object('ok', true, 'total', (v_quote ->> 'total')::numeric);
end $$;

-- Walk-in and phone bookings entered by staff (confirmed immediately).
create or replace function public.create_booking_admin(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r public.rooms;
  b public.room_bookings;
  v_in date;
  v_out date;
  v_adults integer;
  v_children integer;
  v_rate numeric;
  v_name text;
  v_phone text := '';
  v_email text;
  v_quote jsonb;
  v_unit integer;
begin
  perform private.require_staff();
  begin
    v_in := (p ->> 'check_in')::date;
    v_out := (p ->> 'check_out')::date;
    v_adults := coalesce((p ->> 'adults')::integer, 1);
    v_children := coalesce((p ->> 'children')::integer, 0);
    v_rate := nullif(p ->> 'nightly_rate', '')::numeric;
  exception when others then
    raise exception 'Please check the dates, guests and rate.';
  end;
  select * into r from public.rooms where id = (p ->> 'room_id')::uuid for update;
  if not found then
    raise exception 'Room not found.';
  end if;
  if v_in is null or v_out is null or v_out <= v_in or v_out - v_in > 90 then
    raise exception 'Please choose valid dates.';
  end if;
  if v_in < private.local_today() - 1 then
    raise exception 'Check-in date cannot be in the past.';
  end if;
  if v_adults < 1 or v_adults + v_children > r.max_guests then
    raise exception 'This room sleeps up to % guests.', r.max_guests;
  end if;
  v_name := private.require_name(p ->> 'name');
  if coalesce(btrim(p ->> 'phone'), '') <> '' then
    v_phone := private.require_phone(p ->> 'phone');
  end if;
  v_email := private.clean_email(p ->> 'email');
  if private.available_units(r.id, v_in, v_out) < 1 then
    raise exception 'Double booking prevented: this room is already booked or held for those dates.' using errcode = '23P01';
  end if;
  v_quote := private.stay_quote(r, v_in, v_out, v_rate);
  insert into public.room_bookings (
    room_id, customer_id, guest_name, guest_phone, guest_email, check_in, check_out, adults, children, special_requests,
    nightly_rate, subtotal, discount, tax, total, currency, offer_title, status, source, confirmed_at)
  values (
    r.id, case when v_phone <> '' then private.upsert_customer(v_name, v_phone, v_email) end, v_name, v_phone, nullif(v_email, ''),
    v_in, v_out, v_adults, v_children, private.clean_text(p ->> 'special_requests', 600),
    (v_quote ->> 'nightly_rate')::numeric, (v_quote ->> 'subtotal')::numeric, (v_quote ->> 'discount')::numeric,
    (v_quote ->> 'tax')::numeric, (v_quote ->> 'total')::numeric, v_quote ->> 'currency', v_quote ->> 'offer_title',
    'confirmed', 'admin', now())
  returning * into b;
  v_unit := private.assign_nights(b);
  update public.room_bookings set unit_no = v_unit where id = b.id;
  return jsonb_build_object('ok', true, 'id', b.id, 'booking_no', b.booking_no);
end $$;

-- Take rooms off sale (maintenance, owner use, offline arrangements).
create or replace function public.block_room_dates(p_room_id uuid, p_from date, p_to date, p_units integer default 1, p_reason text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  b public.room_bookings;
  r public.rooms;
  i integer;
  v_unit integer;
begin
  perform private.require_staff('owner', 'manager');
  select * into r from public.rooms where id = p_room_id for update;
  if not found then
    raise exception 'Room not found.';
  end if;
  if p_from is null or p_to is null or p_to <= p_from or p_to - p_from > 366 then
    raise exception 'Please choose valid dates (up to one year).';
  end if;
  if p_units < 1 or p_units > r.units then
    raise exception 'This room type has % room(s).', r.units;
  end if;
  if private.available_units(r.id, p_from, p_to) < p_units then
    raise exception 'Those dates already have bookings or requests. Resolve them first.' using errcode = '23P01';
  end if;
  for i in 1..p_units loop
    insert into public.room_bookings (room_id, guest_name, check_in, check_out, adults, currency, status, source, confirmed_at)
    values (r.id, coalesce(nullif(private.clean_text(p_reason, 80), ''), 'Blocked'), p_from, p_to, 0,
            (select currency_code from public.business_settings where id = 1), 'confirmed', 'block', now())
    returning * into b;
    v_unit := private.assign_nights(b);
    update public.room_bookings set unit_no = v_unit where id = b.id;
  end loop;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.update_reservation_status(p_id uuid, p_status text, p_note text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.table_reservations;
begin
  perform private.require_staff();
  select * into t from public.table_reservations where id = p_id for update;
  if not found then
    raise exception 'Reservation not found.';
  end if;
  if not ((t.status = 'pending' and p_status in ('confirmed', 'declined', 'cancelled'))
       or (t.status = 'confirmed' and p_status in ('seated', 'no_show', 'cancelled'))
       or (t.status = 'seated' and p_status = 'completed')) then
    raise exception 'A % reservation cannot be marked as %.', replace(t.status, '_', ' '), replace(p_status, '_', ' ');
  end if;
  update public.table_reservations set status = p_status, status_note = private.clean_text(p_note, 300) where id = p_id;
  return jsonb_build_object('ok', true, 'status', p_status);
end $$;

create or replace function public.set_item_sold_out(p_item_id uuid, p_sold_out boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_staff();
  update public.food_items set is_sold_out = p_sold_out where id = p_item_id;
  if not found then
    raise exception 'Dish not found.';
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.set_payment_secrets(p_key_secret text default null, p_webhook_secret text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_staff('owner');
  update public.payment_secrets set
    razorpay_key_secret = case when p_key_secret is null then razorpay_key_secret else btrim(p_key_secret) end,
    razorpay_webhook_secret = case when p_webhook_secret is null then razorpay_webhook_secret else btrim(p_webhook_secret) end,
    updated_at = now()
  where id = 1;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.payment_secrets_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s public.payment_secrets;
begin
  perform private.require_staff('owner', 'manager');
  select * into s from public.payment_secrets where id = 1;
  return jsonb_build_object(
    'has_key_secret', coalesce(s.razorpay_key_secret, '') <> '',
    'has_webhook_secret', coalesce(s.razorpay_webhook_secret, '') <> '');
end $$;

-- Called only by the payment Edge Functions after Razorpay signatures are verified.
create or replace function public.apply_payment_result(
  p_provider_order_id text, p_provider_payment_id text, p_status text, p_via text, p_error text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  pm public.payments;
  o public.orders;
begin
  select * into pm from public.payments where provider_order_id = p_provider_order_id for update;
  if not found then
    raise exception 'Unknown payment order.';
  end if;
  if p_status = 'paid' then
    if pm.status <> 'paid' then
      update public.payments set status = 'paid', provider_payment_id = p_provider_payment_id, verified_via = p_via, error = ''
      where id = pm.id;
    end if;
    if pm.order_id is not null then
      select * into o from public.orders where id = pm.order_id for update;
      if o.payment_status <> 'paid' then
        update public.orders set
          payment_status = 'paid',
          status = case when status = 'awaiting_payment' then 'received' else status end,
          placed_at = case when status = 'awaiting_payment' then now() else placed_at end
        where id = o.id;
        insert into public.order_status_history (order_id, status, note)
        values (o.id, case when o.status = 'awaiting_payment' then 'received' else o.status end,
                case when o.status = 'cancelled' then 'Payment received after cancellation — refund required' else 'Online payment verified' end);
      end if;
    elsif pm.booking_id is not null then
      update public.room_bookings set payment_status = 'paid' where id = pm.booking_id and payment_status <> 'paid';
    end if;
  elsif p_status = 'failed' and pm.status = 'created' then
    update public.payments set status = 'failed', provider_payment_id = p_provider_payment_id, error = left(coalesce(p_error, ''), 300)
    where id = pm.id;
  elsif p_status = 'refunded' then
    update public.payments set status = 'refunded' where id = pm.id;
    update public.orders set payment_status = 'refunded' where id = pm.order_id;
    update public.room_bookings set payment_status = 'refunded' where id = pm.booking_id;
  end if;
  return jsonb_build_object('ok', true, 'order_id', pm.order_id, 'booking_id', pm.booking_id);
end $$;
