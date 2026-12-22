-- Season Forever — dashboard, reports and sample-content removal.

-- ─────────────────────────────────────────────────────────────────────────────
-- Dashboard & reports
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.admin_badges()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_staff();
  return jsonb_build_object(
    'new_orders', (select count(*) from public.orders where status = 'received'),
    'pending_bookings', (select count(*) from public.room_bookings where status = 'pending' and check_out > private.local_today()),
    'pending_reservations', (select count(*) from public.table_reservations where status = 'pending' and reserve_date >= private.local_today()),
    'unread_messages', (select count(*) from public.messages where not is_read and not is_archived),
    'pending_reviews', (select count(*) from public.reviews where status = 'pending'));
end $$;

-- Daily revenue for both businesses between two dates (business time zone).
create or replace function private.daily_sales(p_from date, p_to date)
returns table (day date, orders bigint, restaurant numeric, rooms numeric)
language sql stable security definer set search_path = '' as $$
  with tz as (select timezone from public.business_settings where id = 1),
  days as (select g::date as day from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') g),
  food as (
    select (o.placed_at at time zone tz.timezone)::date as day, count(*) as orders,
      sum(o.total) filter (where o.status = 'completed' or (o.payment_status = 'paid' and o.status <> 'cancelled')) as revenue
    from public.orders o, tz
    where o.status <> 'awaiting_payment'
      and (o.placed_at at time zone tz.timezone)::date between p_from and p_to
    group by 1
  ),
  stays as (
    select n.night as day, sum(b.total / nullif(b.nights, 0)) as revenue
    from public.room_nights n join public.room_bookings b on b.id = n.booking_id
    where b.source <> 'block' and b.status in ('confirmed', 'checked_in', 'checked_out') and n.night between p_from and p_to
    group by 1
  )
  select days.day, coalesce(food.orders, 0), coalesce(food.revenue, 0), coalesce(round(stays.revenue, 2), 0)
  from days
  left join food on food.day = days.day
  left join stays on stays.day = days.day
  order by days.day
$$;

create or replace function public.dashboard_stats()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := private.local_today();
  v_tz text;
  v_money boolean := private.has_role('owner', 'manager');
  v_units integer;
  result jsonb;
begin
  perform private.require_staff();
  select timezone into v_tz from public.business_settings where id = 1;
  select coalesce(sum(units), 0) into v_units from public.rooms where is_active and is_available;

  select jsonb_build_object(
    'today', v_today,
    'orders_today', (select count(*) from public.orders where status <> 'awaiting_payment' and (placed_at at time zone v_tz)::date = v_today),
    'orders_active', (select count(*) from public.orders where status in ('received', 'accepted', 'preparing', 'ready', 'out_for_delivery')),
    'orders_total', (select count(*) from public.orders where status <> 'awaiting_payment'),
    'cancelled_today', (select count(*) from public.orders where status = 'cancelled' and (cancelled_at at time zone v_tz)::date = v_today),
    'bookings_total', (select count(*) from public.room_bookings where source <> 'block'),
    'pending_bookings', (select count(*) from public.room_bookings where status = 'pending' and check_out > v_today),
    'arrivals_today', (select count(*) from public.room_bookings where source <> 'block' and status = 'confirmed' and check_in = v_today),
    'departures_today', (select count(*) from public.room_bookings where source <> 'block' and status = 'checked_in' and check_out <= v_today),
    'in_house', (select count(*) from public.room_bookings where source <> 'block' and status = 'checked_in'),
    'occupied_tonight', (select count(*) from public.room_nights where night = v_today),
    'total_units', v_units,
    'reservations_today', (select count(*) from public.table_reservations where reserve_date = v_today and status in ('pending', 'confirmed', 'seated')),
    'unread_messages', (select count(*) from public.messages where not is_read and not is_archived),
    'revenue_today', case when v_money then (select restaurant + rooms from private.daily_sales(v_today, v_today)) end,
    'month_restaurant', case when v_money then (select coalesce(sum(restaurant), 0) from private.daily_sales(date_trunc('month', v_today)::date, v_today)) end,
    'month_rooms', case when v_money then (select coalesce(sum(rooms), 0) from private.daily_sales(date_trunc('month', v_today)::date, v_today)) end,
    'last_14_days', case when v_money then (
      select jsonb_agg(jsonb_build_object('day', day, 'restaurant', restaurant, 'rooms', rooms, 'orders', orders) order by day)
      from private.daily_sales(v_today - 13, v_today)) end,
    'sample', jsonb_build_object(
      'items', (select count(*) from public.food_items where is_sample),
      'rooms', (select count(*) from public.rooms where is_sample),
      'gallery', (select count(*) from public.gallery_images where is_sample))
  ) into result;
  return result;
end $$;

create or replace function public.report_data(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_tz text;
  v_days integer;
  v_units integer;
  v_booked integer;
  result jsonb;
begin
  perform private.require_staff('owner', 'manager');
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 731 then
    raise exception 'Choose a date range of up to two years.';
  end if;
  select timezone into v_tz from public.business_settings where id = 1;
  v_days := p_to - p_from + 1;
  select coalesce(sum(units), 0) into v_units from public.rooms where is_active;
  select count(*) into v_booked
  from public.room_nights n join public.room_bookings b on b.id = n.booking_id
  where n.night between p_from and p_to and b.source <> 'block';

  with o as (
    select * from public.orders
    where status <> 'awaiting_payment' and (placed_at at time zone v_tz)::date between p_from and p_to
  ),
  sales as (select * from private.daily_sales(p_from, p_to)),
  bk as (
    select * from public.room_bookings
    where source <> 'block' and (created_at at time zone v_tz)::date between p_from and p_to
  )
  select jsonb_build_object(
    'from', p_from, 'to', p_to,
    'orders', (select count(*) from o),
    'completed_orders', (select count(*) from o where status = 'completed'),
    'cancelled_orders', (select count(*) from o where status = 'cancelled'),
    'average_order', (select coalesce(round(avg(total), 2), 0) from o where status = 'completed'),
    'restaurant_revenue', (select coalesce(sum(restaurant), 0) from sales),
    'room_revenue', (select coalesce(sum(rooms), 0) from sales),
    'bookings', (select count(*) from bk),
    'confirmed_bookings', (select count(*) from bk where status in ('confirmed', 'checked_in', 'checked_out')),
    'booked_nights', v_booked,
    'occupancy_rate', case when v_units > 0 then round(100.0 * v_booked / (v_units * v_days), 1) else 0 end,
    'reservations', (select count(*) from public.table_reservations where reserve_date between p_from and p_to),
    'new_customers', (select count(*) from public.customers where (created_at at time zone v_tz)::date between p_from and p_to),
    'enquiries', (select count(*) from public.messages where (created_at at time zone v_tz)::date between p_from and p_to),
    'enquiries_by_category', (select coalesce(jsonb_agg(jsonb_build_object('category', category, 'count', c) order by c desc), '[]'::jsonb)
      from (select category, count(*) c from public.messages where (created_at at time zone v_tz)::date between p_from and p_to group by category) m),
    'order_types', (select coalesce(jsonb_agg(jsonb_build_object('type', order_type, 'count', c)), '[]'::jsonb)
      from (select order_type, count(*) c from o where status <> 'cancelled' group by order_type) t),
    'payment_methods', (select coalesce(jsonb_agg(jsonb_build_object('method', payment_method, 'count', c, 'total', t)), '[]'::jsonb)
      from (select payment_method, count(*) c, sum(total) t from o where status <> 'cancelled' group by payment_method) p),
    'booking_statuses', (select coalesce(jsonb_agg(jsonb_build_object('status', status, 'count', c)), '[]'::jsonb)
      from (select status, count(*) c from bk group by status) s),
    'top_dishes', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'quantity', q, 'revenue', r) order by q desc, r desc), '[]'::jsonb)
      from (select i.name, sum(i.quantity) q, sum(i.line_total) r from public.order_items i join o on o.id = i.order_id
            where o.status <> 'cancelled' group by i.name order by 2 desc, 3 desc limit 10) d),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'orders', orders, 'restaurant', restaurant, 'rooms', rooms) order by day), '[]'::jsonb) from sales)
  ) into result;
  return result;
end $$;

create or replace function public.remove_sample_content()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_items integer;
  v_rooms integer;
  v_hidden integer;
begin
  perform private.require_staff('owner');
  delete from public.offers where is_sample;
  delete from public.gallery_images where is_sample;
  delete from public.food_items where is_sample;
  get diagnostics v_items = row_count;
  delete from public.food_categories c where c.is_sample and not exists (select 1 from public.food_items i where i.category_id = c.id);
  delete from public.rooms r where r.is_sample and not exists (select 1 from public.room_bookings b where b.room_id = r.id);
  get diagnostics v_rooms = row_count;
  update public.rooms set is_active = false, is_sample = false where is_sample;
  get diagnostics v_hidden = row_count;
  return jsonb_build_object('items', v_items, 'rooms', v_rooms, 'rooms_hidden', v_hidden);
end $$;
