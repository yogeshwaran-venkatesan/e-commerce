-- ════════════════════════════════════════════════════════════════════════════
-- Angadi — LOOSE ITEMS + STOCK SYNC WITH THE SHOP'S BILLING SOFTWARE
--
-- 1. Loose items (rice, dal, oil sold by weight/volume):
--    products.stock_unit = 'piece' (default, stock per variant as before) | 'g' | 'ml'.
--    A loose product has ONE stock pool (product_stock.quantity, in grams or ml) and its
--    variants are packs (product_variants.pack_size, e.g. 500 = 500 g). An order of 2 × 500 g
--    takes 1000 g from the pool. product_stock.reserve is a safety buffer hidden from the
--    website (loose stock is never exact).
--    The packs' inventory rows become a MIRROR: inventory.quantity = whole packs available
--    = floor((pool − reserve) / pack_size), kept up to date by a trigger. So the storefront,
--    cart and checkout preview keep reading inventory unchanged; place_order checks the pool.
-- 2. Matching codes from billing software: product_variants.barcode and products.billing_code
--    (the item code in the shop's billing software), besides the variant SKU.
-- 3. apply_stock_counts(): sets stock from a billing export / sync agent (service role only;
--    called by the stock-sync Edge Function), with preview (dry run) and an optional
--    "take off online orders placed after the count" adjustment.
-- 4. stock_sync_keys (device keys for sync agents, hashed), stock_sync_settings, stock_sync_runs.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. columns ─────────────────────────────────────────────────────────────────
alter table public.products
  add column stock_unit   text not null default 'piece' check (stock_unit in ('piece', 'g', 'ml')),
  add column billing_code text check (billing_code ~ '^[^[:cntrl:]]{1,64}$' and billing_code = btrim(billing_code));
create unique index products_billing_code_uq on public.products (shop_id, lower(billing_code)) where billing_code is not null;

alter table public.product_variants
  add column pack_size integer check (pack_size is null or pack_size between 1 and 1000000),
  add column barcode   text check (barcode ~ '^[A-Za-z0-9-]{4,64}$');
create unique index product_variants_barcode_uq on public.product_variants (shop_id, lower(barcode)) where barcode is not null;
create index product_variants_sku_lower_idx on public.product_variants (shop_id, lower(sku));

-- Snapshot: grams/ml taken from the pool per 1 quantity (null = counted in pieces).
alter table public.order_items
  add column stock_units integer check (stock_units is null or stock_units > 0);
create index order_items_product_idx on public.order_items (product_id);

-- ── the stock pool of a loose product ─────────────────────────────────────────────
create table public.product_stock (
  product_id           uuid primary key,
  shop_id              uuid not null,
  quantity             bigint not null default 0 check (quantity between 0 and 100000000000),
  reserve              integer not null default 0 check (reserve between 0 and 100000000),
  low_stock_threshold  integer not null default 1000 check (low_stock_threshold between 0 and 100000000),
  updated_at           timestamptz not null default now(),
  foreign key (shop_id, product_id) references public.products (shop_id, id) on delete cascade
);
create index product_stock_shop_idx on public.product_stock (shop_id);
create trigger product_stock_updated_at before update on public.product_stock for each row execute function public.set_updated_at();

alter table public.product_stock enable row level security;
revoke all on public.product_stock from anon, authenticated;
grant select on public.product_stock to authenticated;
grant all on public.product_stock to service_role;
-- Admins read it; writes only through admin_save_product / place_order / apply_stock_counts.
create policy product_stock_admin_read on public.product_stock for select to authenticated
  using (public.is_shop_admin(shop_id));

-- Mirror: each pack's inventory row = whole packs the website may sell.
create or replace function public.refresh_pack_stock(p_product_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.inventory i
     set quantity = least(greatest((ps.quantity - ps.reserve) / v.pack_size, 0), 2147483647)::integer,
         low_stock_threshold = least(ceil(ps.low_stock_threshold::numeric / v.pack_size), 2147483647)::integer
    from public.product_variants v
    join public.products p on p.id = v.product_id
    join public.product_stock ps on ps.product_id = p.id
   where v.product_id = p_product_id and i.variant_id = v.id
     and p.stock_unit <> 'piece' and v.pack_size is not null;
end $$;
revoke execute on function public.refresh_pack_stock(uuid) from public, anon, authenticated;
grant execute on function public.refresh_pack_stock(uuid) to service_role;

create or replace function public.product_stock_mirror() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.refresh_pack_stock(new.product_id);
  return null;
end $$;
create trigger product_stock_mirror after insert or update on public.product_stock
  for each row execute function public.product_stock_mirror();

-- ── 2. place_order: pieces from inventory, loose packs from the pool ──────────────────
-- Same contract as before (see 20261204000100_checkout.sql); stock part changed:
--   • piece variants: lock inventory rows in variant order, check, decrement (as before);
--   • loose packs: grouped per product, lock product_stock rows in product order, check
--     Σ quantity × pack_size against (pool − reserve), decrement (mirror trigger updates packs).
-- Lock order is always inventory → product_stock (apply_stock_counts uses the same order).
create or replace function public.place_order(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_shop     uuid := (p ->> 'shop_id')::uuid;
  v_method   text := p ->> 'payment_method';
  v_item     record;
  v_stock    bigint;
  v_number   integer;
  v_order    public.orders;
  v_status   text;
begin
  if v_method not in ('razorpay', 'cod') then
    raise exception 'INVALID_PAYMENT_METHOD' using errcode = 'P0001';
  end if;
  if jsonb_array_length(coalesce(p -> 'items', '[]'::jsonb)) = 0 then
    raise exception 'EMPTY_CART' using errcode = 'P0001';
  end if;

  -- Pieces: lock rows in a fixed order (no deadlocks between concurrent checkouts).
  for v_item in
    select (value ->> 'variant_id')::uuid as variant_id, sum((value ->> 'quantity')::integer)::integer as qty
    from jsonb_array_elements(p -> 'items')
    left join public.product_variants v on v.id = (value ->> 'variant_id')::uuid
    left join public.products pr on pr.id = v.product_id
    where coalesce(pr.stock_unit, 'piece') = 'piece' or v.pack_size is null
    group by 1 order by 1
  loop
    select i.quantity into v_stock
    from public.inventory i
    where i.variant_id = v_item.variant_id and i.shop_id = v_shop
    for update;
    if v_stock is null or v_stock < v_item.qty then
      raise exception 'OUT_OF_STOCK:%', v_item.variant_id using errcode = 'P0001';
    end if;
    update public.inventory set quantity = quantity - v_item.qty where variant_id = v_item.variant_id;
  end loop;

  -- Loose packs: one pool per product.
  for v_item in
    select v.product_id, min(v.id::text) as first_variant,
           sum((value ->> 'quantity')::bigint * v.pack_size)::bigint as need
    from jsonb_array_elements(p -> 'items')
    join public.product_variants v on v.id = (value ->> 'variant_id')::uuid and v.shop_id = v_shop
    join public.products pr on pr.id = v.product_id
    where pr.stock_unit <> 'piece' and v.pack_size is not null
    group by v.product_id order by v.product_id
  loop
    select ps.quantity - ps.reserve into v_stock
    from public.product_stock ps
    where ps.product_id = v_item.product_id and ps.shop_id = v_shop
    for update;
    if v_stock is null or v_stock < v_item.need then
      raise exception 'OUT_OF_STOCK:%', v_item.first_variant using errcode = 'P0001';
    end if;
    update public.product_stock set quantity = quantity - v_item.need where product_id = v_item.product_id;
  end loop;

  -- Coupon: consume one use (usage_limit is enforced under the row lock).
  if p ->> 'coupon_id' is not null then
    update public.coupons
      set used_count = used_count + 1
      where id = (p ->> 'coupon_id')::uuid and shop_id = v_shop
        and (usage_limit is null or used_count < usage_limit);
    if not found then
      raise exception 'COUPON_EXHAUSTED' using errcode = 'P0001';
    end if;
  end if;

  insert into public.shop_order_counters as c (shop_id, last_number) values (v_shop, 1001)
  on conflict (shop_id) do update set last_number = c.last_number + 1
  returning last_number into v_number;

  v_status := case when v_method = 'cod' then 'new' else 'pending_payment' end;

  insert into public.orders (
    shop_id, order_number, customer_id, status, payment_status, payment_method,
    subtotal, discount, shipping_fee, total, coupon_code, coupon_id, shipping_option_id,
    shipping_address, contact, notes, delivery_slot, guest_token_hash
  ) values (
    v_shop, v_number::text, nullif(p ->> 'customer_id', '')::uuid, v_status, 'pending', v_method,
    (p ->> 'subtotal')::integer, (p ->> 'discount')::integer, (p ->> 'shipping_fee')::integer, (p ->> 'total')::integer,
    p ->> 'coupon_code', nullif(p ->> 'coupon_id', '')::uuid, p ->> 'shipping_option_id',
    p -> 'shipping_address', p -> 'contact', left(p ->> 'notes', 500),
    case when jsonb_typeof(p -> 'delivery_slot') = 'object' then p -> 'delivery_slot' end,
    p ->> 'guest_token_hash'
  ) returning * into v_order;

  insert into public.order_items (shop_id, order_id, product_id, variant_id, name, sku, options, unit_price, quantity, line_total, stock_units)
  select v_shop, v_order.id,
         (value ->> 'product_id')::uuid, (value ->> 'variant_id')::uuid,
         value -> 'name', value ->> 'sku', coalesce(value -> 'options', '{}'::jsonb),
         (value ->> 'unit_price')::integer, (value ->> 'quantity')::integer,
         (value ->> 'unit_price')::integer * (value ->> 'quantity')::integer,
         case when pr.stock_unit <> 'piece' then v.pack_size end
  from jsonb_array_elements(p -> 'items')
  left join public.product_variants v on v.id = (value ->> 'variant_id')::uuid
  left join public.products pr on pr.id = v.product_id;

  insert into public.order_status_history (shop_id, order_id, status, note)
  values (v_shop, v_order.id, v_status, case when v_method = 'cod' then 'Cash on delivery' else 'Awaiting online payment' end);

  return jsonb_build_object('order_id', v_order.id, 'order_number', v_order.order_number, 'status', v_status, 'total', v_order.total);
end $$;

-- Gives a cancelled order's stock and coupon use back, once: pieces to inventory, loose to the pool.
create or replace function public.release_order_stock(p_order_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null or v_order.stock_released then return; end if;

  update public.inventory i
    set quantity = i.quantity + s.qty
    from (
      select oi.variant_id, sum(oi.quantity)::integer as qty
      from public.order_items oi
      where oi.order_id = p_order_id and oi.variant_id is not null and oi.stock_units is null
      group by oi.variant_id
    ) s
    where i.variant_id = s.variant_id;

  update public.product_stock ps
    set quantity = ps.quantity + s.units
    from (
      select oi.product_id, sum(oi.quantity::bigint * oi.stock_units)::bigint as units
      from public.order_items oi
      where oi.order_id = p_order_id and oi.product_id is not null and oi.stock_units is not null
      group by oi.product_id
    ) s
    where ps.product_id = s.product_id;

  if v_order.coupon_id is not null then
    update public.coupons set used_count = greatest(used_count - 1, 0) where id = v_order.coupon_id;
  end if;

  update public.orders set stock_released = true where id = p_order_id;
end $$;

-- ── product editor: + stock_unit, billing_code, loose pool, pack_size, barcode ─────────────
-- p = { id|null, shop_id, category_id|null, slug, name, description|null, price, compare_at_price|null,
--       hsn_code|null, gst_rate, is_active, is_featured, is_new, is_on_sale,
--       stock_unit: 'piece'|'g'|'ml' (default 'piece'), billing_code|null,
--       loose: { quantity, reserve, low_stock_threshold }   (grams/ml; only when stock_unit <> 'piece'),
--       variants: [{ id|null, sku, barcode|null, options, price|null, is_active,
--                    quantity, low_stock_threshold,      (pieces only; ignored for loose packs)
--                    pack_size }],                       (loose only: grams/ml per pack, required)
--       images:   [{ url, alt|null }] }
-- Errors (P0001): SLUG_TAKEN, SKU_TAKEN:<sku>, BARCODE_TAKEN:<barcode>, BILLING_CODE_TAKEN,
--                 NO_VARIANTS, PACK_SIZE_REQUIRED, INVALID_INPUT
create or replace function public.admin_save_product(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_shop    uuid := (p ->> 'shop_id')::uuid;
  v_id      uuid := nullif(p ->> 'id', '')::uuid;
  v_unit    text := coalesce(nullif(p ->> 'stock_unit', ''), 'piece');
  v_loose   boolean;
  v_bcode   text := nullif(btrim(coalesce(p ->> 'billing_code', '')), '');
  v_var     jsonb;
  v_var_id  uuid;
  v_keep    uuid[] := array[]::uuid[];
  v_img     jsonb;
  v_sort    integer := 0;
  v_sku     text;
  v_barcode text;
begin
  if v_shop is null or not public.is_shop_admin(v_shop) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if v_unit not in ('piece', 'g', 'ml') then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  v_loose := v_unit <> 'piece';
  if jsonb_typeof(p -> 'variants') <> 'array' or jsonb_array_length(p -> 'variants') = 0 then
    raise exception 'NO_VARIANTS' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p -> 'variants') > 100 or jsonb_array_length(coalesce(p -> 'images', '[]'::jsonb)) > 20 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  if v_loose and exists (
    select 1 from jsonb_array_elements(p -> 'variants')
    where coalesce(value ->> 'pack_size', '') !~ '^[1-9][0-9]{0,6}$'
  ) then
    raise exception 'PACK_SIZE_REQUIRED' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.products where shop_id = v_shop and slug = p ->> 'slug' and id is distinct from v_id) then
    raise exception 'SLUG_TAKEN' using errcode = 'P0001';
  end if;
  if v_bcode is not null and exists (
    select 1 from public.products where shop_id = v_shop and lower(billing_code) = lower(v_bcode) and id is distinct from v_id
  ) then
    raise exception 'BILLING_CODE_TAKEN' using errcode = 'P0001';
  end if;

  begin
    if v_id is null then
      insert into public.products (shop_id, category_id, slug, name, description, price, compare_at_price,
                                   hsn_code, gst_rate, is_active, is_featured, is_new, is_on_sale, stock_unit, billing_code)
      values (v_shop, nullif(p ->> 'category_id', '')::uuid, p ->> 'slug', p -> 'name', p -> 'description',
              (p ->> 'price')::integer, nullif(p ->> 'compare_at_price', '')::integer,
              nullif(p ->> 'hsn_code', ''), coalesce((p ->> 'gst_rate')::numeric, 0),
              coalesce((p ->> 'is_active')::boolean, true), coalesce((p ->> 'is_featured')::boolean, false),
              coalesce((p ->> 'is_new')::boolean, false), coalesce((p ->> 'is_on_sale')::boolean, false),
              v_unit, v_bcode)
      returning id into v_id;
    else
      update public.products set
        category_id = nullif(p ->> 'category_id', '')::uuid, slug = p ->> 'slug', name = p -> 'name',
        description = p -> 'description', price = (p ->> 'price')::integer,
        compare_at_price = nullif(p ->> 'compare_at_price', '')::integer,
        hsn_code = nullif(p ->> 'hsn_code', ''), gst_rate = coalesce((p ->> 'gst_rate')::numeric, 0),
        is_active = coalesce((p ->> 'is_active')::boolean, true), is_featured = coalesce((p ->> 'is_featured')::boolean, false),
        is_new = coalesce((p ->> 'is_new')::boolean, false), is_on_sale = coalesce((p ->> 'is_on_sale')::boolean, false),
        stock_unit = v_unit, billing_code = v_bcode
      where id = v_id and shop_id = v_shop;
      if not found then raise exception 'not allowed' using errcode = '42501'; end if;
    end if;

    -- Variants: free SKUs of variants being removed first, so a SKU can move between rows.
    select coalesce(array_agg((value ->> 'id')::uuid), array[]::uuid[]) into v_keep
    from jsonb_array_elements(p -> 'variants') where nullif(value ->> 'id', '') is not null;
    delete from public.product_variants where product_id = v_id and shop_id = v_shop and not (id = any (v_keep));

    for v_var in select value from jsonb_array_elements(p -> 'variants') loop
      v_sku := v_var ->> 'sku';
      v_barcode := nullif(btrim(coalesce(v_var ->> 'barcode', '')), '');
      v_sort := v_sort + 1;
      if exists (select 1 from public.product_variants where shop_id = v_shop and sku = v_sku
                 and id is distinct from nullif(v_var ->> 'id', '')::uuid) then
        raise exception 'SKU_TAKEN:%', v_sku using errcode = 'P0001';
      end if;
      if v_barcode is not null and exists (
        select 1 from public.product_variants where shop_id = v_shop and lower(barcode) = lower(v_barcode)
          and id is distinct from nullif(v_var ->> 'id', '')::uuid
      ) then
        raise exception 'BARCODE_TAKEN:%', v_barcode using errcode = 'P0001';
      end if;
      if nullif(v_var ->> 'id', '') is null then
        insert into public.product_variants (shop_id, product_id, sku, barcode, options, price, is_active, sort_order, pack_size)
        values (v_shop, v_id, v_sku, v_barcode, coalesce(v_var -> 'options', '{}'::jsonb), nullif(v_var ->> 'price', '')::integer,
                coalesce((v_var ->> 'is_active')::boolean, true), v_sort,
                case when v_loose then (v_var ->> 'pack_size')::integer end)
        returning id into v_var_id;
      else
        update public.product_variants set
          sku = v_sku, barcode = v_barcode, options = coalesce(v_var -> 'options', '{}'::jsonb),
          price = nullif(v_var ->> 'price', '')::integer,
          is_active = coalesce((v_var ->> 'is_active')::boolean, true), sort_order = v_sort,
          pack_size = case when v_loose then (v_var ->> 'pack_size')::integer end
        where id = (v_var ->> 'id')::uuid and product_id = v_id and shop_id = v_shop
        returning id into v_var_id;
        if v_var_id is null then raise exception 'INVALID_INPUT' using errcode = 'P0001'; end if;
      end if;
      -- Loose packs: the row is a mirror, filled from the pool below.
      insert into public.inventory (variant_id, shop_id, quantity, low_stock_threshold)
      values (v_var_id, v_shop,
              case when v_loose then 0 else greatest(coalesce((v_var ->> 'quantity')::integer, 0), 0) end,
              case when v_loose then 0 else greatest(coalesce((v_var ->> 'low_stock_threshold')::integer, 5), 0) end)
      on conflict (variant_id) do update set
        quantity = case when v_loose then public.inventory.quantity else excluded.quantity end,
        low_stock_threshold = case when v_loose then public.inventory.low_stock_threshold else excluded.low_stock_threshold end;
      v_var_id := null;
    end loop;

    -- The loose pool (grams / ml); writing it refreshes the packs' mirror rows.
    if v_loose then
      insert into public.product_stock (product_id, shop_id, quantity, reserve, low_stock_threshold)
      values (v_id, v_shop,
              greatest(coalesce((p #>> '{loose,quantity}')::bigint, 0), 0),
              greatest(coalesce((p #>> '{loose,reserve}')::integer, 0), 0),
              greatest(coalesce((p #>> '{loose,low_stock_threshold}')::integer, 1000), 0))
      on conflict (product_id) do update set
        quantity = excluded.quantity, reserve = excluded.reserve, low_stock_threshold = excluded.low_stock_threshold;
    else
      delete from public.product_stock where product_id = v_id;
    end if;

    -- Images: replace the list (the editor sends the full, ordered list).
    delete from public.product_images where product_id = v_id and shop_id = v_shop;
    v_sort := 0;
    for v_img in select value from jsonb_array_elements(coalesce(p -> 'images', '[]'::jsonb)) loop
      v_sort := v_sort + 1;
      insert into public.product_images (shop_id, product_id, url, alt, sort_order)
      values (v_shop, v_id, v_img ->> 'url', v_img -> 'alt', v_sort);
    end loop;
  exception
    when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range then
      raise exception 'INVALID_INPUT' using errcode = 'P0001';
    when unique_violation then
      raise exception 'SKU_TAKEN' using errcode = 'P0001';
  end;
  return v_id;
end $$;
revoke execute on function public.admin_save_product(jsonb) from public, anon;
grant execute on function public.admin_save_product(jsonb) to authenticated;

-- Dashboard low stock: loose packs are judged by their pool (one row per loose product).
-- (admin_dashboard reads inventory; the mirror keeps quantity/threshold in packs, which is
--  good enough for the to-do list, so the dashboard function is unchanged.)

-- ── 3. stock sync: settings, device keys, history ─────────────────────────────────
create table public.stock_sync_settings (
  shop_id          uuid primary key references public.shops (id) on delete cascade,
  -- Take off online orders placed after the stock was counted (the shop does NOT enter
  -- online orders into its billing software). Off when it does, or they would count twice.
  subtract_online  boolean not null default true,
  -- How loose quantities arrive when a row has no unit: 'kg' (kg / litres) or 'g' (g / ml).
  loose_unit       text not null default 'kg' check (loose_unit in ('kg', 'g')),
  -- The upload page remembers which spreadsheet columns hold the code / quantity / unit / name.
  column_map       jsonb check (column_map is null or (jsonb_typeof(column_map) = 'object' and length(column_map::text) <= 2000)),
  updated_at       timestamptz not null default now()
);
create trigger stock_sync_settings_updated_at before update on public.stock_sync_settings for each row execute function public.set_updated_at();
alter table public.stock_sync_settings enable row level security;
revoke all on public.stock_sync_settings from anon, authenticated;
grant select, insert, update on public.stock_sync_settings to authenticated;
grant all on public.stock_sync_settings to service_role;
create policy stock_sync_settings_admin on public.stock_sync_settings for all to authenticated
  using (public.is_shop_admin(shop_id)) with check (public.is_shop_admin(shop_id));

-- Device keys for sync agents / billing-software integrations. Only a SHA-256 of the key is
-- stored; the key itself is shown once when created. Managed by the stock-sync Edge Function
-- (owner only); the owner can read the list (never the hash).
create table public.stock_sync_keys (
  id            uuid primary key default gen_random_uuid(),
  shop_id       uuid not null references public.shops (id) on delete cascade,
  name          text not null check (char_length(btrim(name)) between 1 and 60),
  key_hash      text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  key_prefix    text not null check (char_length(key_prefix) between 8 and 20),
  created_by    uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz,
  revoked_at    timestamptz
);
create index stock_sync_keys_shop_idx on public.stock_sync_keys (shop_id, created_at desc);
alter table public.stock_sync_keys enable row level security;
revoke all on public.stock_sync_keys from anon, authenticated;
grant select (id, shop_id, name, key_prefix, created_at, last_used_at, revoked_at) on public.stock_sync_keys to authenticated;
grant all on public.stock_sync_keys to service_role;
create policy stock_sync_keys_owner_read on public.stock_sync_keys for select to authenticated
  using (public.is_shop_owner(shop_id));

create table public.stock_sync_runs (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null references public.shops (id) on delete cascade,
  source      text not null check (source in ('upload', 'agent')),
  user_id     uuid references auth.users (id) on delete set null,
  key_id      uuid references public.stock_sync_keys (id) on delete set null,
  counted_at  timestamptz,
  subtract_online boolean not null default false,
  rows_total  integer not null default 0,
  matched     integer not null default 0,
  changed     integer not null default 0,
  problems    integer not null default 0,
  -- First problem rows (unmatched / invalid codes), for the history screen.
  problem_sample jsonb not null default '[]'::jsonb,
  created_at  timestamptz not null default now()
);
create index stock_sync_runs_shop_idx on public.stock_sync_runs (shop_id, created_at desc);
alter table public.stock_sync_runs enable row level security;
revoke all on public.stock_sync_runs from anon, authenticated;
grant select on public.stock_sync_runs to authenticated;
grant all on public.stock_sync_runs to service_role;
create policy stock_sync_runs_admin_read on public.stock_sync_runs for select to authenticated
  using (public.is_shop_admin(shop_id));

-- ── 4. apply_stock_counts ───────────────────────────────────────────────────────
-- p = { shop_id, items: [{ code, quantity (number), unit?: 'pcs'|'kg'|'g'|'l'|'ml' }],  (≤ 5000)
--       counted_at?: ISO time the stock was counted, subtract_online?: bool,
--       loose_unit?: 'kg'|'g' (unit of loose rows without a unit), dry_run?: bool (default true),
--       source: 'upload'|'agent', user_id?, key_id? }
-- A code matches a variant barcode, a variant SKU or a product billing code (case-insensitive).
--   • loose product → its pool (quantity converted to grams / ml);
--   • piece product → that variant (a billing code matches only a single-variant product).
-- Rows for the same item are added together (billing reports list batches separately).
-- Negative counts become 0. New stock = counted − (online orders since counted_at, if asked).
-- Returns { runId|null, summary: {rows, matched, changed, problems},
--           items: [{ productId, variantId|null, name, sku|null, unit, codes[], current, counted, onlineSince, next }],
--           problems: [{ code, problem: 'NOT_FOUND'|'AMBIGUOUS'|'MULTI_VARIANT'|'BAD_UNIT'|'NOT_WHOLE'|'BAD_QUANTITY' }] }
create or replace function public.stock_code_targets(p_shop_id uuid, p_code text)
returns table (product_id uuid, variant_id uuid, stock_unit text, variant_count integer)
language sql stable security definer set search_path = '' as $$
  with c as (
    select v.product_id, v.id as variant_id from public.product_variants v
     where v.shop_id = p_shop_id and lower(v.barcode) = lower(p_code)
    union
    select v.product_id, v.id from public.product_variants v
     where v.shop_id = p_shop_id and lower(v.sku) = lower(p_code)
    union
    select pr.id, null::uuid from public.products pr
     where pr.shop_id = p_shop_id and lower(pr.billing_code) = lower(p_code)
  )
  select distinct pr.id,
         case when pr.stock_unit <> 'piece' then null
              when c.variant_id is not null then c.variant_id
              when (select count(*) from public.product_variants v where v.product_id = pr.id) = 1
                then (select v.id from public.product_variants v where v.product_id = pr.id)
         end,
         pr.stock_unit,
         (select count(*)::integer from public.product_variants v where v.product_id = pr.id)
  from c join public.products pr on pr.id = c.product_id;
$$;
revoke execute on function public.stock_code_targets(uuid, text) from public, anon, authenticated;
grant execute on function public.stock_code_targets(uuid, text) to service_role;

create or replace function public.apply_stock_counts(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_shop      uuid := (p ->> 'shop_id')::uuid;
  v_dry       boolean := coalesce((p ->> 'dry_run')::boolean, true);
  v_counted   timestamptz := nullif(p ->> 'counted_at', '')::timestamptz;
  v_subtract  boolean := coalesce((p ->> 'subtract_online')::boolean, false) and nullif(p ->> 'counted_at', '') is not null;
  v_small     boolean := coalesce(p ->> 'loose_unit', 'kg') = 'g';
  v_item      jsonb;
  v_code      text;
  v_qty       numeric;
  v_unit      text;
  v_n         integer;
  v_t         record;
  v_base      numeric;
  v_problem   text;
  v_problems  jsonb := '[]'::jsonb;
  v_nproblems integer := 0;
  v_items     jsonb := '[]'::jsonb;
  v_rows      integer := 0;
  v_matched   integer := 0;
  v_changed   integer := 0;
  v_cur       bigint;
  v_online    bigint;
  v_next      bigint;
  v_run       uuid;
  v_tgt       record;
begin
  if v_shop is null or not exists (select 1 from public.shops where id = v_shop) then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p -> 'items') <> 'array' or jsonb_array_length(p -> 'items') > 5000 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  if coalesce(p ->> 'source', '') not in ('upload', 'agent') then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  create temp table if not exists pg_temp.stock_in (
    code text, product_id uuid, variant_id uuid, stock_unit text, base bigint
  ) on commit drop;
  truncate pg_temp.stock_in;

  -- 1. Match each row and convert it to pieces / grams / ml.
  for v_item in select value from jsonb_array_elements(p -> 'items') loop
    v_rows := v_rows + 1;
    v_code := btrim(coalesce(v_item ->> 'code', ''));
    v_unit := lower(nullif(btrim(coalesce(v_item ->> 'unit', '')), ''));
    v_qty := (v_item ->> 'quantity')::numeric;
    v_problem := null;

    select count(*) into v_n from public.stock_code_targets(v_shop, v_code);
    if v_qty is null then
      v_problem := 'BAD_QUANTITY';
    elsif v_code = '' or v_n = 0 then
      v_problem := 'NOT_FOUND';
    elsif v_n > 1 then
      v_problem := 'AMBIGUOUS';
    else
      select * into v_t from public.stock_code_targets(v_shop, v_code);
      if v_t.stock_unit = 'piece' and v_t.variant_id is null then
        v_problem := 'MULTI_VARIANT';
      elsif v_t.stock_unit = 'piece' then
        if v_unit is not null and v_unit not in ('pcs', 'pc', 'nos', 'no', 'units', 'unit', 'each') then
          v_problem := 'BAD_UNIT';
        elsif v_qty <> trunc(v_qty) then
          v_problem := 'NOT_WHOLE';
        else
          v_base := v_qty;
        end if;
      else
        -- g products take kg/g; ml products take l/ml (a bare number uses loose_unit).
        if v_unit is null then
          v_base := case when v_small then v_qty else v_qty * 1000 end;
        elsif (v_t.stock_unit = 'g' and v_unit in ('kg', 'kgs')) or (v_t.stock_unit = 'ml' and v_unit in ('l', 'ltr', 'litre', 'liter', 'lt')) then
          v_base := v_qty * 1000;
        elsif (v_t.stock_unit = 'g' and v_unit in ('g', 'gm', 'gms', 'gram', 'grams')) or (v_t.stock_unit = 'ml' and v_unit = 'ml') then
          v_base := v_qty;
        else
          v_problem := 'BAD_UNIT';
        end if;
      end if;
    end if;

    if v_problem is null then
      v_matched := v_matched + 1;
      insert into pg_temp.stock_in values (v_code, v_t.product_id, v_t.variant_id, v_t.stock_unit,
                                   least(greatest(round(v_base), 0), 100000000000)::bigint);
    else
      v_nproblems := v_nproblems + 1;
      if jsonb_array_length(v_problems) < 500 then
        v_problems := v_problems || jsonb_build_object('code', left(v_code, 64), 'problem', v_problem);
      end if;
    end if;
  end loop;

  -- 2. Per item: lock (pieces first, then pools — same order as place_order), compare, write.
  for v_tgt in
    select s.product_id, s.variant_id, s.stock_unit, sum(s.base)::bigint as counted,
           array_agg(distinct s.code) as codes
    from pg_temp.stock_in s
    group by s.product_id, s.variant_id, s.stock_unit
    order by (s.stock_unit <> 'piece'), coalesce(s.variant_id, s.product_id)
  loop
    if v_tgt.stock_unit = 'piece' then
      if v_dry then
        select i.quantity into v_cur from public.inventory i where i.variant_id = v_tgt.variant_id;
      else
        select i.quantity into v_cur from public.inventory i where i.variant_id = v_tgt.variant_id for update;
      end if;
      v_online := 0;
      if v_subtract then
        select coalesce(sum(oi.quantity), 0) into v_online
        from public.order_items oi join public.orders o on o.id = oi.order_id
        where o.shop_id = v_shop and oi.variant_id = v_tgt.variant_id and oi.stock_units is null
          and o.created_at > v_counted and not o.stock_released;
      end if;
      v_next := least(greatest(v_tgt.counted - v_online, 0), 2147483647);
      if not v_dry then
        if v_cur is null then
          insert into public.inventory (variant_id, shop_id, quantity) values (v_tgt.variant_id, v_shop, v_next);
        elsif v_cur <> v_next then
          update public.inventory set quantity = v_next where variant_id = v_tgt.variant_id;
        end if;
      end if;
    else
      if v_dry then
        select ps.quantity into v_cur from public.product_stock ps where ps.product_id = v_tgt.product_id;
      else
        select ps.quantity into v_cur from public.product_stock ps where ps.product_id = v_tgt.product_id for update;
      end if;
      v_online := 0;
      if v_subtract then
        select coalesce(sum(oi.quantity::bigint * oi.stock_units), 0) into v_online
        from public.order_items oi join public.orders o on o.id = oi.order_id
        where o.shop_id = v_shop and oi.product_id = v_tgt.product_id and oi.stock_units is not null
          and o.created_at > v_counted and not o.stock_released;
      end if;
      v_next := greatest(v_tgt.counted - v_online, 0);
      if not v_dry then
        if v_cur is null then
          insert into public.product_stock (product_id, shop_id, quantity) values (v_tgt.product_id, v_shop, v_next);
        elsif v_cur <> v_next then
          update public.product_stock set quantity = v_next where product_id = v_tgt.product_id;
        end if;
      end if;
    end if;
    if coalesce(v_cur, -1) <> v_next then v_changed := v_changed + 1; end if;

    v_items := v_items || (
      select jsonb_build_object(
        'productId', pr.id, 'variantId', v_tgt.variant_id, 'name', pr.name,
        'sku', (select v.sku from public.product_variants v where v.id = v_tgt.variant_id),
        'unit', v_tgt.stock_unit, 'codes', to_jsonb(v_tgt.codes),
        'current', coalesce(v_cur, 0), 'counted', v_tgt.counted, 'onlineSince', v_online, 'next', v_next)
      from public.products pr where pr.id = v_tgt.product_id);
  end loop;

  if not v_dry then
    insert into public.stock_sync_runs (shop_id, source, user_id, key_id, counted_at, subtract_online,
                                        rows_total, matched, changed, problems, problem_sample)
    values (v_shop, p ->> 'source', nullif(p ->> 'user_id', '')::uuid, nullif(p ->> 'key_id', '')::uuid,
            v_counted, v_subtract, v_rows, v_matched, v_changed, v_nproblems,
            (select coalesce(jsonb_agg(e), '[]'::jsonb) from (select e from jsonb_array_elements(v_problems) e limit 50) x))
    returning id into v_run;
  end if;

  return jsonb_build_object(
    'runId', v_run,
    'summary', jsonb_build_object('rows', v_rows, 'matched', v_matched, 'changed', v_changed, 'problems', v_nproblems),
    'items', v_items,
    'problems', v_problems);
exception
  when invalid_text_representation or numeric_value_out_of_range or datetime_field_overflow or invalid_datetime_format then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
end $$;
revoke execute on function public.apply_stock_counts(jsonb) from public, anon, authenticated;
grant execute on function public.apply_stock_counts(jsonb) to service_role;
