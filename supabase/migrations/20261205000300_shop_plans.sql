-- ════════════════════════════════════════════════════════════════════════════
-- Angadi — per-shop PLAN (set by the platform operator only, never by the shop).
--   • max_products / max_photos: base plan 50 products + 50 product photos per shop;
--     the operator raises them when the shop pays for more.
--   • refund_mode: 'manual' (owner marks a refund done) or 'razorpay' (one-click refund API).
-- A shop without a row gets the defaults. Shops can READ their plan (admin panel shows usage)
-- but no client can write it: no insert/update/delete policy, privileges revoked.
-- Change a plan in the Supabase SQL editor, e.g.
--   insert into shop_plans (shop_id, max_products, max_photos) values ('<shop uuid>', 200, 400)
--   on conflict (shop_id) do update set max_products = 200, max_photos = 400;
-- ════════════════════════════════════════════════════════════════════════════
create table public.shop_plans (
  shop_id       uuid primary key references public.shops (id) on delete cascade,
  max_products  integer not null default 50 check (max_products between 0 and 100000),
  max_photos    integer not null default 50 check (max_photos between 0 and 1000000),
  refund_mode   text not null default 'manual' check (refund_mode in ('manual', 'razorpay')),
  updated_at    timestamptz not null default now()
);
create trigger shop_plans_updated_at before update on public.shop_plans for each row execute function public.set_updated_at();

alter table public.shop_plans enable row level security;
revoke all on public.shop_plans from anon, authenticated;
grant select on public.shop_plans to authenticated;
grant all on public.shop_plans to service_role;
create policy shop_plans_admin_read on public.shop_plans for select to authenticated
  using (public.is_shop_admin(shop_id));

-- Effective limits (defaults when the shop has no row). Internal helper, not callable by clients.
create or replace function public.shop_limits(p_shop_id uuid, out max_products integer, out max_photos integer, out refund_mode text)
language sql stable security definer set search_path = '' as $$
  select coalesce(p.max_products, 50), coalesce(p.max_photos, 50), coalesce(p.refund_mode, 'manual')
  from (select 1) one left join public.shop_plans p on p.shop_id = p_shop_id;
$$;
revoke execute on function public.shop_limits(uuid) from public, anon, authenticated;
grant execute on function public.shop_limits(uuid) to service_role;

-- What the admin panel shows: { maxProducts, maxPhotos, refundMode, products, photos }.
create or replace function public.admin_plan_usage(p_shop_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_lim record;
begin
  if not public.is_shop_admin(p_shop_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into v_lim from public.shop_limits(p_shop_id);
  return jsonb_build_object(
    'maxProducts', v_lim.max_products,
    'maxPhotos', v_lim.max_photos,
    'refundMode', v_lim.refund_mode,
    'products', (select count(*) from public.products where shop_id = p_shop_id),
    'photos', (select count(*) from public.product_images where shop_id = p_shop_id)
  );
end $$;
revoke execute on function public.admin_plan_usage(uuid) from public, anon;
grant execute on function public.admin_plan_usage(uuid) to authenticated;

-- ── enforcement (every writer: admin panel, RPCs, SQL editor, seed) ─────────────
-- The advisory lock serialises concurrent inserts for one shop so two saves can't both
-- slip under the limit. Error codes are stable for the UI: PLAN_LIMIT_PRODUCTS / PLAN_LIMIT_PHOTOS.
create or replace function public.enforce_product_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_max integer;
begin
  perform pg_advisory_xact_lock(hashtext('plan-products:' || new.shop_id::text));
  select max_products into v_max from public.shop_limits(new.shop_id);
  if (select count(*) from public.products where shop_id = new.shop_id) >= v_max then
    raise exception 'PLAN_LIMIT_PRODUCTS' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger products_plan_limit before insert on public.products
  for each row execute function public.enforce_product_limit();

create or replace function public.enforce_photo_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_max integer;
begin
  perform pg_advisory_xact_lock(hashtext('plan-photos:' || new.shop_id::text));
  select max_photos into v_max from public.shop_limits(new.shop_id);
  if (select count(*) from public.product_images where shop_id = new.shop_id) >= v_max then
    raise exception 'PLAN_LIMIT_PHOTOS' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger product_images_plan_limit before insert on public.product_images
  for each row execute function public.enforce_photo_limit();

-- ── Storage quota: stored files per shop folder ─────────────────────────────────
-- Product photos: the plan's photo limit + 20 spare (a replaced photo is uploaded before the
-- old file is removed; the editor deletes files it no longer uses). Banners: 30 files.
create or replace function public.media_quota_ok(p_name text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_parts text[] := string_to_array(p_name, '/');
  v_max integer;
begin
  if not public.can_manage_media(p_name) then
    return false;
  end if;
  if v_parts[2] = 'banners' then
    v_max := 30;
  else
    select max_photos + 20 into v_max from public.shop_limits(v_parts[1]::uuid);
  end if;
  return (select count(*) from storage.objects
          where bucket_id = 'shop-media' and name like v_parts[1] || '/' || v_parts[2] || '/%') < v_max;
end $$;
revoke execute on function public.media_quota_ok(text) from public, anon;
grant execute on function public.media_quota_ok(text) to authenticated;

drop policy shop_media_insert on storage.objects;
create policy shop_media_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'shop-media' and public.media_quota_ok(name));
