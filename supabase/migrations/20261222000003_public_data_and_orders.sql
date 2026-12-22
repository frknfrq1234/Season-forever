-- Season Forever — public website data and food orders.

-- ─────────────────────────────────────────────────────────────────────────────
-- Public catalogue
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.get_menu()
returns jsonb language sql stable security definer set search_path = '' as $$
  with today as (select private.local_today() as d),
  cats as (
    select * from public.food_categories where is_active
  ),
  items as (
    select i.*, d.final_price, d.offer_title, d.offer_badge
    from public.food_items i
    join cats c on c.id = i.category_id
    cross join today t
    cross join lateral private.item_deal(i.id, i.category_id, i.price, t.d) d
    where i.is_available
  )
  select jsonb_build_object(
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'slug', slug, 'description', description, 'image_url', image_url)
                       order by sort_order, name) from cats), '[]'::jsonb),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'category_id', category_id, 'name', name, 'description', description,
        'price', price, 'final_price', final_price, 'offer_title', offer_title, 'offer_badge', offer_badge,
        'image_url', image_url, 'is_veg', is_veg, 'is_spicy', is_spicy, 'is_sold_out', is_sold_out, 'is_featured', is_featured)
        order by sort_order, name) from items), '[]'::jsonb)
  )
$$;

create or replace function private.room_json(r public.rooms)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id, 'slug', r.slug, 'name', r.name, 'summary', r.summary, 'description', r.description,
    'price_per_night', r.price_per_night, 'max_adults', r.max_adults, 'max_children', r.max_children,
    'max_guests', r.max_guests, 'bed_type', r.bed_type, 'size_sqm', r.size_sqm,
    'facilities', to_jsonb(r.facilities), 'images', to_jsonb(r.images), 'is_available', r.is_available,
    'units', r.units)
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Availability
-- ─────────────────────────────────────────────────────────────────────────────
-- Units of a room that can still be sold for the whole stay [check_in, check_out).
-- Confirmed stays occupy a specific unit; unexpired pending requests hold one unit each.
create or replace function private.available_units(p_room uuid, p_check_in date, p_check_out date, p_exclude uuid default null)
returns integer language sql stable security definer set search_path = '' as $$
  with free as (
    select count(*) as c
    from public.rooms r
    cross join lateral generate_series(1, r.units) as u(unit_no)
    where r.id = p_room
      and not exists (
        select 1 from public.room_nights n
        where n.room_id = p_room and n.unit_no = u.unit_no
          and n.night >= p_check_in and n.night < p_check_out
          and n.booking_id is distinct from p_exclude)
  ),
  held as (
    select coalesce(max(per_night.cnt), 0) as c
    from (
      select (
        select count(*) from public.room_bookings b
        where b.room_id = p_room and b.status = 'pending' and b.hold_expires_at > now()
          and b.check_in <= g.night::date and b.check_out > g.night::date
          and b.id is distinct from p_exclude
      ) as cnt
      from generate_series(p_check_in::timestamp, (p_check_out - 1)::timestamp, interval '1 day') as g(night)
    ) per_night
  )
  select greatest(free.c - held.c, 0)::integer from free, held
$$;

create or replace function private.validate_stay(p_check_in date, p_check_out date)
returns void language plpgsql stable security definer set search_path = '' as $$
declare
  s public.business_settings;
  v_today date := private.local_today();
begin
  select * into s from public.business_settings where id = 1;
  if p_check_in is null or p_check_out is null then
    raise exception 'Please choose your check-in and check-out dates.';
  end if;
  if p_check_in < v_today then
    raise exception 'Check-in date cannot be in the past.';
  end if;
  if p_check_out <= p_check_in then
    raise exception 'Check-out must be after check-in.';
  end if;
  if p_check_out - p_check_in > 30 then
    raise exception 'For stays longer than 30 nights, please contact us directly.';
  end if;
  if p_check_in > v_today + s.max_advance_days then
    raise exception 'We accept bookings up to % days in advance.', s.max_advance_days;
  end if;
end $$;

create or replace function private.stay_quote(p_room public.rooms, p_check_in date, p_check_out date, p_rate_override numeric default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  s public.business_settings;
  deal record;
  v_offer text;  -- a staff-entered rate never carries an offer
  v_nights integer := p_check_out - p_check_in;
  v_rate numeric;
  v_base numeric;
  v_subtotal numeric;
  v_discount numeric := 0;
  v_net numeric;
  v_tax numeric;
  v_total numeric;
begin
  select * into s from public.business_settings where id = 1;
  if p_rate_override is not null then
    v_base := p_rate_override;
    v_rate := p_rate_override;
  else
    select * into deal from private.room_deal(p_room.id, p_room.price_per_night, p_check_in);
    v_base := p_room.price_per_night;
    v_rate := deal.final_rate;
    v_offer := deal.offer_title;
  end if;
  v_subtotal := v_base * v_nights;
  v_discount := (v_base - v_rate) * v_nights;
  v_net := v_subtotal - v_discount;
  if s.prices_include_tax then
    v_tax := round(v_net - v_net * 100 / (100 + s.room_tax_rate), 2);
    v_total := v_net;
  else
    v_tax := round(v_net * s.room_tax_rate / 100, 2);
    v_total := v_net + v_tax;
  end if;
  return jsonb_build_object(
    'nights', v_nights,
    'base_rate', v_base,
    'nightly_rate', v_rate,
    'subtotal', round(v_subtotal, 2),
    'discount', round(v_discount, 2),
    'tax', v_tax,
    'tax_label', s.tax_label,
    'tax_rate', s.room_tax_rate,
    'prices_include_tax', s.prices_include_tax,
    'total', round(v_total, 2),
    'currency', s.currency_code,
    'offer_title', v_offer
  );
end $$;

create or replace function public.get_rooms()
returns jsonb language sql stable security definer set search_path = '' as $$
  with today as (select private.local_today() as d)
  select coalesce(jsonb_agg(
    private.room_json(r) || jsonb_build_object(
      'rate', deal.final_rate,
      'offer_title', deal.offer_title,
      'available_tonight', case when r.is_available then private.available_units(r.id, t.d, t.d + 1) else 0 end)
    order by r.sort_order, r.price_per_night, r.name), '[]'::jsonb)
  from public.rooms r
  cross join today t
  cross join lateral private.room_deal(r.id, r.price_per_night, t.d) deal
  where r.is_active
$$;

create or replace function public.search_rooms(p_check_in date, p_check_out date, p_adults integer default 2, p_children integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  perform private.validate_stay(p_check_in, p_check_out);
  select coalesce(jsonb_agg(
    private.room_json(r) || jsonb_build_object(
      'available_units', case when r.is_available then private.available_units(r.id, p_check_in, p_check_out) else 0 end,
      'fits', coalesce(p_adults, 1) <= r.max_adults and coalesce(p_children, 0) <= r.max_children
              and coalesce(p_adults, 1) + coalesce(p_children, 0) <= r.max_guests,
      'quote', private.stay_quote(r, p_check_in, p_check_out))
    order by r.sort_order, r.price_per_night, r.name), '[]'::jsonb)
  into result
  from public.rooms r
  where r.is_active;
  return result;
end $$;

-- Dates on which a room is fully booked (for greying out the calendar).
create or replace function public.room_unavailable_dates(p_room_id uuid, p_from date, p_to date)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(d::date order by d), '[]'::jsonb)
  from public.rooms r
  cross join lateral generate_series(
    greatest(p_from, private.local_today())::timestamp,
    least(p_to, greatest(p_from, private.local_today()) + 400)::timestamp,
    interval '1 day') as d
  where r.id = p_room_id and r.is_active
    and (not r.is_available or private.available_units(r.id, d::date, d::date + 1) = 0)
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Guest-facing actions
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function private.mask_phone(p text)
returns text language sql immutable set search_path = '' as $$
  select case when coalesce(p, '') = '' then '' else '••••••' || right(p, 4) end
$$;

create or replace function private.order_receipt(o public.orders)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'order_no', o.order_no, 'tracking_token', o.tracking_token, 'total', o.total,
    'currency', o.currency, 'status', o.status, 'payment_method', o.payment_method,
    'payment_status', o.payment_status)
$$;

create or replace function public.quote_order(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  return private.price_cart(p -> 'items', coalesce(p ->> 'order_type', 'takeaway'));
end $$;

create or replace function public.place_order(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s public.business_settings;
  pay public.payment_settings;
  o public.orders;
  v_request uuid;
  v_name text;
  v_phone text;
  v_type text := coalesce(p ->> 'order_type', '');
  v_method text := coalesce(p ->> 'payment_method', '');
  v_address text := private.clean_text(p ->> 'delivery_address', 400);
  v_landmark text := private.clean_text(p ->> 'landmark', 120);
  v_notes text := private.clean_text(p ->> 'special_instructions', 600);
  v_quote jsonb;
  v_customer uuid;
begin
  if coalesce(p ->> 'website', '') <> '' then  -- honeypot field: real visitors never fill it
    raise exception 'Request rejected.';
  end if;
  begin
    v_request := nullif(p ->> 'client_request_id', '')::uuid;
  exception when others then
    v_request := null;
  end;
  if v_request is not null then
    select * into o from public.orders where client_request_id = v_request;
    if found then
      return private.order_receipt(o);  -- retried request: never create a duplicate order
    end if;
  end if;

  select * into s from public.business_settings where id = 1;
  select * into pay from public.payment_settings where id = 1;

  if not s.accept_online_orders then
    raise exception 'Online ordering is paused at the moment. Please call us to order.';
  end if;
  if not s.accept_orders_outside_hours and not private.is_open_at(s.weekly_hours, private.local_ts()) then
    raise exception 'We are closed right now. Please order during our opening hours.';
  end if;
  if v_type not in ('takeaway', 'delivery') then
    raise exception 'Please choose takeaway or delivery.';
  end if;
  if (v_type = 'delivery' and not s.delivery_enabled) or (v_type = 'takeaway' and not s.takeaway_enabled) then
    raise exception 'Sorry, % is not available right now.', v_type;
  end if;
  if not ((v_method = 'cod' and v_type = 'delivery' and pay.cod_enabled)
       or (v_method = 'counter' and v_type = 'takeaway' and pay.counter_enabled)
       or (v_method = 'online' and pay.online_enabled)) then
    raise exception 'Please choose an available payment method.';
  end if;

  v_name := private.require_name(p ->> 'name');
  v_phone := private.require_phone(p ->> 'phone');
  if v_type = 'delivery' and char_length(v_address) < 8 then
    raise exception 'Please enter your full delivery address.';
  end if;
  if (select count(*) from public.orders
      where customer_phone = v_phone and created_at > now() - interval '1 hour' and status <> 'cancelled') >= 10 then
    raise exception 'Too many orders from this number. Please call us instead.';
  end if;

  v_quote := private.price_cart(p -> 'items', v_type);
  if jsonb_array_length(v_quote -> 'problems') > 0 then
    raise exception '%', v_quote -> 'problems' ->> 0;
  end if;
  if jsonb_array_length(v_quote -> 'lines') = 0 then
    raise exception 'Your cart is empty.';
  end if;

  v_customer := private.upsert_customer(v_name, v_phone, null, case when v_type = 'delivery' then v_address end);

  begin
    insert into public.orders (
      client_request_id, customer_id, customer_name, customer_phone, order_type, delivery_address, landmark,
      special_instructions, payment_method, status, subtotal, discount, tax, delivery_charge, total, currency)
    values (
      v_request, v_customer, v_name, v_phone, v_type,
      case when v_type = 'delivery' then v_address else '' end,
      case when v_type = 'delivery' then v_landmark else '' end,
      v_notes, v_method,
      case when v_method = 'online' then 'awaiting_payment' else 'received' end,
      (v_quote ->> 'subtotal')::numeric, (v_quote ->> 'discount')::numeric, (v_quote ->> 'tax')::numeric,
      (v_quote ->> 'delivery_charge')::numeric, (v_quote ->> 'total')::numeric, v_quote ->> 'currency')
    returning * into o;
  exception when unique_violation then
    select * into o from public.orders where client_request_id = v_request;
    return private.order_receipt(o);
  end;

  insert into public.order_items (order_id, food_item_id, name, is_veg, list_price, unit_price, quantity, line_total, instructions, position)
  select o.id, (l ->> 'id')::uuid, l ->> 'name', (l ->> 'is_veg')::boolean, (l ->> 'list_price')::numeric,
         (l ->> 'unit_price')::numeric, (l ->> 'quantity')::integer, (l ->> 'line_total')::numeric,
         l ->> 'instructions', (l ->> 'position')::integer
  from jsonb_array_elements(v_quote -> 'lines') as l;

  insert into public.order_status_history (order_id, status, note) values (o.id, o.status, 'Order placed on the website');

  return private.order_receipt(o);
end $$;

create or replace function public.get_order(p_token uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'order_no', o.order_no,
    'tracking_token', o.tracking_token,
    'status', o.status,
    'order_type', o.order_type,
    'payment_method', o.payment_method,
    'payment_status', o.payment_status,
    'customer_name', o.customer_name,
    'customer_phone', private.mask_phone(o.customer_phone),
    'delivery_address', o.delivery_address,
    'special_instructions', o.special_instructions,
    'subtotal', o.subtotal, 'discount', o.discount, 'tax', o.tax, 'delivery_charge', o.delivery_charge,
    'total', o.total, 'currency', o.currency,
    'tax_label', (select tax_label from public.business_settings where id = 1),
    'estimated_minutes', o.estimated_minutes,
    'status_note', o.status_note,
    'placed_at', o.placed_at,
    'accepted_at', o.accepted_at,
    'items', (select coalesce(jsonb_agg(jsonb_build_object(
                'name', i.name, 'quantity', i.quantity, 'unit_price', i.unit_price, 'line_total', i.line_total,
                'is_veg', i.is_veg, 'instructions', i.instructions) order by i.position), '[]'::jsonb)
              from public.order_items i where i.order_id = o.id),
    'history', (select coalesce(jsonb_agg(jsonb_build_object('status', h.status, 'at', h.created_at) order by h.created_at, h.id), '[]'::jsonb)
                from public.order_status_history h where h.order_id = o.id))
  from public.orders o
  where o.tracking_token = p_token
$$;
