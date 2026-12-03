-- ════════════════════════════════════════════════════════════════════════════
-- Angadi — helper functions & RPCs
-- All SECURITY DEFINER functions pin search_path = '' and fully qualify names.
-- ════════════════════════════════════════════════════════════════════════════

-- Is the signed-in user an admin (owner/staff) of this shop?
create or replace function public.is_shop_admin(p_shop_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.admin_users a
    where a.shop_id = p_shop_id and a.user_id = (select auth.uid())
  );
$$;

-- The signed-in user's customer id in this shop (null if not a customer there).
create or replace function public.my_customer_id(p_shop_id uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select c.id from public.customers c
  where c.shop_id = p_shop_id and c.user_id = (select auth.uid());
$$;

create or replace function public.is_active_shop(p_shop_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.shops s where s.id = p_shop_id and s.status = 'active');
$$;

-- Verified purchase: the signed-in customer has a DELIVERED order containing this product.
create or replace function public.has_purchased(p_product_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.order_items oi
    join public.orders o on o.id = oi.order_id
    join public.customers c on c.id = o.customer_id
    where oi.product_id = p_product_id
      and o.status = 'delivered'
      and c.user_id = (select auth.uid())
  );
$$;

-- Called by the app right after sign-in (email or WhatsApp) to join this shop as a customer.
create or replace function public.ensure_customer(p_shop_slug text) returns public.customers
language plpgsql security definer set search_path = '' as $$
declare
  v_uid  uuid := auth.uid();
  v_shop uuid;
  v_user record;
  v_row  public.customers;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select s.id into v_shop from public.shops s where s.slug = p_shop_slug and s.status = 'active';
  if v_shop is null then
    raise exception 'shop not found' using errcode = 'P0002';
  end if;

  select u.email, u.phone, u.raw_user_meta_data into v_user from auth.users u where u.id = v_uid;

  insert into public.customers (shop_id, user_id, full_name, email, phone)
  values (
    v_shop,
    v_uid,
    left(nullif(btrim(v_user.raw_user_meta_data ->> 'full_name'), ''), 120),
    nullif(v_user.email, ''),
    case when coalesce(v_user.phone, '') = '' then null else '+' || ltrim(v_user.phone, '+') end
  )
  on conflict (shop_id, user_id) do update
    set email = coalesce(public.customers.email, excluded.email),
        phone = coalesce(public.customers.phone, excluded.phone),
        full_name = coalesce(public.customers.full_name, excluded.full_name)
  returning * into v_row;

  return v_row;
end $$;

-- Admin: move an order along new → packing → shipped → delivered, or cancel it.
-- Refunds go through a payments Edge Function (Batch 4), never through this RPC.
create or replace function public.admin_update_order_status(p_order_id uuid, p_status text, p_note text default null)
returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_allowed text[];
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null or not public.is_shop_admin(v_order.shop_id) then
    -- Same error whether the order is missing or belongs to another shop (no IDOR oracle).
    raise exception 'order not found' using errcode = 'P0002';
  end if;

  v_allowed := case v_order.status
    when 'pending_payment' then array['cancelled']
    when 'new'             then array['packing', 'cancelled']
    when 'packing'         then array['shipped', 'cancelled']
    when 'shipped'         then array['delivered']
    else array[]::text[]
  end;

  if not (p_status = any (v_allowed)) then
    raise exception 'invalid status change % → %', v_order.status, p_status using errcode = '22023';
  end if;

  update public.orders set status = p_status where id = p_order_id returning * into v_order;
  insert into public.order_status_history (shop_id, order_id, status, note, changed_by)
  values (v_order.shop_id, v_order.id, p_status, left(p_note, 500), auth.uid());

  return v_order;
end $$;

-- Operator-only (SQL editor / service role): make an existing auth user an admin of a shop.
create or replace function public.grant_shop_admin(p_shop_slug text, p_email text, p_role text default 'owner')
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_shop uuid;
  v_user uuid;
begin
  select id into v_shop from public.shops where slug = p_shop_slug;
  if v_shop is null then raise exception 'shop % not found', p_shop_slug; end if;
  select id into v_user from auth.users where lower(email) = lower(p_email);
  if v_user is null then raise exception 'no auth user with email %', p_email; end if;
  insert into public.admin_users (shop_id, user_id, role) values (v_shop, v_user, p_role)
  on conflict (shop_id, user_id) do update set role = excluded.role;
end $$;

-- Keep products.rating_avg / rating_count in sync with published reviews.
create or replace function public.refresh_product_rating() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_product uuid := coalesce(new.product_id, old.product_id);
begin
  update public.products p
  set rating_count = s.cnt, rating_avg = s.avg
  from (
    select count(*)::int as cnt, coalesce(round(avg(r.rating)::numeric, 2), 0) as avg
    from public.reviews r where r.product_id = v_product and r.is_published
  ) s
  where p.id = v_product;
  return null;
end $$;

create trigger reviews_refresh_rating
after insert or update or delete on public.reviews
for each row execute function public.refresh_product_rating();

-- ── Function privileges ───────────────────────────────────────────────────────
-- Postgres grants EXECUTE to PUBLIC by default; lock everything down, then open precisely.
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function public.is_shop_admin(uuid)        to anon, authenticated;
grant execute on function public.my_customer_id(uuid)       to anon, authenticated;
grant execute on function public.is_active_shop(uuid)       to anon, authenticated;
grant execute on function public.has_purchased(uuid)        to authenticated;
grant execute on function public.ensure_customer(text)      to authenticated;
grant execute on function public.admin_update_order_status(uuid, text, text) to authenticated;
-- grant_shop_admin: intentionally NOT granted to anon/authenticated (operator only).
grant execute on all functions in schema public to service_role;
