-- ════════════════════════════════════════════════════════════════════════════
-- Angadi — core tables
--
-- Conventions (see PROJECT_GUIDE.md §9):
--   • Every shop-scoped table has shop_id uuid NOT NULL.
--   • Children reference parents with COMPOSITE foreign keys (shop_id, parent_id)
--     so a row can never point at another shop's data, even via the service role.
--   • Money is integer paise. Localized text is jsonb {"en","ta","ml"}.
--   • RLS is enabled on every table (policies in a later migration).
-- ════════════════════════════════════════════════════════════════════════════

create extension if not exists pg_trgm with schema extensions;

-- updated_at helper -----------------------------------------------------------
create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- shops ---------------------------------------------------------------------
create table public.shops (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{0,48}[a-z0-9]$'),
  status      text not null default 'active' check (status in ('draft', 'active', 'suspended')),
  -- Public per-shop config (validated by the app's zod schema). NEVER put secrets here.
  config      jsonb not null check (jsonb_typeof(config) = 'object'),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint shops_config_slug_matches check (config ->> 'slug' = slug)
);
create trigger shops_updated_at before update on public.shops for each row execute function public.set_updated_at();

create table public.shop_domains (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null references public.shops (id) on delete cascade,
  domain      text not null unique check (domain = lower(domain) and domain ~ '^[a-z0-9.-]{1,253}$'),
  is_primary  boolean not null default false,
  created_at  timestamptz not null default now()
);
create index shop_domains_shop_idx on public.shop_domains (shop_id);

-- Server-only secrets: Razorpay key secret, webhook secret, WhatsApp provider creds.
-- RLS on + no policies + privileges revoked → only the service role (Edge Functions) can read.
create table public.shop_secrets (
  shop_id                  uuid primary key references public.shops (id) on delete cascade,
  razorpay_key_secret      text,
  razorpay_webhook_secret  text,
  -- {"provider":"meta"|"log", "phoneNumberId", "accessToken", "templateName", "templateLanguage", "graphApiVersion", "copyCodeButton"}
  whatsapp                 jsonb,
  updated_at               timestamptz not null default now()
);
create trigger shop_secrets_updated_at before update on public.shop_secrets for each row execute function public.set_updated_at();

-- people ----------------------------------------------------------------------
create table public.admin_users (
  shop_id     uuid not null references public.shops (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  role        text not null default 'owner' check (role in ('owner', 'staff')),
  created_at  timestamptz not null default now(),
  primary key (shop_id, user_id)
);
create index admin_users_user_idx on public.admin_users (user_id);

-- A Supabase Auth user becomes a customer of a shop on first sign-in there
-- (public.ensure_customer). One auth user can be a customer of several shops.
create table public.customers (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null references public.shops (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  full_name   text check (char_length(full_name) <= 120),
  email       text check (char_length(email) <= 254),
  phone       text check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (shop_id, user_id),
  unique (shop_id, id)
);
create index customers_user_idx on public.customers (user_id);
create trigger customers_updated_at before update on public.customers for each row execute function public.set_updated_at();

create table public.addresses (
  id           uuid primary key default gen_random_uuid(),
  shop_id      uuid not null,
  customer_id  uuid not null,
  full_name    text not null check (char_length(full_name) between 1 and 120),
  phone        text not null check (phone ~ '^\+?[0-9 -]{8,20}$'),
  line1        text not null check (char_length(line1) between 1 and 200),
  line2        text check (char_length(line2) <= 200),
  landmark     text check (char_length(landmark) <= 120),
  city         text not null check (char_length(city) between 1 and 80),
  district     text check (char_length(district) <= 80),
  state        text not null check (char_length(state) between 1 and 80),
  pincode      text not null check (pincode ~ '^[1-9][0-9]{5}$'),
  is_default   boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  foreign key (shop_id, customer_id) references public.customers (shop_id, id) on delete cascade
);
create index addresses_customer_idx on public.addresses (customer_id);
create trigger addresses_updated_at before update on public.addresses for each row execute function public.set_updated_at();

-- catalog -------------------------------------------------------------------
create table public.categories (
  id           uuid primary key default gen_random_uuid(),
  shop_id      uuid not null references public.shops (id) on delete cascade,
  parent_id    uuid,
  slug         text not null check (slug ~ '^[a-z0-9][a-z0-9-]{0,78}[a-z0-9]$'),
  name         jsonb not null check (jsonb_typeof(name -> 'en') = 'string'),
  description  jsonb,
  image_url    text,
  sort_order   integer not null default 0,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (shop_id, slug),
  unique (shop_id, id),
  foreign key (shop_id, parent_id) references public.categories (shop_id, id) on delete set null (parent_id)
);
create trigger categories_updated_at before update on public.categories for each row execute function public.set_updated_at();

create table public.products (
  id                uuid primary key default gen_random_uuid(),
  shop_id           uuid not null references public.shops (id) on delete cascade,
  category_id       uuid,
  slug              text not null check (slug ~ '^[a-z0-9][a-z0-9-]{0,118}[a-z0-9]$'),
  name              jsonb not null check (jsonb_typeof(name -> 'en') = 'string'),
  description       jsonb,
  -- Base selling price in paise; a variant may override it.
  price             integer not null check (price >= 0),
  -- Optional "was" price for showing a discount.
  compare_at_price  integer check (compare_at_price is null or compare_at_price >= 0),
  is_featured       boolean not null default false,
  is_new            boolean not null default false,
  is_on_sale        boolean not null default false,
  is_active         boolean not null default true,
  rating_avg        numeric(3, 2) not null default 0,
  rating_count      integer not null default 0,
  -- Lower-cased text across all languages, for search (trigram-indexed).
  search_text       text generated always as (
    lower(
      coalesce(name ->> 'en', '') || ' ' || coalesce(name ->> 'ta', '') || ' ' || coalesce(name ->> 'ml', '') || ' ' ||
      coalesce(description ->> 'en', '')
    )
  ) stored,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (shop_id, slug),
  unique (shop_id, id),
  foreign key (shop_id, category_id) references public.categories (shop_id, id) on delete set null (category_id)
);
create index products_shop_active_idx on public.products (shop_id, is_active, created_at desc);
create index products_category_idx on public.products (category_id);
create index products_search_idx on public.products using gin (search_text extensions.gin_trgm_ops);
create trigger products_updated_at before update on public.products for each row execute function public.set_updated_at();

create table public.product_variants (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null,
  product_id  uuid not null,
  sku         text not null check (sku ~ '^[A-Za-z0-9._-]{1,64}$'),
  -- e.g. {"size":"M","colour":"Maroon"} or {"weight":"1 kg"}
  options     jsonb not null default '{}'::jsonb check (jsonb_typeof(options) = 'object'),
  -- Overrides products.price when set (paise).
  price       integer check (price is null or price >= 0),
  is_active   boolean not null default true,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (shop_id, sku),
  unique (shop_id, id),
  foreign key (shop_id, product_id) references public.products (shop_id, id) on delete cascade
);
create index product_variants_product_idx on public.product_variants (product_id);
create trigger product_variants_updated_at before update on public.product_variants for each row execute function public.set_updated_at();

create table public.product_images (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null,
  product_id  uuid not null,
  variant_id  uuid,
  url         text not null check (url ~ '^(/[A-Za-z0-9._~/-]+|https://[^\s"''<>]+)$'),
  alt         jsonb,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  foreign key (shop_id, product_id) references public.products (shop_id, id) on delete cascade,
  foreign key (shop_id, variant_id) references public.product_variants (shop_id, id) on delete cascade
);
create index product_images_product_idx on public.product_images (product_id, sort_order);

create table public.inventory (
  variant_id           uuid primary key,
  shop_id              uuid not null,
  quantity             integer not null default 0 check (quantity >= 0),
  low_stock_threshold  integer not null default 5 check (low_stock_threshold >= 0),
  updated_at           timestamptz not null default now(),
  foreign key (shop_id, variant_id) references public.product_variants (shop_id, id) on delete cascade
);
create index inventory_shop_idx on public.inventory (shop_id);
create trigger inventory_updated_at before update on public.inventory for each row execute function public.set_updated_at();

-- cart ------------------------------------------------------------------------
create table public.carts (
  id           uuid primary key default gen_random_uuid(),
  shop_id      uuid not null,
  customer_id  uuid not null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (shop_id, customer_id),
  unique (shop_id, id),
  foreign key (shop_id, customer_id) references public.customers (shop_id, id) on delete cascade
);
create trigger carts_updated_at before update on public.carts for each row execute function public.set_updated_at();

create table public.cart_items (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null,
  cart_id     uuid not null,
  variant_id  uuid not null,
  quantity    integer not null check (quantity between 1 and 99),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (cart_id, variant_id),
  foreign key (shop_id, cart_id) references public.carts (shop_id, id) on delete cascade,
  foreign key (shop_id, variant_id) references public.product_variants (shop_id, id) on delete cascade
);
create trigger cart_items_updated_at before update on public.cart_items for each row execute function public.set_updated_at();

-- orders & payments (written ONLY by Edge Functions / admin RPCs) ----------------
create table public.orders (
  id                  uuid primary key default gen_random_uuid(),
  shop_id             uuid not null references public.shops (id) on delete restrict,
  order_number        text not null,
  -- null for guest orders (when the shop allows guest checkout)
  customer_id         uuid,
  status              text not null default 'pending_payment'
                        check (status in ('pending_payment', 'new', 'packing', 'shipped', 'delivered', 'cancelled', 'refunded')),
  payment_status      text not null default 'pending' check (payment_status in ('pending', 'paid', 'failed', 'refunded')),
  subtotal            integer not null check (subtotal >= 0),
  discount            integer not null default 0 check (discount >= 0),
  shipping_fee        integer not null default 0 check (shipping_fee >= 0),
  total               integer not null check (total >= 0),
  currency            text not null default 'INR' check (currency = 'INR'),
  coupon_code         text,
  shipping_option_id  text not null,
  shipping_address    jsonb not null,
  contact             jsonb not null,
  notes               text check (char_length(notes) <= 500),
  tracking            jsonb,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (shop_id, order_number),
  unique (shop_id, id),
  constraint orders_total_consistent check (total = subtotal - discount + shipping_fee),
  foreign key (shop_id, customer_id) references public.customers (shop_id, id) on delete set null (customer_id)
);
create index orders_shop_created_idx on public.orders (shop_id, created_at desc);
create index orders_customer_idx on public.orders (customer_id, created_at desc);
create trigger orders_updated_at before update on public.orders for each row execute function public.set_updated_at();

create table public.order_items (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null,
  order_id    uuid not null,
  product_id  uuid,
  variant_id  uuid,
  -- Snapshots: what the customer bought, even if the product later changes.
  name        jsonb not null,
  sku         text not null,
  options     jsonb not null default '{}'::jsonb,
  unit_price  integer not null check (unit_price >= 0),
  quantity    integer not null check (quantity between 1 and 99),
  line_total  integer not null check (line_total = unit_price * quantity),
  foreign key (shop_id, order_id) references public.orders (shop_id, id) on delete cascade,
  foreign key (shop_id, product_id) references public.products (shop_id, id) on delete set null (product_id),
  foreign key (shop_id, variant_id) references public.product_variants (shop_id, id) on delete set null (variant_id)
);
create index order_items_order_idx on public.order_items (order_id);

create table public.order_status_history (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null,
  order_id    uuid not null,
  status      text not null,
  note        text check (char_length(note) <= 500),
  changed_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  foreign key (shop_id, order_id) references public.orders (shop_id, id) on delete cascade
);
create index order_status_history_order_idx on public.order_status_history (order_id, created_at);

create table public.payments (
  id                   uuid primary key default gen_random_uuid(),
  shop_id              uuid not null,
  order_id             uuid not null,
  provider             text not null default 'razorpay' check (provider = 'razorpay'),
  razorpay_order_id    text not null unique,
  razorpay_payment_id  text unique,
  amount               integer not null check (amount >= 0),
  currency             text not null default 'INR',
  status               text not null default 'created' check (status in ('created', 'authorized', 'captured', 'failed', 'refunded')),
  method               text,
  raw                  jsonb,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  foreign key (shop_id, order_id) references public.orders (shop_id, id) on delete restrict
);
create index payments_order_idx on public.payments (order_id);
create trigger payments_updated_at before update on public.payments for each row execute function public.set_updated_at();

-- marketing -------------------------------------------------------------------
create table public.coupons (
  id              uuid primary key default gen_random_uuid(),
  shop_id         uuid not null references public.shops (id) on delete cascade,
  code            text not null check (code ~ '^[A-Z0-9_-]{3,30}$'),
  description     jsonb,
  discount_type   text not null check (discount_type in ('percent', 'flat')),
  -- percent: 1–100; flat: paise
  discount_value  integer not null check (discount_value > 0),
  min_order       integer not null default 0 check (min_order >= 0),
  max_discount    integer check (max_discount is null or max_discount > 0),
  starts_at       timestamptz,
  ends_at         timestamptz,
  usage_limit     integer check (usage_limit is null or usage_limit > 0),
  used_count      integer not null default 0 check (used_count >= 0),
  -- Public coupons are listed on the offers page; private ones work only if you know the code.
  is_public       boolean not null default false,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (shop_id, code),
  constraint coupons_percent_range check (discount_type <> 'percent' or discount_value <= 100)
);
create trigger coupons_updated_at before update on public.coupons for each row execute function public.set_updated_at();

create table public.banners (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null references public.shops (id) on delete cascade,
  placement   text not null default 'hero' check (placement in ('hero', 'offer', 'strip')),
  title       jsonb not null,
  subtitle    jsonb,
  image_url   text check (image_url ~ '^(/[A-Za-z0-9._~/-]+|https://[^\s"''<>]+)$'),
  link_url    text check (link_url ~ '^(/[A-Za-z0-9._~/?=&%-]*|https://[^\s"''<>]+)$'),
  sort_order  integer not null default 0,
  is_active   boolean not null default true,
  starts_at   timestamptz,
  ends_at     timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index banners_shop_idx on public.banners (shop_id, placement, sort_order);
create trigger banners_updated_at before update on public.banners for each row execute function public.set_updated_at();

create table public.reviews (
  id           uuid primary key default gen_random_uuid(),
  shop_id      uuid not null,
  product_id   uuid not null,
  customer_id  uuid not null,
  rating       smallint not null check (rating between 1 and 5),
  title        text check (char_length(title) <= 120),
  body         text check (char_length(body) <= 2000),
  is_published boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (product_id, customer_id),
  foreign key (shop_id, product_id) references public.products (shop_id, id) on delete cascade,
  foreign key (shop_id, customer_id) references public.customers (shop_id, id) on delete cascade
);
create index reviews_product_idx on public.reviews (product_id, created_at desc);
create trigger reviews_updated_at before update on public.reviews for each row execute function public.set_updated_at();

create table public.wishlists (
  id           uuid primary key default gen_random_uuid(),
  shop_id      uuid not null,
  customer_id  uuid not null,
  product_id   uuid not null,
  created_at   timestamptz not null default now(),
  unique (customer_id, product_id),
  foreign key (shop_id, customer_id) references public.customers (shop_id, id) on delete cascade,
  foreign key (shop_id, product_id) references public.products (shop_id, id) on delete cascade
);

-- auth support ------------------------------------------------------------------
-- Every WhatsApp OTP request passes through the whatsapp-otp-request Edge Function,
-- which records it here (rate limiting + tells the Send-SMS hook which shop's
-- WhatsApp sender to use). Service role only.
create table public.otp_requests (
  id           uuid primary key default gen_random_uuid(),
  shop_id      uuid not null references public.shops (id) on delete cascade,
  phone        text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  ip           text,
  consumed_at  timestamptz,
  created_at   timestamptz not null default now()
);
create index otp_requests_phone_idx on public.otp_requests (phone, created_at desc);
create index otp_requests_ip_idx on public.otp_requests (ip, created_at desc);
