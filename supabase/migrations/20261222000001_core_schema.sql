-- Season Forever — core schema
-- Tables, constraints, indexes and small data-integrity triggers.

create schema if not exists private;  -- internal helpers, never exposed through the Data API

-- ─────────────────────────────────────────────────────────────────────────────
-- Generic helpers
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function private.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create or replace function private.slugify(p text)
returns text language sql immutable set search_path = '' as $$
  select coalesce(nullif(trim(both '-' from regexp_replace(lower(coalesce(p, '')), '[^a-z0-9]+', '-', 'g')), ''), 'item')
$$;

-- Fill an empty slug from the name, keeping slugs unique. Existing slugs never change, so links stay valid.
create or replace function private.ensure_slug()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  base text;
  candidate text;
  n int := 1;
  taken boolean;
begin
  if coalesce(new.slug, '') <> '' and tg_op = 'UPDATE' then
    return new;
  end if;
  base := private.slugify(coalesce(nullif(new.slug, ''), new.name));
  candidate := base;
  loop
    execute format('select exists(select 1 from %I.%I where slug = $1 and id <> $2)', tg_table_schema, tg_table_name)
      into taken using candidate, new.id;
    exit when not taken;
    n := n + 1;
    candidate := base || '-' || n;
  end loop;
  new.slug := candidate;
  return new;
end $$;

-- Editing the content of a starter (sample) record turns it into real content.
create or replace function private.clear_sample_flag()
returns trigger language plpgsql set search_path = '' as $$
declare
  ignored text[] := array['updated_at', 'sort_order', 'is_sold_out', 'is_available', 'is_featured', 'is_active', 'is_sample', 'slug'];
begin
  if old.is_sample and new.is_sample and (to_jsonb(new) - ignored) is distinct from (to_jsonb(old) - ignored) then
    new.is_sample := false;
  end if;
  return new;
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Business & payment settings (single-row tables)
-- ─────────────────────────────────────────────────────────────────────────────
create table public.business_settings (
  id smallint primary key default 1 check (id = 1),
  restaurant_name text not null default 'Season Forever' check (char_length(restaurant_name) between 1 and 120),
  tagline text not null default 'Fine dining & restful stays, in every season',
  logo_url text,
  hero_title text not null default 'Every season tastes better here',
  hero_subtitle text not null default 'Slow-cooked Jammu & Kashmiri classics, warm hospitality and quiet rooms to stay the night.',
  hero_images text[] not null default array['/images/hero-dining.webp', '/images/hero-feast.webp', '/images/hero-room.webp'],
  about_title text not null default 'A table, a room, a reason to stay',
  about_body text not null default 'Season Forever brings together the flavours of the hills — rajma simmered for hours, kaladi crisped on the griddle, saffron-scented kahwa — and the comfort of a well-kept room. Come for lunch, celebrate with family, or stay the night.',
  about_image_url text default '/images/about-kahwa.webp',
  stay_title text not null default 'Stay the night',
  stay_body text not null default 'Thoughtfully furnished rooms with warm linen, hot water and room service from our kitchen. Request your dates online and we will confirm your stay.',
  stay_image_url text default '/images/room-hill-view.webp',
  address text not null default '',
  city text not null default 'Jammu',
  region text not null default 'Jammu & Kashmir',
  postal_code text not null default '',
  country text not null default 'India',
  map_url text not null default '',
  phone text not null default '',
  whatsapp text not null default '',
  phone_country_code text not null default '91' check (phone_country_code ~ '^[0-9]{1,4}$'),
  email text not null default '',
  weekly_hours jsonb not null default '{
    "mon": {"open": "11:00", "close": "22:30", "closed": false},
    "tue": {"open": "11:00", "close": "22:30", "closed": false},
    "wed": {"open": "11:00", "close": "22:30", "closed": false},
    "thu": {"open": "11:00", "close": "22:30", "closed": false},
    "fri": {"open": "11:00", "close": "23:00", "closed": false},
    "sat": {"open": "11:00", "close": "23:00", "closed": false},
    "sun": {"open": "11:00", "close": "23:00", "closed": false}
  }'::jsonb,
  social jsonb not null default '{}'::jsonb,
  seo_title text not null default 'Season Forever — Restaurant & Rooms in Jammu',
  seo_description text not null default 'Order Jammu & Kashmiri favourites online, reserve a table and book comfortable rooms at Season Forever.',
  currency_code text not null default 'INR' check (currency_code ~ '^[A-Z]{3}$'),
  locale text not null default 'en-IN',
  timezone text not null default 'Asia/Kolkata',
  tax_label text not null default 'GST',
  food_tax_rate numeric(5,2) not null default 0 check (food_tax_rate >= 0 and food_tax_rate <= 100),
  room_tax_rate numeric(5,2) not null default 0 check (room_tax_rate >= 0 and room_tax_rate <= 100),
  prices_include_tax boolean not null default false,
  gstin text not null default '',
  accept_online_orders boolean not null default true,
  accept_orders_outside_hours boolean not null default false,
  delivery_enabled boolean not null default true,
  takeaway_enabled boolean not null default true,
  delivery_charge numeric(10,2) not null default 40 check (delivery_charge >= 0),
  free_delivery_above numeric(10,2) check (free_delivery_above is null or free_delivery_above >= 0),
  min_delivery_order numeric(10,2) not null default 0 check (min_delivery_order >= 0),
  delivery_note text not null default '',
  table_reservations_enabled boolean not null default true,
  accept_room_bookings boolean not null default true,
  check_in_time time not null default '13:00',
  check_out_time time not null default '11:00',
  booking_hold_hours integer not null default 24 check (booking_hold_hours between 1 and 168),
  max_advance_days integer not null default 365 check (max_advance_days between 1 and 730),
  privacy_policy text not null default '',
  terms_policy text not null default '',
  refund_policy text not null default '',
  updated_at timestamptz not null default now()
);

create table public.payment_settings (
  id smallint primary key default 1 check (id = 1),
  cod_enabled boolean not null default true,        -- cash on delivery
  counter_enabled boolean not null default true,    -- cash at the restaurant (takeaway)
  property_enabled boolean not null default true,   -- pay at property (rooms)
  online_enabled boolean not null default false,    -- Razorpay
  razorpay_key_id text not null default '',
  updated_at timestamptz not null default now()
);

-- Razorpay secrets: no API access at all. Written through set_payment_secrets(), read by Edge Functions only.
create table public.payment_secrets (
  id smallint primary key default 1 check (id = 1),
  razorpay_key_secret text not null default '',
  razorpay_webhook_secret text not null default '',
  updated_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────────────────────
-- Staff accounts & customers
-- ─────────────────────────────────────────────────────────────────────────────
create table public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null default '',
  role text not null default 'staff' check (role in ('owner', 'manager', 'staff')),
  is_active boolean not null default true,
  must_change_password boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique,
  name text not null,
  email text,
  address text,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_activity_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────────────────────
-- Menu, offers, gallery
-- ─────────────────────────────────────────────────────────────────────────────
create table public.food_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  slug text not null default '' unique,
  description text not null default '',
  image_url text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.food_items (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.food_categories (id) on delete restrict,
  name text not null check (char_length(name) between 1 and 120),
  description text not null default '' check (char_length(description) <= 600),
  price numeric(10,2) not null check (price >= 0),
  image_url text,
  is_veg boolean not null default true,
  is_available boolean not null default true,
  is_sold_out boolean not null default false,
  is_featured boolean not null default false,
  is_spicy boolean not null default false,
  sort_order integer not null default 0,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index food_items_category_idx on public.food_items (category_id);

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  slug text not null default '' unique,
  summary text not null default '',
  description text not null default '',
  price_per_night numeric(10,2) not null check (price_per_night >= 0),
  max_adults integer not null default 2 check (max_adults between 1 and 20),
  max_children integer not null default 1 check (max_children between 0 and 20),
  max_guests integer not null default 3 check (max_guests between 1 and 40),
  units integer not null default 1 check (units between 1 and 100),
  bed_type text not null default '',
  size_sqm integer check (size_sqm is null or size_sqm > 0),
  facilities text[] not null default '{}',
  images text[] not null default '{}',
  is_available boolean not null default true,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.offers (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 120),
  description text not null default '',
  image_url text,
  badge text not null default '' check (char_length(badge) <= 24),
  scope text not null default 'banner' check (scope in ('banner', 'menu', 'category', 'item', 'rooms', 'room')),
  discount_type text not null default 'percent' check (discount_type in ('percent', 'flat')),
  discount_value numeric(10,2) not null default 0 check (discount_value >= 0),
  category_id uuid references public.food_categories (id) on delete cascade,
  item_id uuid references public.food_items (id) on delete cascade,
  room_id uuid references public.rooms (id) on delete cascade,
  starts_on date,
  ends_on date,
  is_active boolean not null default true,
  show_on_home boolean not null default true,
  sort_order integer not null default 0,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint offers_percent_cap check (discount_type <> 'percent' or discount_value <= 90),
  constraint offers_category_target check (scope <> 'category' or category_id is not null),
  constraint offers_item_target check (scope <> 'item' or item_id is not null),
  constraint offers_room_target check (scope <> 'room' or room_id is not null),
  constraint offers_dates check (starts_on is null or ends_on is null or ends_on >= starts_on)
);

create table public.gallery_images (
  id uuid primary key default gen_random_uuid(),
  image_url text not null,
  caption text not null default '',
  category text not null default 'restaurant' check (category in ('restaurant', 'food', 'rooms', 'events', 'surroundings')),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────────────────────
-- Orders
-- ─────────────────────────────────────────────────────────────────────────────
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_no bigint generated always as identity (start with 1001),
  tracking_token uuid not null unique default gen_random_uuid(),
  client_request_id uuid unique,
  customer_id uuid references public.customers (id) on delete set null,
  customer_name text not null,
  customer_phone text not null,
  order_type text not null check (order_type in ('takeaway', 'delivery')),
  delivery_address text not null default '',
  landmark text not null default '',
  special_instructions text not null default '',
  payment_method text not null check (payment_method in ('cod', 'counter', 'online')),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'paid', 'failed', 'refunded')),
  status text not null default 'received'
    check (status in ('awaiting_payment', 'received', 'accepted', 'preparing', 'ready', 'out_for_delivery', 'completed', 'cancelled')),
  subtotal numeric(10,2) not null,
  discount numeric(10,2) not null default 0,
  tax numeric(10,2) not null default 0,
  delivery_charge numeric(10,2) not null default 0,
  total numeric(10,2) not null,
  currency text not null default 'INR',
  estimated_minutes integer check (estimated_minutes is null or estimated_minutes between 1 and 600),
  status_note text not null default '',
  placed_at timestamptz not null default now(),
  accepted_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index orders_placed_idx on public.orders (placed_at desc);
create index orders_status_idx on public.orders (status);
create index orders_customer_idx on public.orders (customer_id);
create index orders_phone_idx on public.orders (customer_phone, created_at desc);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  food_item_id uuid references public.food_items (id) on delete set null,
  name text not null,
  is_veg boolean not null default true,
  list_price numeric(10,2) not null,
  unit_price numeric(10,2) not null,
  quantity integer not null check (quantity between 1 and 100),
  line_total numeric(10,2) not null,
  instructions text not null default '',
  position integer not null default 0,
  created_at timestamptz not null default now()
);
create index order_items_order_idx on public.order_items (order_id);
create index order_items_food_idx on public.order_items (food_item_id);

create table public.order_status_history (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  status text not null,
  note text not null default '',
  changed_by uuid,
  created_at timestamptz not null default now()
);
create index order_history_order_idx on public.order_status_history (order_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- Room bookings
-- ─────────────────────────────────────────────────────────────────────────────
create table public.room_bookings (
  id uuid primary key default gen_random_uuid(),
  booking_no bigint generated always as identity (start with 1001),
  tracking_token uuid not null unique default gen_random_uuid(),
  client_request_id uuid unique,
  room_id uuid not null references public.rooms (id) on delete restrict,
  customer_id uuid references public.customers (id) on delete set null,
  guest_name text not null,
  guest_phone text not null default '',
  guest_email text,
  check_in date not null,
  check_out date not null,
  nights integer generated always as (check_out - check_in) stored,
  adults integer not null default 1 check (adults >= 0),
  children integer not null default 0 check (children >= 0),
  special_requests text not null default '',
  nightly_rate numeric(10,2) not null default 0,
  subtotal numeric(10,2) not null default 0,
  discount numeric(10,2) not null default 0,
  tax numeric(10,2) not null default 0,
  total numeric(10,2) not null default 0,
  currency text not null default 'INR',
  offer_title text,
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'checked_in', 'checked_out', 'rejected', 'cancelled')),
  source text not null default 'website' check (source in ('website', 'admin', 'block')),
  unit_no integer,
  payment_method text not null default 'pay_at_property' check (payment_method in ('pay_at_property', 'online')),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'paid', 'refunded', 'failed')),
  hold_expires_at timestamptz,
  status_note text not null default '',
  admin_note text not null default '',
  confirmed_at timestamptz,
  checked_in_at timestamptz,
  checked_out_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint room_bookings_dates check (check_out > check_in)
);
create index room_bookings_room_idx on public.room_bookings (room_id, check_in);
create index room_bookings_status_idx on public.room_bookings (status);
create index room_bookings_customer_idx on public.room_bookings (customer_id);
create index room_bookings_phone_idx on public.room_bookings (guest_phone);

-- One row per occupied room-night. The primary key makes double booking physically impossible:
-- two confirmed stays can never hold the same room unit on the same night.
create table public.room_nights (
  room_id uuid not null references public.rooms (id) on delete cascade,
  unit_no integer not null check (unit_no >= 1),
  night date not null,
  booking_id uuid not null references public.room_bookings (id) on delete cascade,
  primary key (room_id, unit_no, night)
);
create index room_nights_booking_idx on public.room_nights (booking_id);
create index room_nights_night_idx on public.room_nights (night);

-- ─────────────────────────────────────────────────────────────────────────────
-- Table reservations, enquiries, reviews, payments
-- ─────────────────────────────────────────────────────────────────────────────
create table public.table_reservations (
  id uuid primary key default gen_random_uuid(),
  reservation_no bigint generated always as identity (start with 1001),
  tracking_token uuid not null unique default gen_random_uuid(),
  client_request_id uuid unique,
  customer_id uuid references public.customers (id) on delete set null,
  name text not null,
  phone text not null,
  email text,
  reserve_date date not null,
  reserve_time time not null,
  guests integer not null check (guests between 1 and 200),
  occasion text not null default '',
  notes text not null default '',
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'declined', 'seated', 'completed', 'cancelled', 'no_show')),
  status_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index table_reservations_date_idx on public.table_reservations (reserve_date, reserve_time);
create index table_reservations_customer_idx on public.table_reservations (customer_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  category text not null default 'general'
    check (category in ('general', 'restaurant', 'room', 'group', 'event', 'complaint', 'other')),
  name text not null,
  phone text not null default '',
  email text not null default '',
  message text not null check (char_length(message) between 1 and 4000),
  customer_id uuid references public.customers (id) on delete set null,
  is_read boolean not null default false,
  is_archived boolean not null default false,
  replied_at timestamptz,
  created_at timestamptz not null default now()
);
create index messages_created_idx on public.messages (created_at desc);

create table public.message_replies (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  channel text not null default 'whatsapp' check (channel in ('whatsapp', 'email', 'phone', 'note')),
  created_by uuid default auth.uid(),
  created_by_name text not null default '',
  created_at timestamptz not null default now()
);
create index message_replies_message_idx on public.message_replies (message_id);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null,
  phone text not null default '',
  rating integer not null check (rating between 1 and 5),
  comment text not null check (char_length(comment) between 1 and 2000),
  visit_type text not null default 'dining' check (visit_type in ('dining', 'stay', 'takeaway', 'delivery', 'event')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'hidden')),
  is_featured boolean not null default false,
  reply text not null default '',
  replied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index reviews_status_idx on public.reviews (status, created_at desc);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders (id) on delete set null,
  booking_id uuid references public.room_bookings (id) on delete set null,
  provider text not null check (provider in ('razorpay', 'cash', 'upi', 'card', 'bank')),
  provider_order_id text,
  provider_payment_id text,
  amount numeric(10,2) not null check (amount >= 0),
  currency text not null default 'INR',
  status text not null default 'created' check (status in ('created', 'paid', 'failed', 'refunded')),
  verified_via text check (verified_via in ('checkout', 'webhook', 'manual')),
  error text not null default '',
  recorded_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index payments_provider_order_key on public.payments (provider_order_id) where provider_order_id is not null;
create index payments_order_idx on public.payments (order_id);
create index payments_booking_idx on public.payments (booking_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- Triggers
-- ─────────────────────────────────────────────────────────────────────────────
create trigger food_categories_slug before insert or update on public.food_categories
  for each row execute function private.ensure_slug();
create trigger rooms_slug before insert or update on public.rooms
  for each row execute function private.ensure_slug();

create trigger food_categories_sample before update on public.food_categories
  for each row execute function private.clear_sample_flag();
create trigger food_items_sample before update on public.food_items
  for each row execute function private.clear_sample_flag();
create trigger rooms_sample before update on public.rooms
  for each row execute function private.clear_sample_flag();
create trigger offers_sample before update on public.offers
  for each row execute function private.clear_sample_flag();
create trigger gallery_sample before update on public.gallery_images
  for each row execute function private.clear_sample_flag();

create trigger business_settings_touch before update on public.business_settings for each row execute function private.touch_updated_at();
create trigger payment_settings_touch before update on public.payment_settings for each row execute function private.touch_updated_at();
create trigger admin_users_touch before update on public.admin_users for each row execute function private.touch_updated_at();
create trigger customers_touch before update on public.customers for each row execute function private.touch_updated_at();
create trigger food_categories_touch before update on public.food_categories for each row execute function private.touch_updated_at();
create trigger food_items_touch before update on public.food_items for each row execute function private.touch_updated_at();
create trigger rooms_touch before update on public.rooms for each row execute function private.touch_updated_at();
create trigger offers_touch before update on public.offers for each row execute function private.touch_updated_at();
create trigger gallery_touch before update on public.gallery_images for each row execute function private.touch_updated_at();
create trigger orders_touch before update on public.orders for each row execute function private.touch_updated_at();
create trigger room_bookings_touch before update on public.room_bookings for each row execute function private.touch_updated_at();
create trigger table_reservations_touch before update on public.table_reservations for each row execute function private.touch_updated_at();
create trigger reviews_touch before update on public.reviews for each row execute function private.touch_updated_at();
create trigger payments_touch before update on public.payments for each row execute function private.touch_updated_at();

-- Never leave the business without an active owner.
create or replace function private.protect_last_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'owner' and old.is_active
     and (tg_op = 'DELETE' or new.role <> 'owner' or not new.is_active)
     and not exists (select 1 from public.admin_users where role = 'owner' and is_active and user_id <> old.user_id) then
    raise exception 'There must be at least one active owner account.';
  end if;
  return coalesce(new, old);
end $$;
create trigger admin_users_last_owner before update or delete on public.admin_users
  for each row execute function private.protect_last_owner();

-- Don't allow reducing the number of rooms below units that still have upcoming stays.
create or replace function private.protect_room_units()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.units < old.units and exists (
    select 1 from public.room_nights n
    where n.room_id = old.id and n.unit_no > new.units and n.night >= current_date - 1
  ) then
    raise exception 'Some of those rooms still have upcoming bookings. Move or cancel them before reducing the room count.';
  end if;
  return new;
end $$;
create trigger rooms_units_guard before update of units on public.rooms
  for each row execute function private.protect_room_units();

-- Default rows
insert into public.business_settings (id) values (1) on conflict (id) do nothing;
insert into public.payment_settings (id) values (1) on conflict (id) do nothing;
insert into public.payment_secrets (id) values (1) on conflict (id) do nothing;

update public.business_settings set
  privacy_policy = E'We collect the details you give us (name, mobile number, email and delivery address) only to process your orders, table reservations, room bookings and enquiries.\n\nWe do not sell your information. It is stored securely and visible only to authorised staff.\n\nOnline payments are processed by our payment partner; we never see or store your card, UPI or bank credentials.\n\nTo see, correct or delete your information, contact us using the details on our Contact page.',
  terms_policy = E'Orders are confirmed once accepted by our restaurant. Delivery times are estimates and may vary with traffic and weather.\n\nRoom booking requests are subject to availability and are confirmed only after our team approves them. Valid government photo ID is required for every adult at check-in.\n\nPrices, taxes and availability may change without notice; the amount shown at checkout applies to your order or booking.',
  refund_policy = E'Food orders can be cancelled free of charge before the restaurant accepts them. Once preparation starts, orders cannot be cancelled.\n\nRoom bookings cancelled at least 48 hours before check-in are eligible for a full refund of any amount paid. Later cancellations may be charged one night.\n\nApproved refunds for online payments are returned to the original payment method within 5–7 working days.'
where id = 1;
