-- ════════════════════════════════════════════════════════════════════════════
-- Angadi — Batch 3: checkout, payments, notifications
--
-- Orders are still written ONLY by Edge Functions (service role):
--   create-order    → place_order()        (stock + coupon + order in one transaction)
--   verify-payment  → mark_order_paid()    (Razorpay signature already checked in TS)
--   razorpay-webhook→ mark_order_paid() / mark_payment_failed()
-- Unpaid online orders expire (expire_unpaid_orders) and give their stock back.
-- ════════════════════════════════════════════════════════════════════════════

-- ── orders: payment method, guest access, delivery slot, stock bookkeeping ────
alter table public.orders
  add column payment_method   text not null default 'razorpay' check (payment_method in ('razorpay', 'cod')),
  -- sha256 (hex) of the one-time token a guest receives to view their order; null for signed-in orders.
  add column guest_token_hash text check (guest_token_hash is null or guest_token_hash ~ '^[0-9a-f]{64}$'),
  -- {"date":"YYYY-MM-DD","start":"HH:MM","end":"HH:MM"} (IST) when the shop offers slots.
  add column delivery_slot    jsonb check (delivery_slot is null or jsonb_typeof(delivery_slot) = 'object'),
  -- true once a cancelled order's stock (and coupon use) has been given back — never twice.
  add column stock_released   boolean not null default false,
  add column coupon_id        uuid references public.coupons (id) on delete set null;

create index orders_pending_idx on public.orders (shop_id, created_at) where status = 'pending_payment';

-- ── per-shop order numbers (1001, 1002, …) ────────────────────────────────────
create table public.shop_order_counters (
  shop_id      uuid primary key references public.shops (id) on delete cascade,
  last_number  integer not null default 1000 check (last_number >= 0)
);

-- ── order attempts (rate limiting create-order per IP; previews counted apart) ──
create table public.order_attempts (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null references public.shops (id) on delete cascade,
  ip          text,
  -- 'preview' = price/coupon check from the checkout page; 'order' = a real order attempt.
  kind        text not null default 'order' check (kind in ('order', 'preview')),
  created_at  timestamptz not null default now()
);
create index order_attempts_ip_idx on public.order_attempts (shop_id, ip, kind, created_at desc);

-- ── notifications outbox (email / WhatsApp), sent by the Edge Functions ────────
create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null references public.shops (id) on delete cascade,
  order_id    uuid,
  event       text not null check (event in ('order_placed', 'status_changed')),
  channel     text not null check (channel in ('email', 'whatsapp')),
  audience    text not null check (audience in ('customer', 'owner')),
  recipient   text not null check (char_length(recipient) between 3 and 254),
  payload     jsonb not null default '{}'::jsonb,
  status      text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'skipped')),
  attempts    integer not null default 0 check (attempts >= 0),
  last_error  text check (char_length(last_error) <= 500),
  created_at  timestamptz not null default now(),
  sent_at     timestamptz,
  foreign key (shop_id, order_id) references public.orders (shop_id, id) on delete cascade
);
create index notifications_pending_idx on public.notifications (shop_id, created_at) where status = 'pending';

-- New tables: service role only (Supabase grants new tables to the API roles by default).
revoke all on public.shop_order_counters, public.order_attempts, public.notifications from anon, authenticated;
grant all on public.shop_order_counters, public.order_attempts, public.notifications to service_role;
alter table public.shop_order_counters enable row level security;
alter table public.order_attempts enable row level security;
alter table public.notifications enable row level security;

-- ════════════════════════════════════════════════════════════════════════════
-- place_order(p jsonb) — service role only. Called by create-order AFTER it has
-- validated the input and computed every amount from DB prices (shared pricing.ts).
-- Here, atomically: lock + check + decrement stock, consume the coupon, number the
-- order, insert order + items + first history row.
--   p = { shop_id, customer_id|null, payment_method, items:[{variant_id, product_id,
--         name, sku, options, unit_price, quantity}], subtotal, discount, shipping_fee,
--         total, coupon_id|null, coupon_code|null, shipping_option_id, shipping_address,
--         contact, notes|null, delivery_slot|null, guest_token_hash|null }
-- Errors (SQLSTATE P0001, message = code): OUT_OF_STOCK:<variant_id>, COUPON_EXHAUSTED
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public.place_order(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_shop     uuid := (p ->> 'shop_id')::uuid;
  v_method   text := p ->> 'payment_method';
  v_item     jsonb;
  v_stock    integer;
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

  -- Stock: lock rows in a fixed order (no deadlocks between concurrent checkouts).
  for v_item in
    select value from jsonb_array_elements(p -> 'items') order by value ->> 'variant_id'
  loop
    select i.quantity into v_stock
    from public.inventory i
    where i.variant_id = (v_item ->> 'variant_id')::uuid and i.shop_id = v_shop
    for update;
    if v_stock is null or v_stock < (v_item ->> 'quantity')::integer then
      raise exception 'OUT_OF_STOCK:%', v_item ->> 'variant_id' using errcode = 'P0001';
    end if;
    update public.inventory
      set quantity = quantity - (v_item ->> 'quantity')::integer
      where variant_id = (v_item ->> 'variant_id')::uuid;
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

  insert into public.order_items (shop_id, order_id, product_id, variant_id, name, sku, options, unit_price, quantity, line_total)
  select v_shop, v_order.id,
         (value ->> 'product_id')::uuid, (value ->> 'variant_id')::uuid,
         value -> 'name', value ->> 'sku', coalesce(value -> 'options', '{}'::jsonb),
         (value ->> 'unit_price')::integer, (value ->> 'quantity')::integer,
         (value ->> 'unit_price')::integer * (value ->> 'quantity')::integer
  from jsonb_array_elements(p -> 'items');

  insert into public.order_status_history (shop_id, order_id, status, note)
  values (v_shop, v_order.id, v_status, case when v_method = 'cod' then 'Cash on delivery' else 'Awaiting online payment' end);

  return jsonb_build_object('order_id', v_order.id, 'order_number', v_order.order_number, 'status', v_status, 'total', v_order.total);
end $$;

-- Gives a cancelled order's stock and coupon use back, once. Internal helper.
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
      where oi.order_id = p_order_id and oi.variant_id is not null
      group by oi.variant_id
    ) s
    where i.variant_id = s.variant_id;

  if v_order.coupon_id is not null then
    update public.coupons set used_count = greatest(used_count - 1, 0) where id = v_order.coupon_id;
  end if;

  update public.orders set stock_released = true where id = p_order_id;
end $$;

-- Cancels an unpaid online order (payment window passed, or Razorpay order creation failed).
create or replace function public.cancel_unpaid_order(p_order_id uuid, p_note text default null) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null or v_order.status <> 'pending_payment' or v_order.payment_status = 'paid' then
    return false;
  end if;
  update public.orders set status = 'cancelled' where id = p_order_id;
  insert into public.order_status_history (shop_id, order_id, status, note)
  values (v_order.shop_id, v_order.id, 'cancelled', left(coalesce(p_note, 'Payment not completed'), 500));
  perform public.release_order_stock(p_order_id);
  return true;
end $$;

-- Expires this shop's online orders still unpaid after p_minutes. Returns how many.
create or replace function public.expire_unpaid_orders(p_shop_id uuid, p_minutes integer default 30) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_count integer := 0;
begin
  for v_id in
    select o.id from public.orders o
    where o.shop_id = p_shop_id and o.status = 'pending_payment' and o.payment_status <> 'paid'
      and o.created_at < now() - make_interval(mins => greatest(p_minutes, 5))
    limit 200
  loop
    if public.cancel_unpaid_order(v_id, 'Payment window expired') then v_count := v_count + 1; end if;
  end loop;
  return v_count;
end $$;

-- ════════════════════════════════════════════════════════════════════════════
-- mark_order_paid — service role only, idempotent. The caller has ALREADY verified
-- the Razorpay signature (verify-payment: payment signature; webhook: webhook signature).
-- Checks the amount equals the order total. Returns
--   { order_id, newly_paid, status, refund_needed }
-- refund_needed = paid after the order had already been cancelled (owner refunds it).
-- ════════════════════════════════════════════════════════════════════════════
create or replace function public.mark_order_paid(
  p_razorpay_order_id text, p_razorpay_payment_id text, p_amount integer, p_method text default null, p_raw jsonb default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_pay   public.payments;
  v_order public.orders;
  v_refund boolean := false;
begin
  select * into v_pay from public.payments where razorpay_order_id = p_razorpay_order_id for update;
  if v_pay.id is null then
    raise exception 'PAYMENT_NOT_FOUND' using errcode = 'P0001';
  end if;
  select * into v_order from public.orders where id = v_pay.order_id for update;

  if v_pay.status = 'captured' then
    if v_pay.razorpay_payment_id is distinct from p_razorpay_payment_id then
      -- A second, different payment for the same order: record nothing, owner must refund it.
      return jsonb_build_object('order_id', v_order.id, 'newly_paid', false, 'status', v_order.status, 'refund_needed', true);
    end if;
    return jsonb_build_object('order_id', v_order.id, 'newly_paid', false, 'status', v_order.status, 'refund_needed', false);
  end if;

  if p_amount is distinct from v_pay.amount or v_pay.amount <> v_order.total then
    raise exception 'AMOUNT_MISMATCH' using errcode = 'P0001';
  end if;

  update public.payments
    set status = 'captured', razorpay_payment_id = p_razorpay_payment_id, method = left(p_method, 40),
        raw = coalesce(p_raw, raw)
    where id = v_pay.id;

  if v_order.status = 'pending_payment' then
    update public.orders set payment_status = 'paid', status = 'new' where id = v_order.id returning * into v_order;
    insert into public.order_status_history (shop_id, order_id, status, note)
    values (v_order.shop_id, v_order.id, 'new', 'Paid online');
  else
    -- Paid after the order was cancelled (e.g. the payment window expired): keep it
    -- cancelled — its stock may be gone — and flag it so the owner refunds the money.
    update public.orders set payment_status = 'paid' where id = v_order.id returning * into v_order;
    v_refund := v_order.status = 'cancelled';
    insert into public.order_status_history (shop_id, order_id, status, note)
    values (v_order.shop_id, v_order.id, v_order.status,
            case when v_refund then 'Payment received after cancellation — refund needed' else 'Paid online' end);
  end if;

  return jsonb_build_object('order_id', v_order.id, 'newly_paid', true, 'status', v_order.status, 'refund_needed', v_refund);
end $$;

-- Records a failed attempt (the shopper may retry on the same Razorpay order).
create or replace function public.mark_payment_failed(p_razorpay_order_id text, p_razorpay_payment_id text default null, p_raw jsonb default null)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.payments
    set status = 'failed', raw = coalesce(p_raw, raw),
        razorpay_payment_id = coalesce(razorpay_payment_id, p_razorpay_payment_id)
    where razorpay_order_id = p_razorpay_order_id and status in ('created', 'failed');
end $$;

-- ════════════════════════════════════════════════════════════════════════════
-- admin_update_order_status — replaced: cancelling now gives stock back, and a
-- delivered Cash-on-Delivery order is marked paid.
-- ════════════════════════════════════════════════════════════════════════════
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

  update public.orders
    set status = p_status,
        payment_status = case when p_status = 'delivered' and payment_method = 'cod' then 'paid' else payment_status end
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

-- ── privileges ────────────────────────────────────────────────────────────────
revoke execute on function public.place_order(jsonb) from public, anon, authenticated;
revoke execute on function public.release_order_stock(uuid) from public, anon, authenticated;
revoke execute on function public.cancel_unpaid_order(uuid, text) from public, anon, authenticated;
revoke execute on function public.expire_unpaid_orders(uuid, integer) from public, anon, authenticated;
revoke execute on function public.mark_order_paid(text, text, integer, text, jsonb) from public, anon, authenticated;
revoke execute on function public.mark_payment_failed(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.place_order(jsonb) to service_role;
grant execute on function public.release_order_stock(uuid) to service_role;
grant execute on function public.cancel_unpaid_order(uuid, text) to service_role;
grant execute on function public.expire_unpaid_orders(uuid, integer) to service_role;
grant execute on function public.mark_order_paid(text, text, integer, text, jsonb) to service_role;
grant execute on function public.mark_payment_failed(text, text, jsonb) to service_role;
-- admin_update_order_status keeps its existing grant (authenticated); CREATE OR REPLACE preserves it.
