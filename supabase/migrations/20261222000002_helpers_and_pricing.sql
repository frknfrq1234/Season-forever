-- Season Forever — business logic: shared helpers and server-side pricing.
-- Every price, availability check and status change happens here, inside the database.
-- The browser never supplies prices and never writes orders or bookings directly.

-- ─────────────────────────────────────────────────────────────────────────────
-- Staff role helpers
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function private.staff_role()
returns text language sql stable security definer set search_path = '' as $$
  select role from public.admin_users where user_id = (select auth.uid()) and is_active
$$;

create or replace function private.is_staff()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.staff_role() is not null
$$;

create or replace function private.has_role(variadic p_roles text[])
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(private.staff_role() = any (p_roles), false)
$$;

create or replace function private.require_staff(variadic p_roles text[] default array['owner', 'manager', 'staff'])
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_role(variadic p_roles) then
    raise exception 'You do not have permission to do this.' using errcode = '42501';
  end if;
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Input hygiene & time helpers
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function private.clean_text(p text, p_max integer)
returns text language sql immutable set search_path = '' as $$
  select left(btrim(regexp_replace(coalesce(p, ''), '[\x01-\x08\x0B\x0C\x0E-\x1F\x7F]', '', 'g')), p_max)
$$;

create or replace function private.normalize_phone(p text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  raw text := btrim(coalesce(p, ''));
  d text := regexp_replace(raw, '[^0-9]', '', 'g');
  cc text;
begin
  if d like '00%' then
    d := substr(d, 3);
  elsif length(d) = 11 and left(d, 1) = '0' then
    d := substr(d, 2);
  end if;
  if length(d) = 10 and left(raw, 1) <> '+' then
    select phone_country_code into cc from public.business_settings where id = 1;
    d := coalesce(cc, '91') || d;
  end if;
  return d;
end $$;

create or replace function private.require_phone(p text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare d text := private.normalize_phone(p);
begin
  if length(d) < 10 or length(d) > 15 then
    raise exception 'Please enter a valid mobile number.';
  end if;
  return d;
end $$;

create or replace function private.require_name(p text)
returns text language plpgsql immutable set search_path = '' as $$
declare n text := private.clean_text(p, 80);
begin
  if char_length(n) < 2 then
    raise exception 'Please enter your name.';
  end if;
  return n;
end $$;

create or replace function private.clean_email(p text)
returns text language plpgsql immutable set search_path = '' as $$
declare e text := lower(private.clean_text(p, 160));
begin
  if e <> '' and e !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Please enter a valid email address.';
  end if;
  return e;
end $$;

create or replace function private.local_ts()
returns timestamp language sql stable security definer set search_path = '' as $$
  select now() at time zone coalesce((select timezone from public.business_settings where id = 1), 'Asia/Kolkata')
$$;

create or replace function private.local_today()
returns date language sql stable security definer set search_path = '' as $$
  select private.local_ts()::date
$$;

create or replace function private.is_open_at(p_hours jsonb, p_ts timestamp)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  t time := p_ts::time;
  d jsonb;
  o time;
  c time;
begin
  d := p_hours -> lower(to_char(p_ts, 'Dy'));
  if d is not null and not coalesce((d ->> 'closed')::boolean, false) then
    o := (d ->> 'open')::time;
    c := (d ->> 'close')::time;
    if (c > o and t >= o and t < c) or (c <= o and t >= o) then
      return true;
    end if;
  end if;
  -- yesterday's hours that run past midnight
  d := p_hours -> lower(to_char(p_ts - interval '1 day', 'Dy'));
  if d is not null and not coalesce((d ->> 'closed')::boolean, false) then
    o := (d ->> 'open')::time;
    c := (d ->> 'close')::time;
    if c <= o and t < c then
      return true;
    end if;
  end if;
  return false;
end $$;

create or replace function private.upsert_customer(p_name text, p_phone text, p_email text default null, p_address text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.customers as c (name, phone, email, address)
  values (p_name, p_phone, nullif(p_email, ''), nullif(p_address, ''))
  on conflict (phone) do update set
    email = coalesce(c.email, excluded.email),
    address = coalesce(excluded.address, c.address),
    last_activity_at = now()
  returning id into v_id;
  return v_id;
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Offers & pricing
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function private.item_deal(p_item_id uuid, p_category_id uuid, p_price numeric, p_on date)
returns table (final_price numeric, offer_title text, offer_badge text)
language sql stable security definer set search_path = '' as $$
  select coalesce(best.final_price, p_price), best.title, best.badge
  from (select 1) base
  left join lateral (
    select
      case when o.discount_type = 'percent' then round(p_price * (1 - o.discount_value / 100), 2)
           else greatest(p_price - o.discount_value, 0) end as final_price,
      o.title,
      o.badge
    from public.offers o
    where o.is_active
      and o.discount_value > 0
      and (o.starts_on is null or o.starts_on <= p_on)
      and (o.ends_on is null or o.ends_on >= p_on)
      and (o.scope = 'menu'
           or (o.scope = 'category' and o.category_id = p_category_id)
           or (o.scope = 'item' and o.item_id = p_item_id))
    order by 1 asc
    limit 1
  ) best on true
$$;

create or replace function private.room_deal(p_room_id uuid, p_rate numeric, p_on date)
returns table (final_rate numeric, offer_title text)
language sql stable security definer set search_path = '' as $$
  select coalesce(best.final_rate, p_rate), best.title
  from (select 1) base
  left join lateral (
    select
      case when o.discount_type = 'percent' then round(p_rate * (1 - o.discount_value / 100), 2)
           else greatest(p_rate - o.discount_value, 0) end as final_rate,
      o.title
    from public.offers o
    where o.is_active
      and o.discount_value > 0
      and (o.starts_on is null or o.starts_on <= p_on)
      and (o.ends_on is null or o.ends_on >= p_on)
      and (o.scope = 'rooms' or (o.scope = 'room' and o.room_id = p_room_id))
    order by 1 asc
    limit 1
  ) best on true
$$;

-- Authoritative cart pricing. p_items: [{ "id": uuid, "quantity": n, "instructions": text }]
create or replace function private.price_cart(p_items jsonb, p_order_type text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  s public.business_settings;
  line jsonb;
  item record;
  deal record;
  v_today date := private.local_today();
  v_qty integer;
  v_id uuid;
  v_lines jsonb := '[]'::jsonb;
  v_problems jsonb := '[]'::jsonb;
  v_subtotal numeric := 0;
  v_discount numeric := 0;
  v_net numeric;
  v_delivery numeric := 0;
  v_tax numeric := 0;
  v_total numeric;
  v_pos integer := 0;
begin
  select * into s from public.business_settings where id = 1;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    p_items := '[]'::jsonb;
  end if;
  if jsonb_array_length(p_items) > 60 then
    raise exception 'That order is too large to place online. Please call us instead.';
  end if;

  for line in select value from jsonb_array_elements(p_items) loop
    v_pos := v_pos + 1;
    begin
      v_id := (line ->> 'id')::uuid;
      v_qty := (line ->> 'quantity')::integer;
    exception when others then
      raise exception 'Your cart contains an invalid item. Please refresh the page.';
    end;

    select i.*, c.is_active as category_active into item
    from public.food_items i join public.food_categories c on c.id = i.category_id
    where i.id = v_id;

    if not found or not item.is_available or not item.category_active then
      v_problems := v_problems || to_jsonb(coalesce(item.name, 'An item') || ' is no longer available.');
      continue;
    end if;
    if item.is_sold_out then
      v_problems := v_problems || to_jsonb(item.name || ' is sold out right now.');
      continue;
    end if;
    if v_qty is null or v_qty < 1 or v_qty > 50 then
      v_problems := v_problems || to_jsonb('Choose a quantity between 1 and 50 for ' || item.name || '.');
      continue;
    end if;

    select * into deal from private.item_deal(item.id, item.category_id, item.price, v_today);
    v_subtotal := v_subtotal + item.price * v_qty;
    v_discount := v_discount + (item.price - deal.final_price) * v_qty;
    v_lines := v_lines || jsonb_build_object(
      'id', item.id,
      'name', item.name,
      'is_veg', item.is_veg,
      'quantity', v_qty,
      'list_price', item.price,
      'unit_price', deal.final_price,
      'line_total', deal.final_price * v_qty,
      'offer_title', deal.offer_title,
      'instructions', private.clean_text(line ->> 'instructions', 200),
      'position', v_pos
    );
  end loop;

  v_net := v_subtotal - v_discount;

  if p_order_type = 'delivery' then
    if s.free_delivery_above is not null and v_net >= s.free_delivery_above then
      v_delivery := 0;
    else
      v_delivery := s.delivery_charge;
    end if;
    if jsonb_array_length(v_lines) > 0 and v_net < s.min_delivery_order then
      v_problems := v_problems || to_jsonb('The minimum order for delivery is ' || s.min_delivery_order::text || ' ' || s.currency_code || '.');
    end if;
  end if;

  if s.prices_include_tax then
    v_tax := round(v_net - v_net * 100 / (100 + s.food_tax_rate), 2);
    v_total := v_net + v_delivery;
  else
    v_tax := round(v_net * s.food_tax_rate / 100, 2);
    v_total := v_net + v_tax + v_delivery;
  end if;

  return jsonb_build_object(
    'lines', v_lines,
    'problems', v_problems,
    'subtotal', round(v_subtotal, 2),
    'discount', round(v_discount, 2),
    'delivery_charge', round(v_delivery, 2),
    'tax', v_tax,
    'tax_label', s.tax_label,
    'tax_rate', s.food_tax_rate,
    'prices_include_tax', s.prices_include_tax,
    'total', round(v_total, 2),
    'currency', s.currency_code,
    'free_delivery_above', s.free_delivery_above,
    'min_delivery_order', s.min_delivery_order
  );
end $$;
