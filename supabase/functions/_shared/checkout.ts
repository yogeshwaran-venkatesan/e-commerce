/**
 * create-order — pure, unit-tested handler. The Deno entry point (create-order/index.ts)
 * only wires the real database, Razorpay and notifications into `handleCreateOrder`.
 *
 * The browser sends ONLY: shop, cart lines (variant id + quantity), coupon code, shipping
 * option, address, contact, notes, delivery slot, payment method (+ the total it showed,
 * so a price change is reported instead of silently charged). Everything that costs money
 * is recomputed here from the database with the shared pricing rules; stock, coupon use
 * and the order itself are written in ONE transaction (DB function place_order).
 *
 *  preview  → same checks + totals for the checkout summary (coupon, delivery), no order.
 *  COD      → order "new" immediately → notifications.
 *  Razorpay → order "pending_payment" + Razorpay order → browser opens Razorpay Checkout
 *             → verify-payment (signature) / razorpay-webhook mark it paid.
 */
import { computeTotals, effectiveUnitPrice, MAX_LINE_QUANTITY, MAX_LINES, type PricingCoupon } from './pricing.ts';
import { buildDeliverySlots, checkPincode, validateAddress, type CheckoutAddress } from './checkout-rules.ts';
import { normalizePhone } from './phone.ts';

export const ORDER_RATE_LIMIT = { perIpPer10Min: 8, previewsPerIpPer10Min: 40 } as const;
/** Online orders not paid within this many minutes are cancelled and their stock released. */
export const PAYMENT_WINDOW_MINUTES = 30;

const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COUPON = /^[A-Z0-9_-]{3,30}$/;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const SLOT_ID = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/;
const LANGS = ['en', 'ta', 'ml'] as const;

export type CheckoutErrorCode =
  | 'INVALID_INPUT'
  | 'SHOP_NOT_FOUND'
  | 'SIGN_IN_REQUIRED'
  | 'RATE_LIMITED'
  | 'EMPTY_CART'
  | 'PRODUCT_UNAVAILABLE'
  | 'OUT_OF_STOCK'
  | 'INVALID_ADDRESS'
  | 'INVALID_CONTACT'
  | 'INVALID_SHIPPING'
  | 'INVALID_SLOT'
  | 'COUPON_INVALID'
  | 'COUPON_MIN_ORDER'
  | 'COUPON_EXHAUSTED'
  | 'COD_UNAVAILABLE'
  | 'PAYMENT_UNAVAILABLE'
  | 'PRICE_CHANGED'
  | 'ORDER_FAILED';

export interface HandlerResult {
  status: number;
  body: Record<string, unknown>;
}

const fail = (status: number, error: CheckoutErrorCode, extra: Record<string, unknown> = {}): HandlerResult => ({
  status,
  body: { error, ...extra },
});

// ── input ─────────────────────────────────────────────────────────────────────
export interface CreateOrderInput {
  shop: string;
  items: { variantId: string; quantity: number }[];
  couponCode: string | null;
  shippingOptionId: string;
  address: CheckoutAddress;
  email: string | null;
  notes: string | null;
  slotId: string | null;
  paymentMethod: 'cod' | 'razorpay';
  language: (typeof LANGS)[number];
  saveAddress: boolean;
  expectedTotal: number | null;
  /** Price check only (checkout summary, coupon box): the address may still be incomplete. */
  preview: boolean;
}

const str = (v: unknown, max: number): string | null => (typeof v === 'string' && v.length <= max ? v.trim() : null);

/** Validates the request shape. Merges duplicate lines. Returns null if anything is malformed. */
export function parseCreateOrderInput(raw: unknown): CreateOrderInput | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const shop = str(r['shop'], 50);
  if (!shop || !SLUG.test(shop)) return null;

  if (!Array.isArray(r['items']) || r['items'].length === 0 || r['items'].length > MAX_LINES) return null;
  const merged = new Map<string, number>();
  for (const it of r['items'] as unknown[]) {
    if (!it || typeof it !== 'object') return null;
    const id = (it as Record<string, unknown>)['variantId'];
    const qty = (it as Record<string, unknown>)['quantity'];
    if (typeof id !== 'string' || !UUID.test(id)) return null;
    if (typeof qty !== 'number' || !Number.isInteger(qty) || qty < 1 || qty > MAX_LINE_QUANTITY) return null;
    const key = id.toLowerCase();
    merged.set(key, Math.min((merged.get(key) ?? 0) + qty, MAX_LINE_QUANTITY));
  }

  const couponRaw = r['couponCode'];
  let couponCode: string | null = null;
  if (couponRaw !== undefined && couponRaw !== null && couponRaw !== '') {
    const c = str(couponRaw, 30)?.toUpperCase() ?? '';
    if (!COUPON.test(c)) return null;
    couponCode = c;
  }

  const shippingOptionId = str(r['shippingOptionId'], 30);
  if (!shippingOptionId || !/^[a-z0-9-]{1,30}$/.test(shippingOptionId)) return null;

  const a = r['address'];
  if (!a || typeof a !== 'object') return null;
  const ar = a as Record<string, unknown>;
  const field = (k: string, max: number) => {
    const v = ar[k] ?? '';
    return typeof v === 'string' && v.length <= max ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim() : null;
  };
  const address = {
    fullName: field('fullName', 100),
    phone: field('phone', 30),
    line1: field('line1', 200),
    line2: field('line2', 200),
    landmark: field('landmark', 120),
    city: field('city', 80),
    state: field('state', 80),
    pincode: field('pincode', 10),
  };
  if (Object.values(address).some((v) => v === null)) return null;

  let email: string | null = null;
  if (r['email'] !== undefined && r['email'] !== null && r['email'] !== '') {
    email = str(r['email'], 254)?.toLowerCase() ?? null;
    if (!email) return null;
  }

  let notes: string | null = null;
  if (r['notes'] !== undefined && r['notes'] !== null) {
    const n = str(r['notes'], 300);
    if (n === null) return null;
    notes = n.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '') || null;
  }

  let slotId: string | null = null;
  if (r['slotId'] !== undefined && r['slotId'] !== null && r['slotId'] !== '') {
    slotId = str(r['slotId'], 16);
    if (!slotId || !SLOT_ID.test(slotId)) return null;
  }

  const paymentMethod = r['paymentMethod'];
  if (paymentMethod !== 'cod' && paymentMethod !== 'razorpay') return null;
  const language = LANGS.includes(r['language'] as (typeof LANGS)[number]) ? (r['language'] as (typeof LANGS)[number]) : 'en';

  let expectedTotal: number | null = null;
  if (r['expectedTotal'] !== undefined && r['expectedTotal'] !== null) {
    const t = r['expectedTotal'];
    if (typeof t !== 'number' || !Number.isInteger(t) || t < 0) return null;
    expectedTotal = t;
  }

  return {
    shop,
    items: [...merged].map(([variantId, quantity]) => ({ variantId, quantity })),
    couponCode,
    shippingOptionId,
    address: address as CheckoutAddress,
    email,
    notes,
    slotId,
    paymentMethod,
    language,
    saveAddress: r['saveAddress'] === true,
    expectedTotal,
    preview: r['preview'] === true,
  };
}

// ── dependencies (wired to the DB / Razorpay in create-order/index.ts) ─────────
export interface ShopRecord {
  id: string;
  slug: string;
  status: string;
  /** The shop's public config (shops.config). Only the fields used here are typed. */
  config: {
    name?: Record<string, string>;
    auth?: { guestCheckout?: boolean };
    payments?: { razorpay?: { keyId?: string; mode?: string }; cod?: { enabled?: boolean; maxOrderValue?: number | null } };
    shipping?: {
      freeShippingThreshold?: number | null;
      serviceablePincodes?: string[] | null;
      options?: { id: string; fee: number; freeAboveThreshold: boolean; slots?: boolean; label?: Record<string, string> }[];
    };
  };
}

export interface VariantRecord {
  variantId: string;
  productId: string;
  sku: string;
  options: Record<string, string>;
  variantPrice: number | null;
  productPrice: number;
  productName: Record<string, string>;
  /** Product AND variant active, in this shop. */
  active: boolean;
  stock: number;
}

export interface CouponRecord {
  id: string;
  discountType: 'percent' | 'flat';
  discountValue: number;
  minOrder: number;
  maxDiscount: number | null;
  startsAt: string | null;
  endsAt: string | null;
  usageLimit: number | null;
  usedCount: number;
  isActive: boolean;
}

export interface Caller {
  userId: string | null;
  /** The signed-in user's email (for the order contact), if any. */
  email: string | null;
  ip: string | null;
}

export interface PlacedOrder {
  orderId: string;
  orderNumber: string;
  status: string;
}

export interface CreateOrderDeps {
  getShop(slug: string): Promise<ShopRecord | null>;
  getCustomerId(shopId: string, userId: string): Promise<string | null>;
  countRecentAttempts(shopId: string, ip: string, sinceSeconds: number, kind: 'order' | 'preview'): Promise<number>;
  recordAttempt(shopId: string, ip: string | null, kind: 'order' | 'preview'): Promise<void>;
  expireUnpaid(shopId: string, minutes: number): Promise<void>;
  getVariants(shopId: string, variantIds: string[]): Promise<VariantRecord[]>;
  getCoupon(shopId: string, code: string): Promise<CouponRecord | null>;
  /** DB place_order(). Throws Error('OUT_OF_STOCK:<id>' | 'COUPON_EXHAUSTED' | …) on refusal. */
  placeOrder(payload: Record<string, unknown>): Promise<PlacedOrder>;
  getRazorpaySecret(shopId: string): Promise<string | null>;
  createRazorpayOrder(input: { keyId: string; keySecret: string; amount: number; receipt: string; notes: Record<string, string> }): Promise<{ id: string }>;
  recordPayment(input: { shopId: string; orderId: string; razorpayOrderId: string; amount: number }): Promise<void>;
  cancelUnpaid(orderId: string, note: string): Promise<void>;
  saveAddress(shopId: string, customerId: string, address: CheckoutAddress): Promise<void>;
  /** Queue + send "order placed" notifications (COD now; online after payment). Must not throw. */
  notifyOrderPlaced(shopId: string, orderId: string): Promise<void>;
  randomToken(): string;
  sha256Hex(text: string): Promise<string>;
  now(): Date;
}

// ── helpers ───────────────────────────────────────────────────────────────────
/** Is the coupon usable right now? (min-order is judged by computeTotals). */
export function couponUsable(c: CouponRecord, now: Date): boolean {
  if (!c.isActive) return false;
  if (c.startsAt && new Date(c.startsAt).getTime() > now.getTime()) return false;
  if (c.endsAt && new Date(c.endsAt).getTime() <= now.getTime()) return false;
  if (c.usageLimit !== null && c.usedCount >= c.usageLimit) return false;
  return true;
}

export const toPricingCoupon = (c: CouponRecord): PricingCoupon => ({
  discountType: c.discountType,
  discountValue: c.discountValue,
  minOrder: c.minOrder,
  maxDiscount: c.maxDiscount,
});

// ── handler ───────────────────────────────────────────────────────────────────
export async function handleCreateOrder(raw: unknown, caller: Caller, deps: CreateOrderDeps): Promise<HandlerResult> {
  const input = parseCreateOrderInput(raw);
  if (!input) return fail(400, 'INVALID_INPUT');

  const shop = await deps.getShop(input.shop);
  if (!shop || shop.status !== 'active') return fail(404, 'SHOP_NOT_FOUND');
  const cfg = shop.config;

  // Who is ordering?
  let customerId: string | null = null;
  if (caller.userId) {
    customerId = await deps.getCustomerId(shop.id, caller.userId);
    if (!customerId) return fail(401, 'SIGN_IN_REQUIRED');
  } else if (cfg.auth?.guestCheckout !== true) {
    return fail(401, 'SIGN_IN_REQUIRED');
  }

  const kind = input.preview ? 'preview' : 'order';
  // Callers without a readable IP share one bucket, so a missing header never skips the limit.
  const ipKey = caller.ip ?? 'unknown';
  const recent = await deps.countRecentAttempts(shop.id, ipKey, 600, kind);
  const limit = input.preview ? ORDER_RATE_LIMIT.previewsPerIpPer10Min : ORDER_RATE_LIMIT.perIpPer10Min;
  if (recent >= limit) return fail(429, 'RATE_LIMITED');
  await deps.recordAttempt(shop.id, ipKey, kind);

  // Address + contact (same rules as the browser). Previews skip them: the form may be half-filled.
  const serviceable = cfg.shipping?.serviceablePincodes ?? null;
  let phone = '';
  const email = input.email ?? caller.email;
  if (!input.preview) {
    const addressErrors = validateAddress(input.address, serviceable);
    if (Object.keys(addressErrors).length) {
      return fail(422, 'INVALID_ADDRESS', { fields: addressErrors });
    }
    const normalized = normalizePhone(input.address.phone);
    if (!normalized) return fail(422, 'INVALID_ADDRESS', { fields: { phone: 'invalid' } });
    phone = normalized;
    if (email && !EMAIL.test(email)) return fail(422, 'INVALID_CONTACT', { fields: { email: 'invalid' } });
  }

  // Delivery option + slot.
  const option = (cfg.shipping?.options ?? []).find((o) => o.id === input.shippingOptionId);
  if (!option) return fail(422, 'INVALID_SHIPPING');
  let deliverySlot: { date: string; start: string; end: string } | null = null;
  if (option.slots && !input.preview) {
    if (!input.slotId) return fail(422, 'INVALID_SLOT');
    const slot = buildDeliverySlots(deps.now()).find((s) => s.id === input.slotId);
    if (!slot) return fail(422, 'INVALID_SLOT');
    deliverySlot = { date: slot.date, start: slot.window.start, end: slot.window.end };
  }

  // Free up stock held by abandoned online orders before checking availability.
  await deps.expireUnpaid(shop.id, PAYMENT_WINDOW_MINUTES);

  // Products: every line must be an active variant of this shop, in stock.
  const variants = await deps.getVariants(
    shop.id,
    input.items.map((i) => i.variantId),
  );
  const byId = new Map(variants.map((v) => [v.variantId.toLowerCase(), v]));
  const unavailable = input.items.filter((i) => !byId.get(i.variantId)?.active).map((i) => i.variantId);
  if (unavailable.length) return fail(409, 'PRODUCT_UNAVAILABLE', { variantIds: unavailable });
  const short = input.items.filter((i) => byId.get(i.variantId)!.stock < i.quantity);
  if (short.length) {
    return fail(409, 'OUT_OF_STOCK', {
      items: short.map((i) => ({ variantId: i.variantId, available: Math.max(byId.get(i.variantId)!.stock, 0) })),
    });
  }

  const lines = input.items.map((i) => {
    const v = byId.get(i.variantId)!;
    return { v, quantity: i.quantity, unitPrice: effectiveUnitPrice(v.productPrice, v.variantPrice) };
  });

  // Coupon.
  let coupon: CouponRecord | null = null;
  if (input.couponCode) {
    coupon = await deps.getCoupon(shop.id, input.couponCode);
    if (!coupon || !couponUsable(coupon, deps.now())) return fail(422, 'COUPON_INVALID');
  }

  const totals = computeTotals({
    lines: lines.map((l) => ({ unitPrice: l.unitPrice, quantity: l.quantity })),
    shipping: { fee: option.fee, freeAboveThreshold: option.freeAboveThreshold },
    freeShippingThreshold: cfg.shipping?.freeShippingThreshold ?? null,
    coupon: coupon ? toPricingCoupon(coupon) : null,
  });
  if (coupon && totals.couponStatus === 'min_order_not_met') {
    return fail(422, 'COUPON_MIN_ORDER', { minOrder: coupon.minOrder });
  }
  const keyId = cfg.payments?.razorpay?.keyId ?? '';
  const cod = cfg.payments?.cod;
  if (input.preview) {
    return {
      status: 200,
      body: {
        preview: true,
        totals,
        coupon: coupon ? { code: input.couponCode, status: totals.couponStatus } : null,
        payment: {
          cod: !!cod?.enabled,
          codMaxOrderValue: cod?.enabled ? (cod.maxOrderValue ?? null) : null,
          online: !!keyId,
        },
        lines: lines.map((l) => ({ variantId: l.v.variantId, unitPrice: l.unitPrice, quantity: l.quantity })),
      },
    };
  }
  if (input.expectedTotal !== null && input.expectedTotal !== totals.total) {
    return fail(409, 'PRICE_CHANGED', { totals });
  }

  // Payment method.
  let keySecret: string | null = null;
  if (input.paymentMethod === 'cod') {
    if (!cod?.enabled) return fail(422, 'COD_UNAVAILABLE');
    if (cod.maxOrderValue !== null && cod.maxOrderValue !== undefined && totals.total > cod.maxOrderValue) {
      return fail(422, 'COD_UNAVAILABLE', { maxOrderValue: cod.maxOrderValue });
    }
  } else {
    keySecret = keyId ? await deps.getRazorpaySecret(shop.id) : null;
    if (!keyId || !keySecret) return fail(422, 'PAYMENT_UNAVAILABLE');
  }

  // Guests get a one-time token to view their order (only its hash is stored).
  const guestToken = customerId ? null : deps.randomToken();

  let placed: PlacedOrder;
  try {
    placed = await deps.placeOrder({
      shop_id: shop.id,
      customer_id: customerId,
      payment_method: input.paymentMethod,
      items: lines.map((l) => ({
        variant_id: l.v.variantId,
        product_id: l.v.productId,
        name: l.v.productName,
        sku: l.v.sku,
        options: l.v.options,
        unit_price: l.unitPrice,
        quantity: l.quantity,
      })),
      subtotal: totals.subtotal,
      discount: totals.discount,
      shipping_fee: totals.shippingFee,
      total: totals.total,
      coupon_id: coupon?.id ?? null,
      coupon_code: coupon ? input.couponCode : null,
      shipping_option_id: option.id,
      shipping_address: { ...input.address, phone },
      contact: { name: input.address.fullName, phone, email, language: input.language },
      notes: input.notes,
      delivery_slot: deliverySlot,
      guest_token_hash: guestToken ? await deps.sha256Hex(guestToken) : null,
    });
  } catch (e) {
    const msg = (e as Error).message ?? '';
    if (msg.includes('OUT_OF_STOCK')) {
      const id = msg.split('OUT_OF_STOCK:')[1]?.trim().slice(0, 36) ?? '';
      return fail(409, 'OUT_OF_STOCK', { items: [{ variantId: id, available: null }] });
    }
    if (msg.includes('COUPON_EXHAUSTED')) return fail(422, 'COUPON_EXHAUSTED');
    throw e;
  }

  if (input.saveAddress && customerId) {
    // Best effort: a failed save must not lose the order.
    await deps.saveAddress(shop.id, customerId, { ...input.address, phone }).catch(() => undefined);
  }

  const base = {
    orderId: placed.orderId,
    orderNumber: placed.orderNumber,
    total: totals.total,
    paymentMethod: input.paymentMethod,
    guestToken,
  };

  if (input.paymentMethod === 'cod') {
    await deps.notifyOrderPlaced(shop.id, placed.orderId);
    return { status: 200, body: base };
  }

  // Online: create the Razorpay order for the exact server total.
  try {
    const rzp = await deps.createRazorpayOrder({
      keyId,
      keySecret: keySecret!,
      amount: totals.total,
      receipt: `${shop.slug}-${placed.orderNumber}`.slice(0, 40),
      notes: { order_id: placed.orderId, shop: shop.slug },
    });
    await deps.recordPayment({ shopId: shop.id, orderId: placed.orderId, razorpayOrderId: rzp.id, amount: totals.total });
    return {
      status: 200,
      body: {
        ...base,
        razorpay: {
          keyId,
          orderId: rzp.id,
          amount: totals.total,
          currency: 'INR',
          name: cfg.name?.[input.language] ?? cfg.name?.['en'] ?? shop.slug,
          prefill: { name: input.address.fullName, contact: phone, email: email ?? '' },
        },
      },
    };
  } catch (e) {
    // No way to pay → give the stock back now instead of after the payment window.
    await deps.cancelUnpaid(placed.orderId, 'Online payment could not be started').catch(() => undefined);
    console.error('create-order: razorpay order failed:', (e as Error).message);
    return fail(502, 'PAYMENT_UNAVAILABLE');
  }
}
