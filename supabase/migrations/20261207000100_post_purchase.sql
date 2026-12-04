-- ════════════════════════════════════════════════════════════════════════════
-- Angadi — POST-PURCHASE: customer cancellation, returns, policy pages, back-in-stock alerts.
-- Owner decisions (2026-12-06):
--   • customers may cancel their own order until it is SHIPPED (new / packing / unpaid);
--   • returns: each shop sets its own window in days (config returns.windowDays; 0 / missing = no
--     returns); the customer requests, the shop approves / rejects, marks received (optionally
--     restocks) and refunds;
--   • policy pages (terms, privacy, refund, shipping, about): per shop, written by the owner from a
--     starter template in the admin panel; shown only once published;
--   • back-in-stock alerts by WhatsApp + email (signed-in customers).
-- ════════════════════════════════════════════════════════════════════════════

-- More notification events (order_id stays optional: back-in-stock has none).
alter table public.notifications drop constraint notifications_event_check;
alter table public.notifications add constraint notifications_event_check
  check (event in ('order_placed', 'status_changed', 'customer_cancelled', 'return_requested', 'return_updated', 'back_in_stock'));

-- ── 1. customer cancellation ────────────────────────────────────────────────────
-- Errors: P0002 'order not found' (also for other people's orders), P0001 NOT_CANCELLABLE.
-- A paid online order gets refund_due (trigger flag_refund_due); stock goes back.
create or replace function public.customer_cancel_order(p_order_id uuid, p_reason text default null)
returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null or v_order.customer_id is null
     or v_order.customer_id is distinct from public.my_customer_id(v_order.shop_id) then
    raise exception 'order not found' using errcode = 'P0002';
  end if;
  if v_order.status not in ('pending_payment', 'new', 'packing') then
    raise exception 'NOT_CANCELLABLE' using errcode = 'P0001';
  end if;
  update public.orders set status = 'cancelled' where id = p_order_id;
  insert into public.order_status_history (shop_id, order_id, status, note, changed_by)
  values (v_order.shop_id, v_order.id, 'cancelled',
          left('Cancelled by the customer' || coalesce(': ' || nullif(btrim(p_reason), ''), ''), 500), auth.uid());
  perform public.release_order_stock(p_order_id);
  select * into v_order from public.orders where id = p_order_id;
  return v_order;
end $$;
revoke execute on function public.customer_cancel_order(uuid, text) from public, anon;
grant execute on function public.customer_cancel_order(uuid, text) to authenticated;

-- ── 2. returns ──────────────────────────────────────────────────────────────────
create table public.return_requests (
  id             uuid primary key default gen_random_uuid(),
  shop_id        uuid not null,
  order_id       uuid not null,
  customer_id    uuid not null,
  status         text not null default 'requested'
                 check (status in ('requested', 'approved', 'rejected', 'received', 'refunded')),
  reason         text not null check (reason in ('damaged', 'wrong_item', 'not_as_described', 'quality', 'other')),
  customer_note  text check (char_length(customer_note) <= 1000),
  -- [{ order_item_id, quantity }]
  items          jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 50),
  refund_amount  integer not null default 0 check (refund_amount >= 0),
  shop_note      text check (char_length(shop_note) <= 1000),
  restocked      boolean not null default false,
  refund_method  text check (refund_method is null or refund_method in ('razorpay', 'manual')),
  refund_id      text check (refund_id is null or refund_id ~ '^[A-Za-z0-9_]{1,64}$'),
  decided_by     uuid references auth.users (id) on delete set null,
  decided_at     timestamptz,
  refunded_at    timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (shop_id, id),
  foreign key (shop_id, order_id) references public.orders (shop_id, id) on delete cascade,
  foreign key (shop_id, customer_id) references public.customers (shop_id, id) on delete cascade
);
create index return_requests_shop_idx on public.return_requests (shop_id, status, created_at desc);
create index return_requests_order_idx on public.return_requests (order_id);
create trigger return_requests_updated_at before update on public.return_requests for each row execute function public.set_updated_at();

alter table public.return_requests enable row level security;
revoke all on public.return_requests from anon, authenticated;
grant select on public.return_requests to authenticated;
grant all on public.return_requests to service_role;
-- Writes only through the functions below.
create policy return_requests_read on public.return_requests for select to authenticated
  using (customer_id = public.my_customer_id(shop_id) or public.is_shop_admin(shop_id));

-- The shop's return window in days (0 = no returns).
create or replace function public.shop_return_days(p_shop_id uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce(least(greatest(
           case when (config #>> '{returns,windowDays}') ~ '^[0-9]{1,3}$' then (config #>> '{returns,windowDays}')::integer end,
           0), 90), 0)
  from public.shops where id = p_shop_id;
$$;
grant execute on function public.shop_return_days(uuid) to anon, authenticated, service_role;

-- p_items = [{ order_item_id, quantity }]. Errors (P0001): RETURNS_NOT_ACCEPTED, NOT_DELIVERED,
-- RETURN_WINDOW_CLOSED, RETURN_ALREADY_OPEN, INVALID_INPUT; P0002 'order not found'.
create or replace function public.customer_request_return(p_order_id uuid, p_items jsonb, p_reason text, p_note text default null)
returns public.return_requests
language plpgsql security definer set search_path = '' as $$
declare
  v_order     public.orders;
  v_days      integer;
  v_delivered timestamptz;
  v_item      jsonb;
  v_oi        public.order_items;
  v_used      integer;
  v_qty       integer;
  v_amount    bigint := 0;
  v_seen      uuid[] := array[]::uuid[];
  v_row       public.return_requests;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null or v_order.customer_id is null
     or v_order.customer_id is distinct from public.my_customer_id(v_order.shop_id) then
    raise exception 'order not found' using errcode = 'P0002';
  end if;
  v_days := public.shop_return_days(v_order.shop_id);
  if v_days = 0 then raise exception 'RETURNS_NOT_ACCEPTED' using errcode = 'P0001'; end if;
  if v_order.status <> 'delivered' then raise exception 'NOT_DELIVERED' using errcode = 'P0001'; end if;
  select max(created_at) into v_delivered from public.order_status_history
   where order_id = v_order.id and status = 'delivered';
  if v_delivered is null or now() > v_delivered + make_interval(days => v_days) then
    raise exception 'RETURN_WINDOW_CLOSED' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.return_requests where order_id = v_order.id and status in ('requested', 'approved', 'received')) then
    raise exception 'RETURN_ALREADY_OPEN' using errcode = 'P0001';
  end if;
  if p_reason is null or p_reason not in ('damaged', 'wrong_item', 'not_as_described', 'quality', 'other')
     or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 50
     or char_length(coalesce(p_note, '')) > 1000 then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    if coalesce(v_item ->> 'order_item_id', '') !~ '^[0-9a-fA-F-]{36}$' or coalesce(v_item ->> 'quantity', '') !~ '^[1-9][0-9]?$' then
      raise exception 'INVALID_INPUT' using errcode = 'P0001';
    end if;
    select * into v_oi from public.order_items where id = (v_item ->> 'order_item_id')::uuid and order_id = v_order.id;
    if v_oi.id is null or v_oi.id = any (v_seen) then raise exception 'INVALID_INPUT' using errcode = 'P0001'; end if;
    v_seen := v_seen || v_oi.id;
    -- Already returned in earlier (not rejected) requests.
    select coalesce(sum((e ->> 'quantity')::integer), 0) into v_used
      from public.return_requests r, jsonb_array_elements(r.items) e
     where r.order_id = v_order.id and r.status <> 'rejected' and (e ->> 'order_item_id')::uuid = v_oi.id;
    v_qty := (v_item ->> 'quantity')::integer;
    if v_qty > v_oi.quantity - v_used then raise exception 'INVALID_INPUT' using errcode = 'P0001'; end if;
    v_amount := v_amount + v_qty::bigint * v_oi.unit_price;
  end loop;

  insert into public.return_requests (shop_id, order_id, customer_id, reason, customer_note, items, refund_amount)
  values (v_order.shop_id, v_order.id, v_order.customer_id, p_reason, nullif(btrim(coalesce(p_note, '')), ''),
          (select jsonb_agg(jsonb_build_object('order_item_id', value ->> 'order_item_id', 'quantity', (value ->> 'quantity')::integer))
             from jsonb_array_elements(p_items)),
          least(v_amount, v_order.total))
  returning * into v_row;
  return v_row;
end $$;
revoke execute on function public.customer_request_return(uuid, jsonb, text, text) from public, anon;
grant execute on function public.customer_request_return(uuid, jsonb, text, text) to authenticated;

-- Shop side. Transitions: requested → approved | rejected; approved → received (optionally restock).
-- p_refund_amount (paise, ≤ order total) may be set when approving or receiving.
-- Errors: P0002 'return not found' (also other shops'), 22023 'invalid return change', P0001 INVALID_INPUT.
create or replace function public.admin_update_return(
  p_return_id uuid, p_status text, p_note text default null, p_restock boolean default false, p_refund_amount integer default null
) returns public.return_requests
language plpgsql security definer set search_path = '' as $$
declare
  v_ret   public.return_requests;
  v_total integer;
  v_item  record;
begin
  select * into v_ret from public.return_requests where id = p_return_id for update;
  if v_ret.id is null or not public.is_shop_admin(v_ret.shop_id) then
    raise exception 'return not found' using errcode = 'P0002';
  end if;
  if not ((v_ret.status = 'requested' and p_status in ('approved', 'rejected'))
          or (v_ret.status = 'approved' and p_status = 'received')) then
    raise exception 'invalid return change % → %', v_ret.status, p_status using errcode = '22023';
  end if;
  select total into v_total from public.orders where id = v_ret.order_id;
  if p_refund_amount is not null and (p_refund_amount < 0 or p_refund_amount > v_total) then
    raise exception 'INVALID_INPUT' using errcode = 'P0001';
  end if;
  if char_length(coalesce(p_note, '')) > 1000 then raise exception 'INVALID_INPUT' using errcode = 'P0001'; end if;

  if p_status = 'received' and p_restock then
    -- Pieces back to the variant, loose items back to the pool (lock order: inventory → pools).
    for v_item in
      select oi.variant_id, oi.product_id, oi.stock_units, sum((e ->> 'quantity')::integer)::integer as qty
      from jsonb_array_elements(v_ret.items) e
      join public.order_items oi on oi.id = (e ->> 'order_item_id')::uuid
      group by oi.variant_id, oi.product_id, oi.stock_units
      order by (oi.stock_units is not null), coalesce(oi.variant_id, oi.product_id)
    loop
      if v_item.stock_units is null and v_item.variant_id is not null then
        update public.inventory set quantity = quantity + v_item.qty where variant_id = v_item.variant_id;
      elsif v_item.stock_units is not null and v_item.product_id is not null then
        update public.product_stock set quantity = quantity + v_item.qty::bigint * v_item.stock_units where product_id = v_item.product_id;
      end if;
    end loop;
  end if;

  update public.return_requests set
    status = p_status,
    shop_note = coalesce(nullif(btrim(coalesce(p_note, '')), ''), shop_note),
    refund_amount = coalesce(p_refund_amount, refund_amount),
    restocked = restocked or (p_status = 'received' and p_restock),
    decided_by = auth.uid(),
    decided_at = now()
  where id = p_return_id
  returning * into v_ret;
  return v_ret;
end $$;
revoke execute on function public.admin_update_return(uuid, text, text, boolean, integer) from public, anon;
grant execute on function public.admin_update_return(uuid, text, text, boolean, integer) to authenticated;

-- Service role (admin-refund function, after the owner's check / the Razorpay refund).
create or replace function public.record_return_refund(p_return_id uuid, p_method text, p_refund_id text default null)
returns public.return_requests
language plpgsql security definer set search_path = '' as $$
declare
  v_ret public.return_requests;
begin
  select * into v_ret from public.return_requests where id = p_return_id for update;
  if v_ret.id is null then raise exception 'return not found' using errcode = 'P0002'; end if;
  if v_ret.status not in ('approved', 'received') or v_ret.refund_amount <= 0 then
    raise exception 'NOT_REFUNDABLE' using errcode = 'P0001';
  end if;
  if p_method not in ('razorpay', 'manual') then raise exception 'INVALID_INPUT' using errcode = 'P0001'; end if;
  update public.return_requests set status = 'refunded', refund_method = p_method, refund_id = p_refund_id, refunded_at = now()
   where id = p_return_id returning * into v_ret;
  return v_ret;
end $$;
revoke execute on function public.record_return_refund(uuid, text, text) from public, anon, authenticated;
grant execute on function public.record_return_refund(uuid, text, text) to service_role;

-- ── 3. policy pages ─────────────────────────────────────────────────────────────
-- Body: plain text with light formatting ("## heading", "- bullet", blank line = paragraph), per language.
create table public.shop_pages (
  shop_id       uuid not null references public.shops (id) on delete cascade,
  slug          text not null check (slug in ('terms', 'privacy', 'refund', 'shipping', 'about')),
  title         jsonb not null check (jsonb_typeof(title -> 'en') = 'string' and length(title::text) <= 1000),
  body          jsonb not null check (jsonb_typeof(body -> 'en') = 'string' and length(body::text) <= 120000),
  is_published  boolean not null default false,
  updated_by    uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  primary key (shop_id, slug)
);
create trigger shop_pages_updated_at before update on public.shop_pages for each row execute function public.set_updated_at();
alter table public.shop_pages enable row level security;
revoke all on public.shop_pages from anon, authenticated;
grant select on public.shop_pages to anon, authenticated;
grant insert (shop_id, slug, title, body, is_published, updated_by), update (title, body, is_published, updated_by), delete
  on public.shop_pages to authenticated;
grant all on public.shop_pages to service_role;
create policy shop_pages_read on public.shop_pages for select to anon, authenticated
  using ((is_published and public.is_active_shop(shop_id)) or public.is_shop_admin(shop_id));
create policy shop_pages_owner_insert on public.shop_pages for insert to authenticated
  with check (public.is_shop_owner(shop_id));
create policy shop_pages_owner_update on public.shop_pages for update to authenticated
  using (public.is_shop_owner(shop_id)) with check (public.is_shop_owner(shop_id));
create policy shop_pages_owner_delete on public.shop_pages for delete to authenticated
  using (public.is_shop_owner(shop_id));

-- ── 4. back-in-stock alerts ─────────────────────────────────────────────────────
create table public.stock_alerts (
  id           uuid primary key default gen_random_uuid(),
  shop_id      uuid not null,
  variant_id   uuid not null,
  customer_id  uuid not null,
  created_at   timestamptz not null default now(),
  notified_at  timestamptz,
  unique (variant_id, customer_id),
  foreign key (shop_id, variant_id) references public.product_variants (shop_id, id) on delete cascade,
  foreign key (shop_id, customer_id) references public.customers (shop_id, id) on delete cascade
);
create index stock_alerts_pending_idx on public.stock_alerts (shop_id, variant_id) where notified_at is null;
alter table public.stock_alerts enable row level security;
revoke all on public.stock_alerts from anon, authenticated;
grant select, insert (shop_id, variant_id, customer_id), delete on public.stock_alerts to authenticated;
grant all on public.stock_alerts to service_role;
create policy stock_alerts_own_read on public.stock_alerts for select to authenticated
  using (customer_id = public.my_customer_id(shop_id));
create policy stock_alerts_own_insert on public.stock_alerts for insert to authenticated
  with check (
    customer_id = public.my_customer_id(shop_id)
    and exists (select 1 from public.product_variants v join public.products p on p.id = v.product_id
                where v.id = variant_id and v.shop_id = stock_alerts.shop_id and v.is_active and p.is_active)
    and (select count(*) from public.stock_alerts a where a.customer_id = stock_alerts.customer_id and a.notified_at is null) < 50
  );
create policy stock_alerts_own_delete on public.stock_alerts for delete to authenticated
  using (customer_id = public.my_customer_id(shop_id));

-- Alerts whose variant is back in stock (service role; the stock-alerts function sends them).
create or replace function public.due_stock_alerts(p_shop_id uuid, p_limit integer default 200)
returns table (id uuid, variant_id uuid, product_name jsonb, product_slug text, options jsonb,
               customer_name text, email text, phone text)
language sql stable security definer set search_path = '' as $$
  select a.id, a.variant_id, p.name, p.slug, v.options, c.full_name, c.email, c.phone
  from public.stock_alerts a
  join public.product_variants v on v.id = a.variant_id
  join public.products p on p.id = v.product_id
  join public.inventory i on i.variant_id = v.id
  join public.customers c on c.id = a.customer_id
  where a.shop_id = p_shop_id and a.notified_at is null and i.quantity > 0 and v.is_active and p.is_active
  order by a.created_at
  limit least(greatest(p_limit, 1), 500);
$$;
revoke execute on function public.due_stock_alerts(uuid, integer) from public, anon, authenticated;
grant execute on function public.due_stock_alerts(uuid, integer) to service_role;
