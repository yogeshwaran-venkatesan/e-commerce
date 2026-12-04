/**
 * POST /functions/v1/order-lookup   { shop, orderId, token }
 * → 200 { order }   → 404 { error: NOT_FOUND }
 * For guest orders only (signed-in customers read their orders through RLS).
 * Logic + tests: ../_shared/order-lookup.ts
 */
import { clientIp, json, readJson, withCors } from '../_shared/http.ts';
import { handleOrderLookup } from '../_shared/order-lookup.ts';
import { sha256Hex } from '../_shared/razorpay.ts';
import { allowRequest, serviceClient, shopOrigins } from '../_shared/db.ts';

const admin = serviceClient();

const ORDER_SELECT =
  'id, order_number, status, payment_status, payment_method, subtotal, discount, shipping_fee, total, coupon_code, shipping_option_id, ' +
  'shipping_address, delivery_slot, tracking, created_at, guest_token_hash, shops!inner(slug), ' +
  'order_items(product_id, variant_id, name, sku, options, unit_price, quantity, line_total), ' +
  'order_status_history(status, note, created_at)';

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'METHOD_NOT_ALLOWED' });
  if (!(await allowRequest(admin, `lookup:${clientIp(req) ?? 'unknown'}`, 30, 600))) return json(429, { error: 'RATE_LIMITED' });
  try {
    const result = await handleOrderLookup(await readJson(req), {
      async getOrder(orderId) {
        const { data, error } = await admin.from('orders').select(ORDER_SELECT).eq('id', orderId).maybeSingle();
        if (error) throw error;
        if (!data) return null;
        const { guest_token_hash, shops, ...order } = data as unknown as Record<string, unknown> & {
          guest_token_hash: string | null;
          shops: { slug: string };
        };
        return { shop_slug: shops.slug, guest_token_hash, order };
      },
      sha256Hex,
    });
    return json(result.status, result.body);
  } catch (e) {
    console.error('order-lookup failed:', (e as Error).message);
    return json(500, { error: 'LOOKUP_FAILED' });
  }
}, () => shopOrigins(admin)));
