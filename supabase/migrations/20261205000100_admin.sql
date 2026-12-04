-- ════════════════════════════════════════════════════════════════════════════
-- Angadi — Batch 4: admin panel
--
--   • Roles: OWNER does everything; STAFF handles orders, products, stock, categories
--     and reviews. Owner only: coupons, banners, payments/refunds, settings, staff.
--   • Product photos + banner images: Storage bucket "shop-media", folder <shop_id>/…
--   • GST: per-product HSN + rate (prices INCLUDE GST), snapshotted on order items;
--     invoices numbered per shop per financial year, stored as an immutable snapshot.
--   • Refunds: orders.refund_due flag; record_refund() (service role) — the
--     admin-refund Edge Function decides manual vs Razorpay API (platform plan flag).
--   • Tracking (courier, number, link) when an order ships.
--   • admin_dashboard(): today / 7-day figures, status counts, refunds due, low stock.
--   • admin_save_product(): product + variants + stock + images in ONE transaction.
-- ════════════════════════════════════════════════════════════════════════════

-- ── roles ─────────────────────────────────────────────────────────────────────
create or replace function public.is_shop_owner(p_shop_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.admin_users a
    where a.shop_id = p_shop_id and a.user_id = (select auth.uid()) and a.role = 'owner'
  );
$$;

-- The caller's role in this shop: 'owner' | 'staff' | null.
create or replace function public.my_admin_role(p_shop_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select a.role from public.admin_users a where a.shop_id = p_shop_id and a.user_id = (select auth.uid());
$$;
revoke execute on function public.is_shop_owner(uuid), public.my_admin_role(uuid) from public;
grant execute on function public.is_shop_owner(uuid), public.my_admin_role(uuid) to anon, authenticated, service_role;

-- Coupons, banners and payment records: owner only (staff keep read access to the catalog side).
drop policy coupons_admin_write on public.coupons;
create policy coupons_owner_write on public.coupons for all to authenticated
  using (public.is_shop_owner(shop_id)) with check (public.is_shop_owner(shop_id));
drop policy coupons_read on public.coupons;
create policy coupons_read on public.coupons for select to anon, authenticated
  using (
    (is_public and is_active and public.is_active_shop(shop_id)
      and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now()))
    or public.is_shop_owner(shop_id)
  );

drop policy banners_admin_write on public.banners;
create policy banners_owner_write on public.banners for all to authenticated
  using (public.is_shop_owner(shop_id)) with check (public.is_shop_owner(shop_id));

drop policy payments_admin_read on public.payments;
create policy payments_owner_read on public.payments for select to authenticated
  using (public.is_shop_owner(shop_id));

-- Owners see their whole team; staff see only themselves.
drop policy admin_users_read on public.admin_users;
create policy admin_users_read on public.admin_users for select to authenticated
  using (user_id = (select auth.uid()) or public.is_shop_owner(shop_id));

-- Notification outbox: admins of the shop can read it (delivery status on the order page).
grant select on public.notifications to authenticated;
create policy notifications_admin_read on public.notifications for select to authenticated
  using (public.is_shop_admin(shop_id));

-- ── GST on products and order items ────────────────────────────────────────────
-- Prices INCLUDE GST. gst_rate is the GST % (CGST+SGST together, or IGST).
alter table public.products
  add column hsn_code text check (hsn_code is null or hsn_code ~ '^[0-9]{4,8}$'),
  add column gst_rate numeric(5, 2) not null default 0
    check (gst_rate in (0, 0.25, 1.5, 3, 5, 12, 18, 28, 40));

alter table public.order_items
  add column hsn_code text,
  add column gst_rate numeric(5, 2) not null default 0;

-- place_order() inserts the items; copy the product's HSN + rate at that moment.
create or replace function public.snapshot_item_tax() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.product_id is not null then
    select p.hsn_code, p.gst_rate into new.hsn_code, new.gst_rate from public.products p where p.id = new.product_id;
    new.gst_rate := coalesce(new.gst_rate, 0);
  end if;
  return new;
end $$;
revoke execute on function public.snapshot_item_tax() from public, anon, authenticated;
create trigger order_items_snapshot_tax before insert on public.order_items
  for each row execute function public.snapshot_item_tax();

-- ── orders: refunds + tracking ───────────────────────────────────────────────────
alter table public.orders
  -- Money was taken for an order that is cancelled — the owner must refund it.
  add column refund_due boolean not null default false;

alter table public.payments
  add column refund_id      text check (refund_id is null or refund_id ~ '^[A-Za-z0-9_]{1,64}$'),
  add column refunded_at    timestamptz,
  add column refund_method  text check (refund_method is null or refund_method in ('razorpay', 'manual'));

create index orders_refund_due_idx on public.orders (shop_id) where refund_due;

-- tracking = {"courier": "...", "number": "...", "url": "https://..."} (all optional strings)
create or replace function public.valid_tracking(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select p is null or (
    jsonb_typeof(p) = 'object'
    and (select bool_and(k in ('courier', 'number', 'url')) from jsonb_object_keys(p) k)
    and coalesce(char_length(p ->> 'courier'), 0) <= 60
    and coalesce(char_length(p ->> 'number'), 0) <= 60
    and (p ->> 'url' is null or (char_length(p ->> 'url') <= 500 and p ->> 'url' ~ '^https://[^\s"''<>]+$'))
  );
$$;
alter table public.orders add constraint orders_tracking_valid check (public.valid_tracking(tracking));

-- mark_order_paid: a payment arriving after cancellation now also sets refund_due.
create or replace function public.flag_refund_due() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'cancelled' and new.payment_status = 'paid' and not old.refund_due
     and (old.status is distinct from new.status or old.payment_status is distinct from new.payment_status) then
    new.refund_due := true;
  end if;
  return new;
end $$;
revoke execute on function public.flag_refund_due() from public, anon, authenticated;
create trigger orders_flag_refund_due before update on public.orders
  for each row execute function public.flag_refund_due();

-- admin_update_order_status: new signature with optional tracking (set when shipping).
drop function public.admin_update_order_status(uuid, text, text);
create function public.admin_update_order_status(p_order_id uuid, p_status text, p_note text default null, p_tracking jsonb default null)
returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
  v_allowed text[];
  v_tracking jsonb;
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

  -- Keep only non-empty tracking fields; tracking is only accepted when shipping.
  if p_tracking is not null and p_status = 'shipped' then
    select nullif(jsonb_strip_nulls(jsonb_build_object(
      'courier', nullif(btrim(p_tracking ->> 'courier'), ''),
      'number',  nullif(btrim(p_tracking ->> 'number'), ''),
      'url',     nullif(btrim(p_tracking ->> 'url'), ''))), '{}'::jsonb)
    into v_tracking;
    if not public.valid_tracking(v_tracking) then
      raise exception 'invalid tracking' using errcode = '22023';
    end if;
  end if;

  update public.orders
    set status = p_status,
        payment_status = case when p_status = 'delivered' and payment_method = 'cod' then 'paid' else payment_status end,
        tracking = case when p_status = 'shipped' and v_tracking is not null then v_tracking else tracking end
    where id = p_order_id
    returning * into v_order;
  insert into public.order_status_history (shop_id, order_id, status, note, changed_by)
  values (v_order.shop_id, v_order.id, p_status, left(p_note, 500), auth.uid());

  if p_status = 'cancelled' then
    perform public.release_order_stock(p_order_id);
  end if;

  select * into v_order from public.orders where id = p_order_id;
  return v_order;
end $$;
revoke execute on function public.admin_update_order_status(uuid, text, text, jsonb) from public, anon;
grant execute on function public.admin_update_order_status(uuid, text, text, jsonb) to authenticated, service_role;

-- record_refund — service role only (the admin-refund Edge Function checks the caller is
-- the OWNER and, for Razorpay refunds, has already called Razorpay successfully).
-- Allowed only for a cancelled order whose money was taken. Idempotent.
create or replace function public.record_refund(
  p_order_id uuid, p_method text, p_refund_id text default null, p_note text default null, p_by uuid default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
begin
  if p_method not in ('razorpay', 'manual') then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_order.status = 'refunded' then
    return jsonb_build_object('order_id', v_order.id, 'shop_id', v_order.shop_id, 'newly_refunded', false);
  end if;
  if v_order.status <> 'cancelled' or v_order.payment_status <> 'paid' then
    raise exception 'NOT_REFUNDABLE' using errcode = 'P0001';
  end if;

  update public.payments
    set status = 'refunded', refund_id = p_refund_id, refunded_at = now(), refund_method = p_method
    where order_id = v_order.id and status = 'captured';
  update public.orders
    set status = 'refunded', payment_status = 'refunded', refund_due = false
    where id = v_order.id;
  insert into public.order_status_history (shop_id, order_id, status, note, changed_by)
  values (v_order.shop_id, v_order.id, 'refunded',
          left(coalesce(nullif(btrim(p_note), ''), case when p_method = 'razorpay' then 'Refunded via Razorpay' else 'Refunded by the shop' end), 500),
          p_by);
  return jsonb_build_object('order_id', v_order.id, 'shop_id', v_order.shop_id, 'newly_refunded', true);
end $$;
revoke execute on function public.record_refund(uuid, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.record_refund(uuid, text, text, text, uuid) to service_role;

-- ── invoices ──────────────────────────────────────────────────────────────────
-- One invoice per order. Numbers run per shop per Indian financial year (Apr–Mar):
-- "2026-27/00001". The row is an immutable snapshot (seller, buyer, lines, totals).
create table public.shop_invoice_counters (
  shop_id      uuid not null references public.shops (id) on delete cascade,
  fy           text not null check (fy ~ '^[0-9]{4}-[0-9]{2}$'),
  last_number  integer not null default 0 check (last_number >= 0),
  primary key (shop_id, fy)
);

create table public.invoices (
  id              uuid primary key default gen_random_uuid(),
  shop_id         uuid not null references public.shops (id) on delete cascade,
  order_id        uuid not null,
  invoice_number  text not null,
  -- 'tax_invoice' when the shop has a GSTIN, else 'bill_of_supply' (not GST-registered).
  kind            text not null check (kind in ('tax_invoice', 'bill_of_supply')),
  issued_at       timestamptz not null default now(),
  seller          jsonb not null,
  buyer           jsonb not null,
  -- [{name, sku, options, hsn, qty, unitPrice, lineTotal, discount, taxable, rate, cgst, sgst, igst}]
  lines           jsonb not null,
  -- {subtotal, discount, shipping:{amount, taxable, rate, cgst, sgst, igst}, taxable, cgst, sgst, igst, total, intraState}
  totals          jsonb not null,
  created_by      uuid references auth.users (id) on delete set null,
  unique (shop_id, invoice_number),
  unique (order_id),
  foreign key (shop_id, order_id) references public.orders (shop_id, id) on delete restrict
);

revoke all on public.shop_invoice_counters, public.invoices from anon, authenticated;
grant all on public.shop_invoice_counters, public.invoices to service_role;
grant select on public.invoices to authenticated;
alter table public.shop_invoice_counters enable row level security;
alter table public.invoices enable row level security;
create policy invoices_read on public.invoices for select to authenticated
  using (public.is_shop_admin(shop_id) or exists (
    select 1 from public.orders o where o.id = order_id and o.customer_id = public.my_customer_id(o.shop_id)));

-- Letters only, lower-case: "Tamil Nadu" = "tamilnadu" = "TAMIL-NADU".
create or replace function public.norm_state(p text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(lower(coalesce(p, '')), '[^a-z]', '', 'g');
$$;

-- GST inside an inclusive amount: returns {taxable, cgst, sgst, igst}.
create or replace function public.split_gst(p_amount integer, p_rate numeric, p_intra boolean) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  v_taxable integer;
  v_tax integer;
  v_half integer;
begin
  if p_rate is null or p_rate <= 0 or p_amount <= 0 then
    return jsonb_build_object('taxable', greatest(p_amount, 0), 'cgst', 0, 'sgst', 0, 'igst', 0);
  end if;
  v_taxable := round(p_amount * 100.0 / (100 + p_rate));
  v_tax := p_amount - v_taxable;
  if p_intra then
    v_half := v_tax / 2;
    return jsonb_build_object('taxable', v_taxable, 'cgst', v_half, 'sgst', v_tax - v_half, 'igst', 0);
  end if;
  return jsonb_build_object('taxable', v_taxable, 'cgst', 0, 'sgst', 0, 'igst', v_tax);
end $$;

-- issue_invoice — owner or staff of the shop. Returns the invoice (existing one if already issued).
-- Needs the order to be confirmed (not awaiting payment, cancelled or refunded).
create or replace function public.issue_invoice(p_order_id uuid) returns public.invoices
language plpgsql security definer set search_path = '' as $$
declare
  v_order    public.orders;
  v_inv      public.invoices;
  v_cfg      jsonb;
  v_business jsonb;
  v_gstin    text;
  v_intra    boolean;
  v_fy       text;
  v_now      timestamp := (now() at time zone 'Asia/Kolkata');
  v_seq      integer;
  v_lines    jsonb := '[]'::jsonb;
  v_item     record;
  v_count    integer;
  v_i        integer := 0;
  v_alloc    integer;
  v_alloc_left integer;
  v_split    jsonb;
  v_ship     jsonb;
  v_max_rate numeric := 0;
  v_taxable  integer := 0;
  v_cgst     integer := 0;
  v_sgst     integer := 0;
  v_igst     integer := 0;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null or not public.is_shop_admin(v_order.shop_id) then
    raise exception 'order not found' using errcode = 'P0002';
  end if;

  select * into v_inv from public.invoices where order_id = p_order_id;
  if v_inv.id is not null then return v_inv; end if;

  if v_order.status not in ('new', 'packing', 'shipped', 'delivered') then
    raise exception 'NOT_INVOICEABLE' using errcode = 'P0001';
  end if;

  select s.config into v_cfg from public.shops s where s.id = v_order.shop_id;
  v_business := coalesce(v_cfg -> 'business', '{}'::jsonb);
  v_gstin := nullif(v_business ->> 'gstin', '');
  v_intra := v_gstin is null
    or public.norm_state(v_business ->> 'state') = public.norm_state(v_order.shipping_address ->> 'state');

  -- Financial year in IST: April–March.
  v_fy := case when extract(month from v_now) >= 4
    then to_char(v_now, 'YYYY') || '-' || to_char((extract(year from v_now)::int + 1) % 100, 'FM00')
    else (extract(year from v_now)::int - 1)::text || '-' || to_char(v_now, 'YY') end;

  insert into public.shop_invoice_counters as c (shop_id, fy, last_number) values (v_order.shop_id, v_fy, 1)
  on conflict (shop_id, fy) do update set last_number = c.last_number + 1
  returning last_number into v_seq;

  -- Lines: the coupon discount is shared across lines in proportion to their value
  -- (the last line takes the rounding remainder); GST is then taken out of each net amount.
  select count(*) into v_count from public.order_items where order_id = p_order_id;
  v_alloc_left := v_order.discount;
  for v_item in
    select * from public.order_items where order_id = p_order_id order by line_total desc, sku
  loop
    v_i := v_i + 1;
    if v_i = v_count then
      v_alloc := v_alloc_left;
    elsif v_order.subtotal > 0 then
      v_alloc := floor(v_order.discount::numeric * v_item.line_total / v_order.subtotal);
    else
      v_alloc := 0;
    end if;
    v_alloc := least(v_alloc, v_item.line_total);
    v_alloc_left := v_alloc_left - v_alloc;
    v_split := public.split_gst(v_item.line_total - v_alloc, case when v_gstin is null then 0 else v_item.gst_rate end, v_intra);
    if v_gstin is not null then v_max_rate := greatest(v_max_rate, v_item.gst_rate); end if;
    v_taxable := v_taxable + (v_split ->> 'taxable')::int;
    v_cgst := v_cgst + (v_split ->> 'cgst')::int;
    v_sgst := v_sgst + (v_split ->> 'sgst')::int;
    v_igst := v_igst + (v_split ->> 'igst')::int;
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'name', v_item.name, 'sku', v_item.sku, 'options', v_item.options, 'hsn', v_item.hsn_code,
      'qty', v_item.quantity, 'unitPrice', v_item.unit_price, 'lineTotal', v_item.line_total,
      'discount', v_alloc, 'rate', case when v_gstin is null then 0 else v_item.gst_rate end
    ) || v_split);
  end loop;

  -- Delivery charge follows the highest rate in the order (composite supply).
  v_ship := public.split_gst(v_order.shipping_fee, v_max_rate, v_intra) || jsonb_build_object('amount', v_order.shipping_fee, 'rate', v_max_rate);
  v_taxable := v_taxable + (v_ship ->> 'taxable')::int;
  v_cgst := v_cgst + (v_ship ->> 'cgst')::int;
  v_sgst := v_sgst + (v_ship ->> 'sgst')::int;
  v_igst := v_igst + (v_ship ->> 'igst')::int;

  insert into public.invoices (shop_id, order_id, invoice_number, kind, seller, buyer, lines, totals, created_by)
  values (
    v_order.shop_id, v_order.id, v_fy || '/' || to_char(v_seq, 'FM00000'),
    case when v_gstin is null then 'bill_of_supply' else 'tax_invoice' end,
    jsonb_build_object(
      'name', coalesce(nullif(v_business ->> 'legalName', ''), v_cfg -> 'name' ->> 'en'),
      'gstin', v_gstin,
      'address', coalesce(nullif(v_business ->> 'address', ''), v_cfg -> 'contact' -> 'address' ->> 'en'),
      'state', v_business ->> 'state',
      'phone', v_cfg -> 'contact' ->> 'phone',
      'email', v_cfg -> 'contact' ->> 'email'),
    jsonb_build_object(
      'name', v_order.shipping_address ->> 'fullName',
      'phone', v_order.shipping_address ->> 'phone',
      'email', v_order.contact ->> 'email',
      'address', v_order.shipping_address,
      'gstin', null,
      'orderNumber', v_order.order_number,
      'orderDate', v_order.created_at,
      'paymentMethod', v_order.payment_method),
    v_lines,
    jsonb_build_object(
      'subtotal', v_order.subtotal, 'discount', v_order.discount, 'shipping', v_ship,
      'taxable', v_taxable, 'cgst', v_cgst, 'sgst', v_sgst, 'igst', v_igst,
      'total', v_order.total, 'intraState', v_intra),
    auth.uid()
  ) returning * into v_inv;
  return v_inv;
end $$;
revoke execute on function public.issue_invoice(uuid) from public, anon;
grant execute on function public.issue_invoice(uuid) to authenticated, service_role;
revoke execute on function public.split_gst(integer, numeric, boolean) from public, anon, authenticated;
grant execute on function public.split_gst(integer, numeric, boolean) to service_role;

-- ── dashboard ─────────────────────────────────────────────────────────────────
-- Admin home figures. Sales amounts are only returned to the OWNER (null for staff).
-- Also expires this shop's abandoned online orders, so stock comes back even when no
-- new order is placed for a while.
create or replace function public.admin_dashboard(p_shop_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_owner boolean;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_result jsonb;
begin
  if not public.is_shop_admin(p_shop_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  v_owner := public.is_shop_owner(p_shop_id);
  perform public.expire_unpaid_orders(p_shop_id, 30);

  with counted as (
    select o.* from public.orders o
    where o.shop_id = p_shop_id and o.status not in ('pending_payment', 'cancelled', 'refunded')
  ),
  days as (
    select d::date as day from generate_series(v_today - 6, v_today, interval '1 day') d
  ),
  per_day as (
    select days.day,
           count(c.id)::int as orders,
           coalesce(sum(c.total), 0)::bigint as sales
    from days
    left join counted c on (c.created_at at time zone 'Asia/Kolkata')::date = days.day
    group by days.day order by days.day
  )
  select jsonb_build_object(
    'isOwner', v_owner,
    'today', jsonb_build_object(
      'orders', (select orders from per_day where day = v_today),
      'sales', case when v_owner then (select sales from per_day where day = v_today) end),
    'last7', (select jsonb_agg(jsonb_build_object('date', day, 'orders', orders,
                'sales', case when v_owner then sales end) order by day) from per_day),
    'statusCounts', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (
        select status, count(*)::int as n from public.orders
        where shop_id = p_shop_id and status in ('new', 'packing', 'shipped', 'pending_payment')
        group by status) s),
    'refundsDue', case when v_owner then (select count(*)::int from public.orders where shop_id = p_shop_id and refund_due) end,
    'lowStock', (select coalesce(jsonb_agg(x order by x.quantity, x.sku), '[]'::jsonb) from (
        select v.id as "variantId", p.id as "productId", p.name, v.sku, v.options, i.quantity, i.low_stock_threshold as threshold
        from public.inventory i
        join public.product_variants v on v.id = i.variant_id
        join public.products p on p.id = v.product_id
        where i.shop_id = p_shop_id and v.is_active and p.is_active and i.quantity <= i.low_stock_threshold
        order by i.quantity, v.sku
        limit 10) x)
  ) into v_result;
  return v_result;
end $$;
revoke execute on function public.admin_dashboard(uuid) from public, anon;
grant execute on function public.admin_dashboard(uuid) to authenticated;

-- ── product editor: one transaction ─────────────────────────────────────────────
-- p = { id|null, shop_id, category_id|null, slug, name, description|null, price, compare_at_price|null,
--       hsn_code|null, gst_rate, is_active, is_featured, is_new, is_on_sale,
--       variants: [{ id|null, sku, options, price|null, is_active, quantity, low_stock_threshold }],
--       images:   [{ url, alt|null }] }   (images in display order; replaces the list)
-- Variants missing from the list are deleted (order history keeps its snapshots).
-- Errors (P0001): SLUG_TAKEN, SKU_TAKEN:<sku>, NO_VARIANTS, INVALID_INPUT
create or replace function public.admin_save_product(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_shop    uuid := (p ->> 'shop_id')::uuid;
  v_id      uuid := nullif(p ->> 'id', '')::uuid;
  v_var     jsonb;
  v_var_id  uuid;
  v_keep    uuid[] := array[]::uuid[];
  v_img     jsonb;
  v_sort    integer := 0;
  v_sku     text;
begin
  if v_shop is null or not public.is_shop_admin(v_shop) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if jsonb_typeof(p -> 'variants') <> 'array' or jsonb_array_length(p -> 'variants') = 0 then
    raise exception 'NO_VARIANTS' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p -> 'variants') > 100 or jsonb_array_length(coalesce(p -> 'images', '[]'::jsonb)) > 20 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.products where shop_id = v_shop and slug = p ->> 'slug' and id is distinct from v_id) then
    raise exception 'SLUG_TAKEN' using errcode = 'P0001';
  end if;

  begin
    if v_id is null then
      insert into public.products (shop_id, category_id, slug, name, description, price, compare_at_price,
                                   hsn_code, gst_rate, is_active, is_featured, is_new, is_on_sale)
      values (v_shop, nullif(p ->> 'category_id', '')::uuid, p ->> 'slug', p -> 'name', p -> 'description',
              (p ->> 'price')::integer, nullif(p ->> 'compare_at_price', '')::integer,
              nullif(p ->> 'hsn_code', ''), coalesce((p ->> 'gst_rate')::numeric, 0),
              coalesce((p ->> 'is_active')::boolean, true), coalesce((p ->> 'is_featured')::boolean, false),
              coalesce((p ->> 'is_new')::boolean, false), coalesce((p ->> 'is_on_sale')::boolean, false))
      returning id into v_id;
    else
      update public.products set
        category_id = nullif(p ->> 'category_id', '')::uuid, slug = p ->> 'slug', name = p -> 'name',
        description = p -> 'description', price = (p ->> 'price')::integer,
        compare_at_price = nullif(p ->> 'compare_at_price', '')::integer,
        hsn_code = nullif(p ->> 'hsn_code', ''), gst_rate = coalesce((p ->> 'gst_rate')::numeric, 0),
        is_active = coalesce((p ->> 'is_active')::boolean, true), is_featured = coalesce((p ->> 'is_featured')::boolean, false),
        is_new = coalesce((p ->> 'is_new')::boolean, false), is_on_sale = coalesce((p ->> 'is_on_sale')::boolean, false)
      where id = v_id and shop_id = v_shop;
      if not found then raise exception 'not allowed' using errcode = '42501'; end if;
    end if;

    -- Variants: free SKUs of variants being removed first, so a SKU can move between rows.
    select coalesce(array_agg((value ->> 'id')::uuid), array[]::uuid[]) into v_keep
    from jsonb_array_elements(p -> 'variants') where nullif(value ->> 'id', '') is not null;
    delete from public.product_variants where product_id = v_id and shop_id = v_shop and not (id = any (v_keep));

    for v_var in select value from jsonb_array_elements(p -> 'variants') loop
      v_sku := v_var ->> 'sku';
      v_sort := v_sort + 1;
      if exists (select 1 from public.product_variants where shop_id = v_shop and sku = v_sku
                 and id is distinct from nullif(v_var ->> 'id', '')::uuid) then
        raise exception 'SKU_TAKEN:%', v_sku using errcode = 'P0001';
      end if;
      if nullif(v_var ->> 'id', '') is null then
        insert into public.product_variants (shop_id, product_id, sku, options, price, is_active, sort_order)
        values (v_shop, v_id, v_sku, coalesce(v_var -> 'options', '{}'::jsonb), nullif(v_var ->> 'price', '')::integer,
                coalesce((v_var ->> 'is_active')::boolean, true), v_sort)
        returning id into v_var_id;
      else
        update public.product_variants set
          sku = v_sku, options = coalesce(v_var -> 'options', '{}'::jsonb), price = nullif(v_var ->> 'price', '')::integer,
          is_active = coalesce((v_var ->> 'is_active')::boolean, true), sort_order = v_sort
        where id = (v_var ->> 'id')::uuid and product_id = v_id and shop_id = v_shop
        returning id into v_var_id;
        if v_var_id is null then raise exception 'INVALID_INPUT' using errcode = 'P0001'; end if;
      end if;
      insert into public.inventory (variant_id, shop_id, quantity, low_stock_threshold)
      values (v_var_id, v_shop, greatest(coalesce((v_var ->> 'quantity')::integer, 0), 0),
              greatest(coalesce((v_var ->> 'low_stock_threshold')::integer, 5), 0))
      on conflict (variant_id) do update set quantity = excluded.quantity, low_stock_threshold = excluded.low_stock_threshold;
      v_var_id := null;
    end loop;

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

-- ── staff (service role only; the admin-staff Edge Function checks the caller is the owner) ──
create or replace function public.find_auth_user_by_email(p_email text) returns uuid
language sql stable security definer set search_path = '' as $$
  select u.id from auth.users u where lower(u.email) = lower(btrim(p_email)) limit 1;
$$;

-- The shop's team with e-mails (auth.users is not readable by clients).
create or replace function public.shop_team(p_shop_id uuid) returns table (user_id uuid, email text, role text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select a.user_id, u.email, a.role, a.created_at
  from public.admin_users a join auth.users u on u.id = a.user_id
  where a.shop_id = p_shop_id
  order by (a.role = 'owner') desc, a.created_at;
$$;
revoke execute on function public.find_auth_user_by_email(text), public.shop_team(uuid) from public, anon, authenticated;
grant execute on function public.find_auth_user_by_email(text), public.shop_team(uuid) to service_role;

-- ── Storage: product photos and banner images ──────────────────────────────────
-- Public bucket (the storefront shows these images); uploads only into the admin's
-- own shop folder: shop-media/<shop_id>/<products|banners>/<file>. Max 5 MB, images only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shop-media', 'shop-media', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/avif'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.can_manage_media(p_name text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_parts text[] := string_to_array(p_name, '/');
begin
  if array_length(v_parts, 1) <> 3 or v_parts[2] not in ('products', 'banners')
     or v_parts[1] !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     or v_parts[3] !~ '^[A-Za-z0-9._-]{1,120}$' then
    return false;
  end if;
  if v_parts[2] = 'banners' then
    return public.is_shop_owner(v_parts[1]::uuid);
  end if;
  return public.is_shop_admin(v_parts[1]::uuid);
end $$;
revoke execute on function public.can_manage_media(text) from public, anon;
grant execute on function public.can_manage_media(text) to authenticated;

create policy shop_media_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'shop-media' and public.can_manage_media(name));
create policy shop_media_update on storage.objects for update to authenticated
  using (bucket_id = 'shop-media' and public.can_manage_media(name))
  with check (bucket_id = 'shop-media' and public.can_manage_media(name));
create policy shop_media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'shop-media' and public.can_manage_media(name));
-- Reads: the bucket is public (served from /storage/v1/object/public/…), so no SELECT policy is needed
-- for the storefront. Admins list their own folder:
create policy shop_media_admin_list on storage.objects for select to authenticated
  using (bucket_id = 'shop-media' and public.can_manage_media(name));
