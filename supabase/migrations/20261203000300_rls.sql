-- ════════════════════════════════════════════════════════════════════════════
-- Angadi — Row Level Security + table privileges
--
-- Model:
--   • Public catalog (active shop's active products/categories/banners/…) is
--     readable by anyone — it is the public storefront.
--   • Customer data is readable/writable only by the owning customer.
--   • Admin actions require public.is_shop_admin(shop_id) for THAT shop.
--   • orders / order_items / payments are never written by clients — only by
--     Edge Functions (service role) and the admin_update_order_status RPC.
--   • shop_secrets / otp_requests: service role only.
-- Privileges are granted minimally as a second layer under RLS.
-- ════════════════════════════════════════════════════════════════════════════

-- Supabase grants ALL on new public tables to anon/authenticated by default. Start from zero.
revoke all on all tables in schema public from anon, authenticated;
grant all on all tables in schema public to service_role;

do $$
declare t text;
begin
  foreach t in array array[
    'shops','shop_domains','shop_secrets','admin_users','customers','addresses','categories','products',
    'product_variants','product_images','inventory','carts','cart_items','orders','order_items',
    'order_status_history','payments','coupons','banners','reviews','wishlists','otp_requests'
  ] loop
    -- ENABLE (not FORCE): the table owner — used only by migrations and SECURITY DEFINER
    -- helpers — bypasses RLS; anon/authenticated never own tables.
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- ── shops & domains ──────────────────────────────────────────────────────────
grant select on public.shops, public.shop_domains to anon, authenticated;

create policy shops_public_read on public.shops for select to anon, authenticated
  using (status = 'active' or public.is_shop_admin(id));
-- No client UPDATE on shops: settings changes go through a validating Edge Function (Batch 4).

create policy shop_domains_public_read on public.shop_domains for select to anon, authenticated
  using (public.is_active_shop(shop_id));

-- ── admin_users ──────────────────────────────────────────────────────────────
grant select on public.admin_users to authenticated;
create policy admin_users_read on public.admin_users for select to authenticated
  using (user_id = (select auth.uid()) or public.is_shop_admin(shop_id));

-- ── catalog: public read, admin write ───────────────────────────────────────────
grant select on public.categories, public.products, public.product_variants, public.product_images,
  public.inventory, public.banners to anon, authenticated;
grant insert, update, delete on public.categories, public.products, public.product_variants,
  public.product_images, public.inventory, public.banners, public.coupons to authenticated;
grant select on public.coupons to anon, authenticated;

create policy categories_read on public.categories for select to anon, authenticated
  using ((is_active and public.is_active_shop(shop_id)) or public.is_shop_admin(shop_id));
create policy categories_admin_write on public.categories for all to authenticated
  using (public.is_shop_admin(shop_id)) with check (public.is_shop_admin(shop_id));

create policy products_read on public.products for select to anon, authenticated
  using ((is_active and public.is_active_shop(shop_id)) or public.is_shop_admin(shop_id));
create policy products_admin_write on public.products for all to authenticated
  using (public.is_shop_admin(shop_id)) with check (public.is_shop_admin(shop_id));

create policy variants_read on public.product_variants for select to anon, authenticated
  using (
    (is_active and exists (
      select 1 from public.products p where p.id = product_id and p.is_active and public.is_active_shop(p.shop_id)))
    or public.is_shop_admin(shop_id)
  );
create policy variants_admin_write on public.product_variants for all to authenticated
  using (public.is_shop_admin(shop_id)) with check (public.is_shop_admin(shop_id));

create policy images_read on public.product_images for select to anon, authenticated
  using (
    exists (select 1 from public.products p where p.id = product_id and p.is_active and public.is_active_shop(p.shop_id))
    or public.is_shop_admin(shop_id)
  );
create policy images_admin_write on public.product_images for all to authenticated
  using (public.is_shop_admin(shop_id)) with check (public.is_shop_admin(shop_id));

create policy inventory_read on public.inventory for select to anon, authenticated
  using (
    exists (select 1 from public.product_variants v where v.id = variant_id and v.is_active)
    or public.is_shop_admin(shop_id)
  );
create policy inventory_admin_write on public.inventory for all to authenticated
  using (public.is_shop_admin(shop_id)) with check (public.is_shop_admin(shop_id));

create policy banners_read on public.banners for select to anon, authenticated
  using (
    (is_active and public.is_active_shop(shop_id)
      and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now()))
    or public.is_shop_admin(shop_id)
  );
create policy banners_admin_write on public.banners for all to authenticated
  using (public.is_shop_admin(shop_id)) with check (public.is_shop_admin(shop_id));

-- Only PUBLIC, active, in-date coupons are listable. Private codes are validated server-side at checkout.
create policy coupons_read on public.coupons for select to anon, authenticated
  using (
    (is_public and is_active and public.is_active_shop(shop_id)
      and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now()))
    or public.is_shop_admin(shop_id)
  );
create policy coupons_admin_write on public.coupons for all to authenticated
  using (public.is_shop_admin(shop_id)) with check (public.is_shop_admin(shop_id));

-- ── customers ───────────────────────────────────────────────────────────────
grant select on public.customers to authenticated;
grant update (full_name, phone) on public.customers to authenticated;  -- never shop_id/user_id/email
create policy customers_read on public.customers for select to authenticated
  using (user_id = (select auth.uid()) or public.is_shop_admin(shop_id));
create policy customers_update_own on public.customers for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- INSERT only via public.ensure_customer().

-- ── addresses ───────────────────────────────────────────────────────────────
grant select, insert, update, delete on public.addresses to authenticated;
create policy addresses_own on public.addresses for all to authenticated
  using (customer_id = public.my_customer_id(shop_id))
  with check (customer_id = public.my_customer_id(shop_id));
create policy addresses_admin_read on public.addresses for select to authenticated
  using (public.is_shop_admin(shop_id));

-- ── carts ───────────────────────────────────────────────────────────────────
grant select, insert, delete on public.carts to authenticated;
grant select, insert, update, delete on public.cart_items to authenticated;
create policy carts_own on public.carts for all to authenticated
  using (customer_id = public.my_customer_id(shop_id))
  with check (customer_id = public.my_customer_id(shop_id));
create policy cart_items_own on public.cart_items for all to authenticated
  using (exists (select 1 from public.carts c where c.id = cart_id and c.customer_id = public.my_customer_id(c.shop_id)))
  with check (exists (select 1 from public.carts c where c.id = cart_id and c.customer_id = public.my_customer_id(c.shop_id)));

-- ── orders (read-only for clients) ───────────────────────────────────────────
grant select on public.orders, public.order_items, public.order_status_history to authenticated;
create policy orders_read on public.orders for select to authenticated
  using (customer_id = public.my_customer_id(shop_id) or public.is_shop_admin(shop_id));
create policy order_items_read on public.order_items for select to authenticated
  using (exists (
    select 1 from public.orders o where o.id = order_id
      and (o.customer_id = public.my_customer_id(o.shop_id) or public.is_shop_admin(o.shop_id))));
create policy order_history_read on public.order_status_history for select to authenticated
  using (exists (
    select 1 from public.orders o where o.id = order_id
      and (o.customer_id = public.my_customer_id(o.shop_id) or public.is_shop_admin(o.shop_id))));

-- ── payments: admins of the shop only (customers see orders.payment_status) ─────
grant select on public.payments to authenticated;
create policy payments_admin_read on public.payments for select to authenticated
  using (public.is_shop_admin(shop_id));

-- ── reviews ─────────────────────────────────────────────────────────────────
grant select on public.reviews to anon, authenticated;
grant insert (shop_id, product_id, customer_id, rating, title, body) on public.reviews to authenticated;
grant update (rating, title, body, is_published) on public.reviews to authenticated;
grant delete on public.reviews to authenticated;
create policy reviews_read on public.reviews for select to anon, authenticated
  using ((is_published and public.is_active_shop(shop_id))
         or customer_id = public.my_customer_id(shop_id)
         or public.is_shop_admin(shop_id));
-- Verified purchases only. Only shop admins may change is_published (enforced by trigger below).
create policy reviews_insert_own on public.reviews for insert to authenticated
  with check (customer_id = public.my_customer_id(shop_id) and public.has_purchased(product_id) and is_published);
create policy reviews_update_own on public.reviews for update to authenticated
  using (customer_id = public.my_customer_id(shop_id))
  with check (customer_id = public.my_customer_id(shop_id));

create or replace function public.guard_review_publish() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.is_published is distinct from old.is_published
     and (select auth.role()) in ('anon', 'authenticated')
     and not public.is_shop_admin(old.shop_id) then
    raise exception 'only shop admins can change review visibility' using errcode = '42501';
  end if;
  if new.product_id <> old.product_id or new.customer_id <> old.customer_id or new.shop_id <> old.shop_id then
    raise exception 'review ownership cannot change' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function public.guard_review_publish() from public, anon, authenticated;
create trigger reviews_guard_publish before update on public.reviews
  for each row execute function public.guard_review_publish();
create policy reviews_delete_own on public.reviews for delete to authenticated
  using (customer_id = public.my_customer_id(shop_id));
create policy reviews_admin_moderate on public.reviews for update to authenticated
  using (public.is_shop_admin(shop_id)) with check (public.is_shop_admin(shop_id));
create policy reviews_admin_delete on public.reviews for delete to authenticated
  using (public.is_shop_admin(shop_id));

-- ── wishlists ───────────────────────────────────────────────────────────────
grant select, insert, delete on public.wishlists to authenticated;
create policy wishlists_own on public.wishlists for all to authenticated
  using (customer_id = public.my_customer_id(shop_id))
  with check (customer_id = public.my_customer_id(shop_id));

-- shop_secrets, otp_requests: RLS forced, no grants, no policies → service role only.
