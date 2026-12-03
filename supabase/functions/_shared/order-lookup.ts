/**
 * Guest order lookup — pure, unit-tested. A guest has no account, so RLS cannot show
 * them their order; create-order gave them a random one-time token instead (only its
 * sha256 is stored). order-lookup/index.ts wires the DB into this handler.
 */
import { safeEqual } from './razorpay.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^[0-9a-f]{64}$/;
const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])$/;

export interface GuestOrderRow {
  shop_slug: string;
  guest_token_hash: string | null;
  /** The order as the storefront reads it (same columns as OrderService's select). */
  order: Record<string, unknown>;
}

export interface OrderLookupDeps {
  getOrder(orderId: string): Promise<GuestOrderRow | null>;
  sha256Hex(text: string): Promise<string>;
}

export async function handleOrderLookup(raw: unknown, deps: OrderLookupDeps): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!raw || typeof raw !== 'object') return { status: 400, body: { error: 'INVALID_INPUT' } };
  const r = raw as Record<string, unknown>;
  const { shop, orderId, token } = r as { shop?: unknown; orderId?: unknown; token?: unknown };
  if (typeof shop !== 'string' || !SLUG.test(shop) || typeof orderId !== 'string' || !UUID.test(orderId) || typeof token !== 'string' || !TOKEN.test(token)) {
    return { status: 400, body: { error: 'INVALID_INPUT' } };
  }
  const row = await deps.getOrder(orderId);
  const hash = await deps.sha256Hex(token);
  // One answer for "missing", "other shop" and "wrong token" (no oracle).
  if (!row || row.shop_slug !== shop || !row.guest_token_hash || !safeEqual(row.guest_token_hash, hash)) {
    return { status: 404, body: { error: 'NOT_FOUND' } };
  }
  return { status: 200, body: { order: row.order } };
}
