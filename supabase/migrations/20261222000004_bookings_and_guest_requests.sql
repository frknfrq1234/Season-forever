-- Season Forever — room bookings, table reservations, messages, reviews and guest self-service.

create or replace function public.request_room_booking(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s public.business_settings;
  pay public.payment_settings;
  r public.rooms;
  b public.room_bookings;
  v_request uuid;
  v_room uuid;
  v_in date;
  v_out date;
  v_adults integer;
  v_children integer;
  v_name text;
  v_phone text;
  v_email text;
  v_requests text := private.clean_text(p ->> 'special_requests', 600);
  v_method text := coalesce(nullif(p ->> 'payment_method', ''), 'pay_at_property');
  v_quote jsonb;
  v_customer uuid;
begin
  if coalesce(p ->> 'website', '') <> '' then
    raise exception 'Request rejected.';
  end if;
  begin
    v_request := nullif(p ->> 'client_request_id', '')::uuid;
  exception when others then
    v_request := null;
  end;
  if v_request is not null then
    select * into b from public.room_bookings where client_request_id = v_request;
    if found then
      return jsonb_build_object('booking_no', b.booking_no, 'tracking_token', b.tracking_token, 'status', b.status, 'total', b.total);
    end if;
  end if;

  select * into s from public.business_settings where id = 1;
  select * into pay from public.payment_settings where id = 1;
  if not s.accept_room_bookings then
    raise exception 'Online room booking is paused at the moment. Please contact us.';
  end if;

  begin
    v_room := (p ->> 'room_id')::uuid;
    v_in := (p ->> 'check_in')::date;
    v_out := (p ->> 'check_out')::date;
    v_adults := coalesce((p ->> 'adults')::integer, 1);
    v_children := coalesce((p ->> 'children')::integer, 0);
  exception when others then
    raise exception 'Please check the dates and number of guests.';
  end;
  perform private.validate_stay(v_in, v_out);

  -- Row lock: concurrent requests for the same room are processed one at a time.
  select * into r from public.rooms where id = v_room and is_active for update;
  if not found then
    raise exception 'This room is no longer listed.';
  end if;
  if not r.is_available then
    raise exception 'This room is not available for booking at the moment.';
  end if;
  if v_adults < 1 or v_adults > r.max_adults or v_children < 0 or v_children > r.max_children
     or v_adults + v_children > r.max_guests then
    raise exception 'This room sleeps up to % guests (% adults, % children).', r.max_guests, r.max_adults, r.max_children;
  end if;
  if not ((v_method = 'pay_at_property' and pay.property_enabled) or (v_method = 'online' and pay.online_enabled)) then
    raise exception 'Please choose an available payment method.';
  end if;

  v_name := private.require_name(p ->> 'name');
  v_phone := private.require_phone(p ->> 'phone');
  v_email := private.clean_email(p ->> 'email');

  if (select count(*) from public.room_bookings where guest_phone = v_phone and status = 'pending' and created_at > now() - interval '1 day') >= 5 then
    raise exception 'You already have several pending requests. We will contact you shortly.';
  end if;
  if private.available_units(r.id, v_in, v_out) < 1 then
    raise exception 'Sorry, this room is already booked for some of those dates. Please try other dates.' using errcode = '23P01';
  end if;

  v_quote := private.stay_quote(r, v_in, v_out);
  v_customer := private.upsert_customer(v_name, v_phone, v_email);

  insert into public.room_bookings (
    client_request_id, room_id, customer_id, guest_name, guest_phone, guest_email, check_in, check_out, adults, children,
    special_requests, nightly_rate, subtotal, discount, tax, total, currency, offer_title, payment_method, hold_expires_at)
  values (
    v_request, r.id, v_customer, v_name, v_phone, nullif(v_email, ''), v_in, v_out, v_adults, v_children,
    v_requests, (v_quote ->> 'nightly_rate')::numeric, (v_quote ->> 'subtotal')::numeric, (v_quote ->> 'discount')::numeric,
    (v_quote ->> 'tax')::numeric, (v_quote ->> 'total')::numeric, v_quote ->> 'currency', v_quote ->> 'offer_title',
    v_method, now() + make_interval(hours => s.booking_hold_hours))
  returning * into b;

  return jsonb_build_object('booking_no', b.booking_no, 'tracking_token', b.tracking_token, 'status', b.status, 'total', b.total);
end $$;

create or replace function public.get_booking(p_token uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'booking_no', b.booking_no,
    'tracking_token', b.tracking_token,
    'status', b.status,
    'payment_method', b.payment_method,
    'payment_status', b.payment_status,
    'room_name', r.name,
    'room_slug', r.slug,
    'room_image', r.images[1],
    'check_in', b.check_in,
    'check_out', b.check_out,
    'nights', b.nights,
    'adults', b.adults,
    'children', b.children,
    'nightly_rate', b.nightly_rate,
    'subtotal', b.subtotal, 'discount', b.discount, 'tax', b.tax, 'total', b.total, 'currency', b.currency,
    'offer_title', b.offer_title,
    'guest_name', b.guest_name,
    'guest_phone', private.mask_phone(b.guest_phone),
    'special_requests', b.special_requests,
    'status_note', b.status_note,
    'created_at', b.created_at,
    'check_in_time', s.check_in_time,
    'check_out_time', s.check_out_time,
    'tax_label', s.tax_label,
    'online_enabled', (select online_enabled from public.payment_settings where id = 1))
  from public.room_bookings b
  join public.rooms r on r.id = b.room_id
  cross join public.business_settings s
  where b.tracking_token = p_token and s.id = 1
$$;

create or replace function public.request_table(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s public.business_settings;
  t public.table_reservations;
  v_request uuid;
  v_date date;
  v_time time;
  v_guests integer;
  v_name text;
  v_phone text;
  v_email text;
begin
  if coalesce(p ->> 'website', '') <> '' then
    raise exception 'Request rejected.';
  end if;
  begin
    v_request := nullif(p ->> 'client_request_id', '')::uuid;
  exception when others then
    v_request := null;
  end;
  if v_request is not null then
    select * into t from public.table_reservations where client_request_id = v_request;
    if found then
      return jsonb_build_object('reservation_no', t.reservation_no, 'tracking_token', t.tracking_token);
    end if;
  end if;
  select * into s from public.business_settings where id = 1;
  if not s.table_reservations_enabled then
    raise exception 'Online table reservations are paused. Please call us.';
  end if;
  begin
    v_date := (p ->> 'date')::date;
    v_time := (p ->> 'time')::time;
    v_guests := (p ->> 'guests')::integer;
  exception when others then
    raise exception 'Please choose a date, time and number of guests.';
  end;
  if v_date is null or v_time is null then
    raise exception 'Please choose a date and time.';
  end if;
  if v_date < private.local_today() or (v_date = private.local_today() and v_time < private.local_ts()::time) then
    raise exception 'Please choose a future date and time.';
  end if;
  if v_date > private.local_today() + 90 then
    raise exception 'Table reservations can be made up to 90 days ahead.';
  end if;
  if not private.is_open_at(s.weekly_hours, v_date + v_time) then
    raise exception 'We are closed at that time. Please choose a time within opening hours.';
  end if;
  if v_guests is null or v_guests < 1 or v_guests > 50 then
    raise exception 'For groups larger than 50, please send us an event enquiry.';
  end if;
  v_name := private.require_name(p ->> 'name');
  v_phone := private.require_phone(p ->> 'phone');
  v_email := private.clean_email(p ->> 'email');
  if (select count(*) from public.table_reservations where phone = v_phone and created_at > now() - interval '1 day') >= 5 then
    raise exception 'You already have several reservation requests today. Please call us.';
  end if;
  insert into public.table_reservations (client_request_id, customer_id, name, phone, email, reserve_date, reserve_time, guests, occasion, notes)
  values (v_request, private.upsert_customer(v_name, v_phone, v_email), v_name, v_phone, nullif(v_email, ''), v_date, v_time, v_guests,
          private.clean_text(p ->> 'occasion', 80), private.clean_text(p ->> 'notes', 600))
  returning * into t;
  return jsonb_build_object('reservation_no', t.reservation_no, 'tracking_token', t.tracking_token);
end $$;

create or replace function public.get_reservation(p_token uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'reservation_no', t.reservation_no, 'tracking_token', t.tracking_token, 'status', t.status, 'name', t.name,
    'phone', private.mask_phone(t.phone), 'date', t.reserve_date, 'time', t.reserve_time, 'guests', t.guests,
    'occasion', t.occasion, 'notes', t.notes, 'status_note', t.status_note, 'created_at', t.created_at)
  from public.table_reservations t
  where t.tracking_token = p_token
$$;

create or replace function public.send_message(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_category text := coalesce(nullif(p ->> 'category', ''), 'general');
  v_name text;
  v_phone text := '';
  v_email text;
  v_message text := private.clean_text(p ->> 'message', 4000);
  v_customer uuid;
  v_id uuid;
begin
  if coalesce(p ->> 'website', '') <> '' then
    raise exception 'Request rejected.';
  end if;
  if v_category not in ('general', 'restaurant', 'room', 'group', 'event', 'complaint', 'other') then
    v_category := 'other';
  end if;
  v_name := private.require_name(p ->> 'name');
  v_email := private.clean_email(p ->> 'email');
  if coalesce(btrim(p ->> 'phone'), '') <> '' then
    v_phone := private.require_phone(p ->> 'phone');
  end if;
  if v_phone = '' and v_email = '' then
    raise exception 'Please leave a phone number or email so we can reply.';
  end if;
  if char_length(v_message) < 5 then
    raise exception 'Please write your message.';
  end if;
  if (select count(*) from public.messages
      where created_at > now() - interval '1 hour'
        and ((v_phone <> '' and phone = v_phone) or (v_email <> '' and email = v_email))) >= 5 then
    raise exception 'We have received your messages and will reply soon.';
  end if;
  if v_phone <> '' then
    v_customer := private.upsert_customer(v_name, v_phone, v_email);
  end if;
  insert into public.messages (category, name, phone, email, message, customer_id)
  values (v_category, v_name, v_phone, v_email, v_message, v_customer)
  returning id into v_id;
  return jsonb_build_object('id', v_id);
end $$;

create or replace function public.submit_review(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
  v_phone text := '';
  v_comment text := private.clean_text(p ->> 'comment', 2000);
  v_rating integer;
  v_type text := coalesce(nullif(p ->> 'visit_type', ''), 'dining');
begin
  if coalesce(p ->> 'website', '') <> '' then
    raise exception 'Request rejected.';
  end if;
  begin
    v_rating := (p ->> 'rating')::integer;
  exception when others then
    v_rating := null;
  end;
  if v_rating is null or v_rating < 1 or v_rating > 5 then
    raise exception 'Please choose a star rating.';
  end if;
  v_name := private.require_name(p ->> 'name');
  if coalesce(btrim(p ->> 'phone'), '') <> '' then
    v_phone := private.require_phone(p ->> 'phone');
  end if;
  if char_length(v_comment) < 10 then
    raise exception 'Please tell us a little more about your visit.';
  end if;
  if v_type not in ('dining', 'stay', 'takeaway', 'delivery', 'event') then
    v_type := 'dining';
  end if;
  if v_phone <> '' and (select count(*) from public.reviews where phone = v_phone and created_at > now() - interval '1 day') >= 3 then
    raise exception 'Thank you! We have already received your reviews.';
  end if;
  if (select count(*) from public.reviews where status = 'pending' and created_at > now() - interval '1 hour') >= 40 then
    raise exception 'Please try again a little later.';
  end if;
  insert into public.reviews (customer_name, phone, rating, comment, visit_type)
  values (v_name, v_phone, v_rating, v_comment, v_type);
  return jsonb_build_object('ok', true);
end $$;

-- Guests can cancel a request that has not been acted upon.
create or replace function public.cancel_by_guest(p_kind text, p_token uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if p_kind = 'order' then
    update public.orders set status = 'cancelled', cancelled_at = now(), status_note = 'Cancelled by customer'
    where tracking_token = p_token and status in ('received', 'awaiting_payment') and payment_status <> 'paid';
    if not found then
      raise exception 'This order can no longer be cancelled online. Please call us.';
    end if;
    insert into public.order_status_history (order_id, status, note)
    select id, 'cancelled', 'Cancelled by customer' from public.orders where tracking_token = p_token;
  elsif p_kind = 'booking' then
    update public.room_bookings set status = 'cancelled', cancelled_at = now(), status_note = 'Cancelled by guest'
    where tracking_token = p_token and status = 'pending';
    if not found then
      raise exception 'This booking can no longer be cancelled online. Please contact us.';
    end if;
  elsif p_kind = 'reservation' then
    update public.table_reservations set status = 'cancelled', status_note = 'Cancelled by guest'
    where tracking_token = p_token and status in ('pending', 'confirmed');
    if not found then
      raise exception 'This reservation can no longer be cancelled online. Please call us.';
    end if;
  else
    raise exception 'Unknown request.';
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- Find your own order/booking/reservation again with its reference and mobile number.
create or replace function public.lookup_reference(p_code text, p_phone text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_code text := regexp_replace(upper(coalesce(p_code, '')), '[^0-9A-Z]', '', 'g');
  v_phone text := private.normalize_phone(p_phone);
  v_kind text := 'order';
  v_num bigint;
  v_token uuid;
begin
  if v_code like 'SF%' then
    v_code := substr(v_code, 3);
  end if;
  if v_code like 'R%' then
    v_kind := 'booking';
    v_code := substr(v_code, 2);
  elsif v_code like 'T%' then
    v_kind := 'reservation';
    v_code := substr(v_code, 2);
  end if;
  if v_code !~ '^[0-9]{1,12}$' or length(v_phone) < 10 then
    raise exception 'Enter your reference (for example SF-1001) and mobile number.';
  end if;
  v_num := v_code::bigint;
  if v_kind = 'order' then
    select tracking_token into v_token from public.orders where order_no = v_num and customer_phone = v_phone;
  elsif v_kind = 'booking' then
    select tracking_token into v_token from public.room_bookings where booking_no = v_num and guest_phone = v_phone;
  else
    select tracking_token into v_token from public.table_reservations where reservation_no = v_num and phone = v_phone;
  end if;
  if v_token is null then
    raise exception 'We could not find that reference for this mobile number.';
  end if;
  return jsonb_build_object('kind', v_kind, 'token', v_token);
end $$;

-- Approved reviews for the public site (phone numbers are never exposed).
create or replace function public.get_reviews(p_limit integer default 12)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'count', (select count(*) from public.reviews where status = 'approved'),
    'average', (select coalesce(round(avg(rating), 1), 0) from public.reviews where status = 'approved'),
    'reviews', (select coalesce(jsonb_agg(to_jsonb(x) order by x.is_featured desc, x.created_at desc), '[]'::jsonb) from (
      select id, customer_name, rating, comment, visit_type, reply, is_featured, created_at
      from public.reviews where status = 'approved'
      order by is_featured desc, created_at desc
      limit least(greatest(coalesce(p_limit, 12), 1), 100)) x))
$$;

-- A signed-in staff member confirms they replaced their temporary password.
create or replace function public.complete_password_change()
returns void language sql security definer set search_path = '' as $$
  update public.admin_users set must_change_password = false where user_id = auth.uid()
$$;
