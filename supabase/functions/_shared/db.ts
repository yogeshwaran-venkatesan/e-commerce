/**
 * Database wiring shared by the checkout Edge Functions (Deno, service role).
 * Thin on purpose: all decisions live in the pure, unit-tested modules
 * (checkout.ts, razorpay.ts, notify.ts); this file only reads/writes rows.
 */
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import type { CouponRecord, ShopRecord, VariantRecord } from './checkout.ts';
import { asLang, backInStockParams, buildOutbox, dispatchRow, renderBackInStock, sendResendEmail, type NotifyEvent, type NotifyOrder, type NotifyShop, type SendOutcome } from './notify.ts';
import type { CheckoutAddress } from './checkout-rules.ts';
import { isPublicKeyToken } from './http.ts';
import { parseOrderTemplates, parseWhatsappSettings, sendWhatsappTemplate } from './whatsapp.ts';

export function serviceClient(): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * The caller from their bearer token: the user (id + email), null for guests (no token, or the
 * public anon key), or 'invalid' for an expired/forged user token — callers must NOT treat that
 * as a guest (a shopper whose session expired would otherwise order without their account).
 */
export async function callerFromRequest(
  admin: SupabaseClient,
  req: Request,
): Promise<{ id: string; email: string | null } | null | 'invalid'> {
  const auth = req.headers.get('authorization') ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  // Signed-out visitors send the public (anon / publishable) key as the bearer token; it has no user.
  // Not compared with the SUPABASE_ANON_KEY env: the hosted runtime may hold the other key format.
  if (!token || token === Deno.env.get('SUPABASE_ANON_KEY') || isPublicKeyToken(token)) return null;
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return 'invalid';
  return { id: data.user.id, email: data.user.email ?? null };
}

/**
 * Generic per-key rate limit (DB function hit_rate_limit). true = allowed and counted.
 * Fails CLOSED: if the limiter itself errors, the request is refused.
 */
export async function allowRequest(admin: SupabaseClient, bucket: string, max: number, windowSeconds: number): Promise<boolean> {
  const { data, error } = await admin.rpc('hit_rate_limit', { p_bucket: bucket.slice(0, 200), p_max: max, p_window_seconds: windowSeconds });
  if (error) {
    console.error('rate limiter failed:', error.message);
    return false;
  }
  return data === true;
}

/** The caller's role in a shop ('owner' | 'staff'), or null. */
export async function adminRole(admin: SupabaseClient, shopId: string, userId: string): Promise<'owner' | 'staff' | null> {
  const { data, error } = await admin.from('admin_users').select('role').eq('shop_id', shopId).eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return (data?.role as 'owner' | 'staff' | undefined) ?? null;
}

let originCache: { at: number; origins: string[] } | null = null;
/** https://<domain> for every active shop domain (CORS allow-list), cached for 5 minutes. */
export async function shopOrigins(admin: SupabaseClient): Promise<string[]> {
  if (originCache && Date.now() - originCache.at < 300_000) return originCache.origins;
  const { data, error } = await admin.from('shop_domains').select('domain, shops!inner(status)').eq('shops.status', 'active');
  if (error) throw error;
  const origins = (data ?? []).map((r) => `https://${(r as { domain: string }).domain}`);
  originCache = { at: Date.now(), origins };
  return origins;
}

export async function getShop(admin: SupabaseClient, slug: string): Promise<ShopRecord | null> {
  const { data, error } = await admin.from('shops').select('id, slug, status, config').eq('slug', slug).maybeSingle();
  if (error) throw error;
  return data ? { id: data.id, slug: data.slug, status: data.status, config: data.config ?? {} } : null;
}

export async function getShopSecrets(admin: SupabaseClient, shopId: string) {
  const { data, error } = await admin
    .from('shop_secrets')
    .select('razorpay_key_secret, razorpay_webhook_secret, whatsapp')
    .eq('shop_id', shopId)
    .maybeSingle();
  if (error) throw error;
  return {
    razorpayKeySecret: (data?.razorpay_key_secret as string | null) ?? null,
    razorpayWebhookSecret: (data?.razorpay_webhook_secret as string | null) ?? null,
    whatsapp: (data?.whatsapp as unknown) ?? null,
  };
}

export async function getCustomerId(admin: SupabaseClient, shopId: string, userId: string): Promise<string | null> {
  const { data, error } = await admin.from('customers').select('id').eq('shop_id', shopId).eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return data?.id ?? null;
}

export async function getVariants(admin: SupabaseClient, shopId: string, ids: string[]): Promise<VariantRecord[]> {
  const { data, error } = await admin
    .from('product_variants')
    .select('id, sku, options, price, is_active, inventory(quantity), products!inner(id, name, price, is_active)')
    .eq('shop_id', shopId)
    .in('id', ids);
  if (error) throw error;
  type Row = {
    id: string;
    sku: string;
    options: Record<string, string> | null;
    price: number | null;
    is_active: boolean;
    inventory: { quantity: number } | { quantity: number }[] | null;
    products: { id: string; name: Record<string, string>; price: number; is_active: boolean };
  };
  return (data as unknown as Row[]).map((r) => {
    const inv = Array.isArray(r.inventory) ? r.inventory[0] : r.inventory;
    return {
      variantId: r.id,
      productId: r.products.id,
      sku: r.sku,
      options: r.options ?? {},
      variantPrice: r.price,
      productPrice: r.products.price,
      productName: r.products.name,
      active: r.is_active && r.products.is_active,
      stock: inv?.quantity ?? 0,
    };
  });
}

export async function getCoupon(admin: SupabaseClient, shopId: string, code: string): Promise<CouponRecord | null> {
  const { data, error } = await admin
    .from('coupons')
    .select('id, discount_type, discount_value, min_order, max_discount, starts_at, ends_at, usage_limit, used_count, is_active')
    .eq('shop_id', shopId)
    .eq('code', code)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    id: data.id,
    discountType: data.discount_type,
    discountValue: data.discount_value,
    minOrder: data.min_order,
    maxDiscount: data.max_discount,
    startsAt: data.starts_at,
    endsAt: data.ends_at,
    usageLimit: data.usage_limit,
    usedCount: data.used_count,
    isActive: data.is_active,
  };
}

export async function saveAddress(admin: SupabaseClient, shopId: string, customerId: string, a: CheckoutAddress): Promise<void> {
  // Skip exact duplicates of an address the customer already has.
  const { data } = await admin
    .from('addresses')
    .select('id')
    .eq('customer_id', customerId)
    .eq('line1', a.line1)
    .eq('pincode', a.pincode)
    .limit(1);
  if (data?.length) return;
  const { count } = await admin.from('addresses').select('id', { count: 'exact', head: true }).eq('customer_id', customerId);
  if ((count ?? 0) >= 10) return;
  const { error } = await admin.from('addresses').insert({
    shop_id: shopId,
    customer_id: customerId,
    full_name: a.fullName,
    phone: a.phone,
    line1: a.line1,
    line2: a.line2 || null,
    landmark: a.landmark || null,
    city: a.city,
    state: a.state,
    pincode: a.pincode,
    is_default: (count ?? 0) === 0,
  });
  if (error) throw error;
}

// ── notifications ─────────────────────────────────────────────────────────────
function formatAddress(a: Record<string, string> | null): string {
  if (!a) return '';
  return [a['fullName'], a['line1'], a['line2'], a['landmark'], a['city'], a['state'], a['pincode']].filter((x) => x && String(x).trim()).join(', ');
}

/**
 * Writes the outbox rows for an order event and sends them. Never throws: a
 * notification problem must not fail checkout or a status change.
 */
export async function notifyOrder(admin: SupabaseClient, shopId: string, orderId: string, event: NotifyEvent, returnStatus?: string): Promise<void> {
  try {
    const [{ data: order, error: oe }, { data: shopRow, error: se }] = await Promise.all([
      admin
        .from('orders')
        .select('id, order_number, status, payment_method, total, contact, shipping_address, order_items(name, quantity, line_total)')
        .eq('id', orderId)
        .eq('shop_id', shopId)
        .maybeSingle(),
      admin.from('shops').select('slug, config').eq('id', shopId).maybeSingle(),
    ]);
    if (oe || se || !order || !shopRow) throw oe ?? se ?? new Error('order or shop missing');
    const cfg = shopRow.config ?? {};
    const defaultLanguage = asLang(cfg.i18n?.defaultLanguage);
    const contact = (order.contact ?? {}) as Record<string, string | null>;
    const lang = asLang(contact['language'], defaultLanguage);
    const nameIn = (n: Record<string, string> | null, l: string) => n?.[l] ?? n?.['en'] ?? '';
    const notifyOrder: NotifyOrder = {
      id: order.id,
      orderNumber: order.order_number,
      status: order.status,
      paymentMethod: order.payment_method,
      total: order.total,
      contact: { name: contact['name'] ?? '', phone: contact['phone'] ?? null, email: contact['email'] ?? null, language: lang },
      items: ((order.order_items ?? []) as { name: Record<string, string>; quantity: number; line_total: number }[]).map((i) => ({
        name: nameIn(i.name, lang),
        quantity: i.quantity,
        lineTotal: i.line_total,
      })),
      address: formatAddress(order.shipping_address as Record<string, string>),
    };
    const shop: NotifyShop = {
      slug: shopRow.slug,
      name: nameIn(cfg.name, lang) || shopRow.slug,
      email: cfg.contact?.email ?? null,
      whatsapp: cfg.contact?.whatsapp ?? null,
      defaultLanguage,
    };

    const rows = buildOutbox(event, notifyOrder, shop, returnStatus);
    if (!rows.length) return;
    const { data: inserted, error: ie } = await admin
      .from('notifications')
      .insert(rows.map((r) => ({ shop_id: shopId, order_id: orderId, event, channel: r.channel, audience: r.audience, recipient: r.recipient, payload: r.payload })))
      .select('id');
    if (ie) throw ie;

    const secrets = await getShopSecrets(admin, shopId);
    const wa = parseWhatsappSettings(secrets.whatsapp);
    const templates = parseOrderTemplates(secrets.whatsapp);
    const allowLog = Deno.env.get('ALLOW_LOG_OTP_PROVIDER') === 'true';

    await Promise.all(
      rows.map(async (row, i) => {
        const outcome: SendOutcome = await dispatchRow(row, notifyOrder, shop, {
          sendEmail: (to, msg, replyTo) =>
            sendResendEmail({ apiKey: Deno.env.get('RESEND_API_KEY') ?? null, from: Deno.env.get('NOTIFY_FROM_EMAIL') ?? null }, to, msg, replyTo),
          async sendWhatsapp(_slug, to, key, l, params) {
            if (!wa) return { status: 'skipped', reason: 'whatsapp not configured' };
            const tpl = templates[key];
            if (wa.provider !== 'log' && !tpl) return { status: 'skipped', reason: `no ${key} template` };
            await sendWhatsappTemplate(
              wa,
              to,
              { name: tpl?.name ?? key, language: tpl?.languages[l] ?? tpl?.languages.en ?? 'en' },
              params,
              { fetch, allowLogProvider: allowLog, log: (m) => console.log(m) },
            );
            return { status: 'sent' };
          },
        });
        const id = inserted?.[i]?.id;
        if (!id) return;
        await admin
          .from('notifications')
          .update({
            status: outcome.status,
            attempts: 1,
            last_error: outcome.status === 'failed' ? outcome.error : outcome.status === 'skipped' ? outcome.reason : null,
            sent_at: outcome.status === 'sent' ? new Date().toISOString() : null,
          })
          .eq('id', id);
      }),
    );
  } catch (e) {
    console.error('notifyOrder failed:', (e as Error).message);
  }
}

/** The shop's public address: its primary domain, else PUBLIC_SITE_URL?shop=<slug>, else null. */
export async function shopPublicUrl(admin: SupabaseClient, shopId: string, slug: string): Promise<string | null> {
  const { data } = await admin.from('shop_domains').select('domain, is_primary').eq('shop_id', shopId).order('is_primary', { ascending: false }).limit(1);
  const domain = (data?.[0] as { domain?: string } | undefined)?.domain;
  if (domain) return `https://${domain}`;
  const site = (Deno.env.get('PUBLIC_SITE_URL') ?? '').replace(/\/+$/, '');
  return /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(site) ? `${site}/?shop=${encodeURIComponent(slug)}` : null;
}

/**
 * Sends "back in stock" messages for this shop's due alerts (email + WhatsApp template `backInStock`)
 * and marks them notified, whatever the outcome (one message per subscription). Must not throw.
 */
export async function dispatchStockAlerts(admin: SupabaseClient, shopId: string): Promise<number> {
  try {
    const { data: due, error } = await admin.rpc('due_stock_alerts', { p_shop_id: shopId, p_limit: 200 });
    if (error) throw error;
    const alerts = (due ?? []) as { id: string; product_name: Record<string, string>; product_slug: string; options: Record<string, string>; customer_name: string | null; email: string | null; phone: string | null }[];
    if (!alerts.length) return 0;
    const { data: shopRow, error: se } = await admin.from('shops').select('slug, config').eq('id', shopId).maybeSingle();
    if (se || !shopRow) throw se ?? new Error('shop missing');
    const cfg = shopRow.config ?? {};
    const lang = asLang(cfg.i18n?.defaultLanguage);
    const shopName = cfg.name?.[lang] ?? cfg.name?.en ?? shopRow.slug;
    const base = await shopPublicUrl(admin, shopId, shopRow.slug);
    const secrets = await getShopSecrets(admin, shopId);
    const wa = parseWhatsappSettings(secrets.whatsapp);
    const tpl = parseOrderTemplates(secrets.whatsapp).backInStock;
    const allowLog = Deno.env.get('ALLOW_LOG_OTP_PROVIDER') === 'true';
    const emailCfg = { apiKey: Deno.env.get('RESEND_API_KEY') ?? null, from: Deno.env.get('NOTIFY_FROM_EMAIL') ?? null };

    // Mark first, so a slow or failing provider never sends the same alert twice.
    const { error: me } = await admin.from('stock_alerts').update({ notified_at: new Date().toISOString() }).in('id', alerts.map((a) => a.id)).is('notified_at', null);
    if (me) throw me;

    for (const a of alerts) {
      const opts = Object.values(a.options ?? {}).filter((v) => typeof v === 'string' && v).join(' / ');
      const product = (a.product_name?.[lang] ?? a.product_name?.en ?? '') + (opts ? ` (${opts})` : '');
      let url: string | null = null;
      if (base) {
        const u = new URL(base);
        u.pathname = `/products/${encodeURIComponent(a.product_slug)}`;
        url = u.toString();
      }
      const m = { lang, customerName: a.customer_name ?? '', product, shopName, url };
      const rows: { channel: 'email' | 'whatsapp'; recipient: string }[] = [];
      if (a.email && /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(a.email)) rows.push({ channel: 'email', recipient: a.email });
      if (a.phone && /^\+[1-9][0-9]{7,14}$/.test(a.phone)) rows.push({ channel: 'whatsapp', recipient: a.phone });
      for (const r of rows) {
        let outcome: SendOutcome;
        try {
          if (r.channel === 'email') outcome = await sendResendEmail(emailCfg, r.recipient, renderBackInStock(m), cfg.contact?.email ?? null);
          else if (!wa) outcome = { status: 'skipped', reason: 'whatsapp not configured' };
          else if (wa.provider !== 'log' && !tpl) outcome = { status: 'skipped', reason: 'no backInStock template' };
          else {
            await sendWhatsappTemplate(wa, r.recipient, { name: tpl?.name ?? 'backInStock', language: tpl?.languages[lang] ?? tpl?.languages.en ?? 'en' }, backInStockParams(m), {
              fetch,
              allowLogProvider: allowLog,
              log: (msg) => console.log(msg),
            });
            outcome = { status: 'sent' };
          }
        } catch (e) {
          outcome = { status: 'failed', error: ((e as Error).message ?? 'send failed').slice(0, 300) };
        }
        await admin.from('notifications').insert({
          shop_id: shopId,
          order_id: null,
          event: 'back_in_stock',
          channel: r.channel,
          audience: 'customer',
          recipient: r.recipient,
          payload: { event: 'back_in_stock', lang, product, alertId: a.id },
          status: outcome.status,
          attempts: 1,
          last_error: outcome.status === 'failed' ? outcome.error : outcome.status === 'skipped' ? outcome.reason : null,
          sent_at: outcome.status === 'sent' ? new Date().toISOString() : null,
        });
      }
    }
    return alerts.length;
  } catch (e) {
    console.error('dispatchStockAlerts failed:', (e as Error).message);
    return 0;
  }
}
