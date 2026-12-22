-- Season Forever — Row Level Security, privileges, live updates and image storage.

-- ─────────────────────────────────────────────────────────────────────────────
-- Public "content changed" signal. The website listens to this one row and re-reads
-- menu, rooms, offers and settings through the safe functions above.
-- ─────────────────────────────────────────────────────────────────────────────
create table public.site_revision (
  id smallint primary key default 1 check (id = 1),
  version bigint not null default 1,
  updated_at timestamptz not null default now()
);
insert into public.site_revision (id) values (1) on conflict (id) do nothing;

create or replace function private.bump_revision()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.site_revision set version = version + 1, updated_at = now() where id = 1;
  return null;
end $$;

create trigger food_categories_rev after insert or update or delete on public.food_categories for each statement execute function private.bump_revision();
create trigger food_items_rev after insert or update or delete on public.food_items for each statement execute function private.bump_revision();
create trigger rooms_rev after insert or update or delete on public.rooms for each statement execute function private.bump_revision();
create trigger offers_rev after insert or update or delete on public.offers for each statement execute function private.bump_revision();
create trigger gallery_rev after insert or update or delete on public.gallery_images for each statement execute function private.bump_revision();
create trigger settings_rev after update on public.business_settings for each statement execute function private.bump_revision();
create trigger payment_settings_rev after update on public.payment_settings for each statement execute function private.bump_revision();
create trigger reviews_rev after update or delete on public.reviews for each statement execute function private.bump_revision();
create trigger room_bookings_rev after insert or update or delete on public.room_bookings for each statement execute function private.bump_revision();

-- ─────────────────────────────────────────────────────────────────────────────
-- Live status for guests: a broadcast on a channel only they can name (random token).
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function private.broadcast_status()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(
    jsonb_build_object('status', new.status),
    'status',
    tg_argv[0] || ':' || new.tracking_token::text,
    false);
  return null;
exception when others then
  return null;  -- a notification problem must never block an order or booking update
end $$;

create trigger orders_broadcast after update of status, payment_status, estimated_minutes, status_note on public.orders
  for each row execute function private.broadcast_status('order');
create trigger bookings_broadcast after update of status, payment_status, check_in, check_out, room_id, total, status_note on public.room_bookings
  for each row execute function private.broadcast_status('booking');
create trigger reservations_broadcast after update of status, status_note on public.table_reservations
  for each row execute function private.broadcast_status('reservation');

-- ─────────────────────────────────────────────────────────────────────────────
-- Privileges: start from nothing, then grant exactly what each role needs.
-- ─────────────────────────────────────────────────────────────────────────────
grant usage on schema public to anon, authenticated, service_role;
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
revoke all on schema private from public;
revoke execute on all functions in schema private from public;
grant usage on schema private to authenticated, service_role;
grant execute on function private.staff_role(), private.is_staff(), private.has_role(text[]) to authenticated;

grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Public (not signed in) access
grant select on public.business_settings, public.payment_settings, public.site_revision,
  public.offers, public.gallery_images to anon, authenticated;

grant execute on function
  public.get_menu(),
  public.get_rooms(),
  public.search_rooms(date, date, integer, integer),
  public.room_unavailable_dates(uuid, date, date),
  public.get_reviews(integer),
  public.quote_order(jsonb),
  public.place_order(jsonb),
  public.get_order(uuid),
  public.request_room_booking(jsonb),
  public.get_booking(uuid),
  public.request_table(jsonb),
  public.get_reservation(uuid),
  public.send_message(jsonb),
  public.submit_review(jsonb),
  public.cancel_by_guest(text, uuid),
  public.lookup_reference(text, text)
to anon, authenticated;

-- Signed-in staff (each function and policy also checks the staff role)
grant select on public.admin_users, public.customers, public.food_categories, public.food_items, public.rooms,
  public.orders, public.order_items, public.order_status_history, public.room_bookings, public.room_nights,
  public.table_reservations, public.messages, public.message_replies, public.reviews, public.payments
to authenticated;

grant insert, update, delete on public.food_categories, public.food_items, public.rooms, public.offers, public.gallery_images to authenticated;
grant update on public.business_settings, public.payment_settings to authenticated;
grant update (name, email, address, notes), delete on public.customers to authenticated;
grant update (is_read, is_archived, replied_at, category), delete on public.messages to authenticated;
grant insert (message_id, body, channel, created_by_name) on public.message_replies to authenticated;
grant update (status, is_featured, reply, replied_at), delete on public.reviews to authenticated;
grant update (admin_note) on public.room_bookings to authenticated;

grant execute on function
  public.update_order_status(uuid, text, text, integer),
  public.record_payment(uuid, uuid, text),
  public.update_booking_status(uuid, text, text),
  public.modify_booking(uuid, uuid, date, date, integer, integer, numeric, text),
  public.create_booking_admin(jsonb),
  public.block_room_dates(uuid, date, date, integer, text),
  public.update_reservation_status(uuid, text, text),
  public.set_item_sold_out(uuid, boolean),
  public.set_payment_secrets(text, text),
  public.payment_secrets_status(),
  public.admin_badges(),
  public.dashboard_stats(),
  public.report_data(date, date),
  public.remove_sample_content(),
  public.complete_password_change()
to authenticated;

revoke execute on function public.apply_payment_result(text, text, text, text, text) from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- Row Level Security
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.business_settings enable row level security;
alter table public.payment_settings enable row level security;
alter table public.payment_secrets enable row level security;   -- no policies: unreachable through the API
alter table public.admin_users enable row level security;
alter table public.customers enable row level security;
alter table public.food_categories enable row level security;
alter table public.food_items enable row level security;
alter table public.rooms enable row level security;
alter table public.offers enable row level security;
alter table public.gallery_images enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_status_history enable row level security;
alter table public.room_bookings enable row level security;
alter table public.room_nights enable row level security;
alter table public.table_reservations enable row level security;
alter table public.messages enable row level security;
alter table public.message_replies enable row level security;
alter table public.reviews enable row level security;
alter table public.payments enable row level security;
alter table public.site_revision enable row level security;

create policy "settings are public" on public.business_settings for select to anon, authenticated using (true);
create policy "managers edit settings" on public.business_settings for update to authenticated
  using ((select private.has_role('owner', 'manager'))) with check ((select private.has_role('owner', 'manager')));

create policy "payment options are public" on public.payment_settings for select to anon, authenticated using (true);
create policy "owner edits payment options" on public.payment_settings for update to authenticated
  using ((select private.has_role('owner'))) with check ((select private.has_role('owner')));

create policy "revision is public" on public.site_revision for select to anon, authenticated using (true);

create policy "active offers are public" on public.offers for select to anon, authenticated using (is_active);
create policy "staff read offers" on public.offers for select to authenticated using ((select private.is_staff()));
create policy "managers manage offers" on public.offers for all to authenticated
  using ((select private.has_role('owner', 'manager'))) with check ((select private.has_role('owner', 'manager')));

create policy "active gallery is public" on public.gallery_images for select to anon, authenticated using (is_active);
create policy "staff read gallery" on public.gallery_images for select to authenticated using ((select private.is_staff()));
create policy "managers manage gallery" on public.gallery_images for all to authenticated
  using ((select private.has_role('owner', 'manager'))) with check ((select private.has_role('owner', 'manager')));

create policy "staff read categories" on public.food_categories for select to authenticated using ((select private.is_staff()));
create policy "managers manage categories" on public.food_categories for all to authenticated
  using ((select private.has_role('owner', 'manager'))) with check ((select private.has_role('owner', 'manager')));

create policy "staff read dishes" on public.food_items for select to authenticated using ((select private.is_staff()));
create policy "managers manage dishes" on public.food_items for all to authenticated
  using ((select private.has_role('owner', 'manager'))) with check ((select private.has_role('owner', 'manager')));

create policy "staff read rooms" on public.rooms for select to authenticated using ((select private.is_staff()));
create policy "managers manage rooms" on public.rooms for all to authenticated
  using ((select private.has_role('owner', 'manager'))) with check ((select private.has_role('owner', 'manager')));

create policy "staff read team" on public.admin_users for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_role('owner')));

create policy "staff read customers" on public.customers for select to authenticated using ((select private.is_staff()));
create policy "staff edit customers" on public.customers for update to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));
create policy "managers delete customers" on public.customers for delete to authenticated
  using ((select private.has_role('owner', 'manager')));

create policy "staff read orders" on public.orders for select to authenticated using ((select private.is_staff()));
create policy "staff read order items" on public.order_items for select to authenticated using ((select private.is_staff()));
create policy "staff read order history" on public.order_status_history for select to authenticated using ((select private.is_staff()));

create policy "staff read bookings" on public.room_bookings for select to authenticated using ((select private.is_staff()));
create policy "staff annotate bookings" on public.room_bookings for update to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));
create policy "staff read room nights" on public.room_nights for select to authenticated using ((select private.is_staff()));

create policy "staff read reservations" on public.table_reservations for select to authenticated using ((select private.is_staff()));

create policy "staff read messages" on public.messages for select to authenticated using ((select private.is_staff()));
create policy "staff update messages" on public.messages for update to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));
create policy "managers delete messages" on public.messages for delete to authenticated
  using ((select private.has_role('owner', 'manager')));
create policy "staff read replies" on public.message_replies for select to authenticated using ((select private.is_staff()));
create policy "staff write replies" on public.message_replies for insert to authenticated
  with check ((select private.is_staff()) and created_by = (select auth.uid()));

create policy "staff read reviews" on public.reviews for select to authenticated using ((select private.is_staff()));
create policy "managers moderate reviews" on public.reviews for update to authenticated
  using ((select private.has_role('owner', 'manager'))) with check ((select private.has_role('owner', 'manager')));
create policy "managers delete reviews" on public.reviews for delete to authenticated
  using ((select private.has_role('owner', 'manager')));

create policy "staff read payments" on public.payments for select to authenticated using ((select private.is_staff()));

-- ─────────────────────────────────────────────────────────────────────────────
-- Realtime
-- ─────────────────────────────────────────────────────────────────────────────
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end $$;

alter publication supabase_realtime add table
  public.orders, public.room_bookings, public.table_reservations, public.messages, public.reviews, public.site_revision;

-- ─────────────────────────────────────────────────────────────────────────────
-- Image storage
-- ─────────────────────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/avif'])
on conflict (id) do update set
  public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "staff list media" on storage.objects for select to authenticated
  using (bucket_id = 'media' and (select private.is_staff()));
create policy "managers upload media" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (select private.has_role('owner', 'manager')));
create policy "managers replace media" on storage.objects for update to authenticated
  using (bucket_id = 'media' and (select private.has_role('owner', 'manager')))
  with check (bucket_id = 'media' and (select private.has_role('owner', 'manager')));
create policy "managers delete media" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (select private.has_role('owner', 'manager')));
