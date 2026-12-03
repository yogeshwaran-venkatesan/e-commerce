import { describe, expect, it, vi } from 'vitest';
import { couponUsable, handleCreateOrder, parseCreateOrderInput, type CreateOrderDeps, type ShopRecord, type VariantRecord } from './checkout.ts';
import { handleRazorpayWebhook, handleVerifyPayment, hmacSha256Hex, safeEqual, sha256Hex, verifyPaymentSignature } from './razorpay.ts';
import { buildOutbox, formatRupees, renderEmail, statusText, whatsappParams, whatsappTemplateKey, type NotifyOrder, type NotifyShop } from './notify.ts';
import { handleOrderLookup } from './order-lookup.ts';
import { parseOrderTemplates } from './whatsapp.ts';

const V1 = '11111111-1111-4111-8111-111111111111';
const V2 = '22222222-2222-4222-8222-222222222222';
const NOW = new Date('2026-12-04T04:00:00Z'); // 09:30 IST

const shop = (over: Partial<ShopRecord['config']> = {}): ShopRecord => ({
  id: 'shop-1',
  slug: 'greenbasket',
  status: 'active',
  config: {
    name: { en: 'GreenBasket' },
    auth: { guestCheckout: true },
    payments: { razorpay: { keyId: 'rzp_test_ABCDEFGH12', mode: 'test' }, cod: { enabled: true, maxOrderValue: 1_000_000 } },
    shipping: {
      freeShippingThreshold: 59_900,
      serviceablePincodes: ['600'],
      options: [
        { id: 'standard', fee: 4_000, freeAboveThreshold: true },
        { id: 'slot', fee: 3_000, freeAboveThreshold: false, slots: true },
      ],
    },
    ...over,
  },
});

const variant = (over: Partial<VariantRecord> = {}): VariantRecord => ({
  variantId: V1,
  productId: 'p-1',
  sku: 'GB-APL-1KG',
  options: { weight: '1 kg' },
  variantPrice: null,
  productPrice: 18_900,
  productName: { en: 'Shimla Apples' },
  active: true,
  stock: 10,
  ...over,
});

const body = (over: Record<string, unknown> = {}) => ({
  shop: 'greenbasket',
  items: [{ variantId: V1, quantity: 2 }],
  shippingOptionId: 'standard',
  address: { fullName: 'Asha', phone: '98765 43210', line1: '12 Gandhi Road', line2: '', landmark: '', city: 'Chennai', state: 'Tamil Nadu', pincode: '600017' },
  paymentMethod: 'cod',
  ...over,
});

function deps(over: Partial<CreateOrderDeps> = {}) {
  const placed: Record<string, unknown>[] = [];
  const d: CreateOrderDeps = {
    getShop: async () => shop(),
    getCustomerId: async () => 'cust-1',
    countRecentAttempts: async () => 0,
    recordAttempt: async () => undefined,
    expireUnpaid: async () => undefined,
    getVariants: async () => [variant()],
    getCoupon: async () => null,
    placeOrder: async (p) => {
      placed.push(p);
      return { orderId: 'order-1', orderNumber: '1001', status: p['payment_method'] === 'cod' ? 'new' : 'pending_payment' };
    },
    getRazorpaySecret: async () => 'secret',
    createRazorpayOrder: async () => ({ id: 'order_RZP123456' }),
    recordPayment: async () => undefined,
    cancelUnpaid: async () => undefined,
    saveAddress: async () => undefined,
    notifyOrderPlaced: vi.fn(async () => undefined),
    randomToken: () => 'a'.repeat(64),
    sha256Hex,
    now: () => NOW,
    ...over,
  };
  return { d, placed };
}

const guest = { userId: null, email: null, ip: '1.2.3.4' };
const member = { userId: 'user-1', email: 'asha@example.com', ip: '1.2.3.4' };

describe('parseCreateOrderInput', () => {
  it('accepts a valid body and merges duplicate lines', () => {
    const p = parseCreateOrderInput(body({ items: [{ variantId: V1, quantity: 2 }, { variantId: V1.toUpperCase(), quantity: 3 }] }));
    expect(p?.items).toEqual([{ variantId: V1, quantity: 5 }]);
    expect(p?.language).toBe('en');
  });
  it('rejects bad shapes', () => {
    expect(parseCreateOrderInput(null)).toBeNull();
    expect(parseCreateOrderInput(body({ items: [] }))).toBeNull();
    expect(parseCreateOrderInput(body({ items: [{ variantId: 'nope', quantity: 1 }] }))).toBeNull();
    expect(parseCreateOrderInput(body({ items: [{ variantId: V1, quantity: 0 }] }))).toBeNull();
    expect(parseCreateOrderInput(body({ items: [{ variantId: V1, quantity: 1.5 }] }))).toBeNull();
    expect(parseCreateOrderInput(body({ paymentMethod: 'cash' }))).toBeNull();
    expect(parseCreateOrderInput(body({ couponCode: 'bad code!' }))).toBeNull();
    expect(parseCreateOrderInput(body({ address: { ...body().address, line1: 'x'.repeat(201) } }))).toBeNull();
    expect(parseCreateOrderInput(body({ expectedTotal: -1 }))).toBeNull();
    expect(parseCreateOrderInput(body({ shop: '../etc' }))).toBeNull();
  });
  it('strips control characters from address fields', () => {
    const p = parseCreateOrderInput(body({ address: { ...body().address, line1: '12\u0000 Gandhi\nRoad' } }));
    expect(p?.address.line1).toBe('12  Gandhi Road');
  });
});

describe('handleCreateOrder', () => {
  it('places a COD order with server-computed totals and notifies', async () => {
    const { d, placed } = deps();
    const r = await handleCreateOrder(body(), member, d);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ orderId: 'order-1', orderNumber: '1001', paymentMethod: 'cod', guestToken: null, total: 41_800 });
    // 2 × ₹189 = ₹378, below the ₹599 free-delivery threshold → ₹40 delivery
    expect(placed[0]).toMatchObject({ subtotal: 37_800, shipping_fee: 4_000, total: 41_800, customer_id: 'cust-1' });
    expect(d.notifyOrderPlaced).toHaveBeenCalledWith('shop-1', 'order-1');
  });

  it('ignores any price the browser might send', async () => {
    const { d, placed } = deps();
    await handleCreateOrder(body({ items: [{ variantId: V1, quantity: 1, unitPrice: 1 }], total: 1, subtotal: 1 }), member, d);
    expect(placed[0]['subtotal']).toBe(18_900);
  });

  it('reports PRICE_CHANGED when the shown total differs', async () => {
    const { d, placed } = deps();
    const r = await handleCreateOrder(body({ expectedTotal: 100 }), member, d);
    expect(r).toMatchObject({ status: 409, body: { error: 'PRICE_CHANGED' } });
    expect(placed).toHaveLength(0);
  });

  it('guests: allowed only when the shop allows guest checkout, and get a token', async () => {
    const ok = await handleCreateOrder(body(), guest, deps().d);
    expect(ok.status).toBe(200);
    expect(ok.body['guestToken']).toBe('a'.repeat(64));
    const { d, placed } = deps({ getShop: async () => shop({ auth: { guestCheckout: false } }) });
    expect((await handleCreateOrder(body(), guest, d)).body['error']).toBe('SIGN_IN_REQUIRED');
    expect(placed).toHaveLength(0);
  });

  it('stores only the hash of the guest token', async () => {
    const { d, placed } = deps();
    await handleCreateOrder(body(), guest, d);
    expect(placed[0]['guest_token_hash']).toBe(await sha256Hex('a'.repeat(64)));
  });

  it('a signed-in user who is not a customer of this shop must sign in again', async () => {
    const r = await handleCreateOrder(body(), member, deps({ getCustomerId: async () => null }).d);
    expect(r.body['error']).toBe('SIGN_IN_REQUIRED');
  });

  it('preview: totals + payment availability with a half-filled address, no order', async () => {
    const coupon = { id: 'c1', discountType: 'flat' as const, discountValue: 5_000, minOrder: 0, maxDiscount: null, startsAt: null, endsAt: null, usageLimit: null, usedCount: 0, isActive: true };
    const record = vi.fn(async () => undefined);
    const { d, placed } = deps({ getCoupon: async () => coupon, recordAttempt: record });
    const r = await handleCreateOrder(body({ preview: true, couponCode: 'FLAT50', address: { ...body().address, line1: '', phone: '' } }), guest, d);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      preview: true,
      totals: { subtotal: 37_800, discount: 5_000, shippingFee: 4_000, total: 36_800 },
      coupon: { code: 'FLAT50', status: 'applied' },
      payment: { cod: true, codMaxOrderValue: 1_000_000, online: true },
    });
    expect(placed).toHaveLength(0);
    expect(record).toHaveBeenCalledWith('shop-1', '1.2.3.4', 'preview');
  });

  it('preview has its own, looser rate limit', async () => {
    const count = vi.fn(async (_s: string, _ip: string, _sec: number, kind: string) => (kind === 'preview' ? 39 : 99));
    expect((await handleCreateOrder(body({ preview: true }), guest, deps({ countRecentAttempts: count }).d)).status).toBe(200);
    expect((await handleCreateOrder(body(), guest, deps({ countRecentAttempts: count }).d)).status).toBe(429);
  });

  it('rate limits per IP', async () => {
    const r = await handleCreateOrder(body(), guest, deps({ countRecentAttempts: async () => 8 }).d);
    expect(r).toMatchObject({ status: 429, body: { error: 'RATE_LIMITED' } });
  });

  it('validates the address and pincode with the shared rules', async () => {
    const r1 = await handleCreateOrder(body({ address: { ...body().address, pincode: '560001' } }), member, deps().d);
    expect(r1).toMatchObject({ status: 422, body: { error: 'INVALID_ADDRESS', fields: { pincode: 'not_serviceable' } } });
    const r2 = await handleCreateOrder(body({ address: { ...body().address, phone: '12345' } }), member, deps().d);
    expect(r2.body['error']).toBe('INVALID_ADDRESS');
  });

  it('normalises the phone to E.164', async () => {
    const { d, placed } = deps();
    await handleCreateOrder(body(), member, d);
    expect(placed[0]['contact']).toMatchObject({ phone: '+919876543210', email: 'asha@example.com' });
  });

  it('unknown shipping option and missing/invalid slots are refused', async () => {
    expect((await handleCreateOrder(body({ shippingOptionId: 'teleport' }), member, deps().d)).body['error']).toBe('INVALID_SHIPPING');
    expect((await handleCreateOrder(body({ shippingOptionId: 'slot' }), member, deps().d)).body['error']).toBe('INVALID_SLOT');
    expect((await handleCreateOrder(body({ shippingOptionId: 'slot', slotId: '2026-12-04T09:00' }), member, deps().d)).body['error']).toBe('INVALID_SLOT'); // already past
    const { d, placed } = deps();
    const ok = await handleCreateOrder(body({ shippingOptionId: 'slot', slotId: '2026-12-04T12:00' }), member, d);
    expect(ok.status).toBe(200);
    expect(placed[0]['delivery_slot']).toEqual({ date: '2026-12-04', start: '12:00', end: '15:00' });
  });

  it('inactive / unknown products and too little stock are refused before ordering', async () => {
    const off = await handleCreateOrder(body(), member, deps({ getVariants: async () => [variant({ active: false })] }).d);
    expect(off).toMatchObject({ status: 409, body: { error: 'PRODUCT_UNAVAILABLE', variantIds: [V1] } });
    const missing = await handleCreateOrder(body({ items: [{ variantId: V2, quantity: 1 }] }), member, deps().d);
    expect(missing.body['error']).toBe('PRODUCT_UNAVAILABLE');
    const short = await handleCreateOrder(body(), member, deps({ getVariants: async () => [variant({ stock: 1 })] }).d);
    expect(short).toMatchObject({ status: 409, body: { error: 'OUT_OF_STOCK', items: [{ variantId: V1, available: 1 }] } });
  });

  it('maps the transaction refusing stock or coupon', async () => {
    const oos = await handleCreateOrder(body(), member, deps({ placeOrder: async () => { throw new Error(`OUT_OF_STOCK:${V1}`); } }).d);
    expect(oos).toMatchObject({ status: 409, body: { error: 'OUT_OF_STOCK', items: [{ variantId: V1 }] } });
    const cpn = await handleCreateOrder(body(), member, deps({ placeOrder: async () => { throw new Error('COUPON_EXHAUSTED'); } }).d);
    expect(cpn.body['error']).toBe('COUPON_EXHAUSTED');
  });

  it('coupons: invalid, expired, min order, applied', async () => {
    const base = { id: 'c1', discountType: 'percent' as const, discountValue: 10, minOrder: 0, maxDiscount: null, startsAt: null, endsAt: null, usageLimit: null, usedCount: 0, isActive: true };
    expect((await handleCreateOrder(body({ couponCode: 'NOPE' }), member, deps().d)).body['error']).toBe('COUPON_INVALID');
    expect((await handleCreateOrder(body({ couponCode: 'OLD' }), member, deps({ getCoupon: async () => ({ ...base, endsAt: '2026-01-01T00:00:00Z' }) }).d)).body['error']).toBe('COUPON_INVALID');
    expect((await handleCreateOrder(body({ couponCode: 'BIG' }), member, deps({ getCoupon: async () => ({ ...base, minOrder: 1_000_000 }) }).d)).body['error']).toBe('COUPON_MIN_ORDER');
    const { d, placed } = deps({ getCoupon: async () => base });
    expect((await handleCreateOrder(body({ couponCode: 'TEN' }), member, d)).status).toBe(200);
    expect(placed[0]).toMatchObject({ discount: 3_780, coupon_id: 'c1', coupon_code: 'TEN' });
  });

  it('COD: off, or over the cap → COD_UNAVAILABLE', async () => {
    const off = deps({ getShop: async () => shop({ payments: { razorpay: { keyId: '' }, cod: { enabled: false, maxOrderValue: null } } }) });
    expect((await handleCreateOrder(body(), member, off.d)).body['error']).toBe('COD_UNAVAILABLE');
    const cap = deps({ getShop: async () => shop({ payments: { cod: { enabled: true, maxOrderValue: 10_000 } } }) });
    expect((await handleCreateOrder(body(), member, cap.d)).body).toMatchObject({ error: 'COD_UNAVAILABLE', maxOrderValue: 10_000 });
    expect(off.placed).toHaveLength(0);
  });

  it('Razorpay: creates the order for the server total and returns checkout options', async () => {
    const create = vi.fn(async () => ({ id: 'order_RZP123456' }));
    const record = vi.fn(async () => undefined);
    const { d } = deps({ createRazorpayOrder: create, recordPayment: record });
    const r = await handleCreateOrder(body({ paymentMethod: 'razorpay' }), member, d);
    expect(r.status).toBe(200);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ amount: 41_800, keyId: 'rzp_test_ABCDEFGH12', keySecret: 'secret' }));
    expect(record).toHaveBeenCalledWith({ shopId: 'shop-1', orderId: 'order-1', razorpayOrderId: 'order_RZP123456', amount: 41_800 });
    expect(r.body['razorpay']).toMatchObject({ orderId: 'order_RZP123456', amount: 41_800, keyId: 'rzp_test_ABCDEFGH12', prefill: { contact: '+919876543210' } });
    expect(d.notifyOrderPlaced).not.toHaveBeenCalled(); // only after payment
  });

  it('Razorpay not configured → PAYMENT_UNAVAILABLE, nothing ordered', async () => {
    const noKey = deps({ getShop: async () => shop({ payments: { razorpay: { keyId: '' }, cod: { enabled: true, maxOrderValue: null } } }) });
    expect((await handleCreateOrder(body({ paymentMethod: 'razorpay' }), member, noKey.d)).body['error']).toBe('PAYMENT_UNAVAILABLE');
    const noSecret = deps({ getRazorpaySecret: async () => null });
    expect((await handleCreateOrder(body({ paymentMethod: 'razorpay' }), member, noSecret.d)).body['error']).toBe('PAYMENT_UNAVAILABLE');
    expect(noKey.placed).toHaveLength(0);
    expect(noSecret.placed).toHaveLength(0);
  });

  it('Razorpay failure cancels the just-created order (stock back)', async () => {
    const cancel = vi.fn(async () => undefined);
    const { d } = deps({ createRazorpayOrder: async () => { throw new Error('down'); }, cancelUnpaid: cancel });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const r = await handleCreateOrder(body({ paymentMethod: 'razorpay' }), member, d);
    expect(r).toMatchObject({ status: 502, body: { error: 'PAYMENT_UNAVAILABLE' } });
    expect(cancel).toHaveBeenCalledWith('order-1', expect.any(String));
  });

  it('saves the address for customers who ask, never for guests', async () => {
    const save = vi.fn(async () => undefined);
    await handleCreateOrder(body({ saveAddress: true }), member, deps({ saveAddress: save }).d);
    await handleCreateOrder(body({ saveAddress: true }), guest, deps({ saveAddress: save }).d);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('couponUsable respects dates, limits and the active flag', () => {
    const c = { id: 'c', discountType: 'flat' as const, discountValue: 100, minOrder: 0, maxDiscount: null, startsAt: null, endsAt: null, usageLimit: 2, usedCount: 1, isActive: true };
    expect(couponUsable(c, NOW)).toBe(true);
    expect(couponUsable({ ...c, usedCount: 2 }, NOW)).toBe(false);
    expect(couponUsable({ ...c, isActive: false }, NOW)).toBe(false);
    expect(couponUsable({ ...c, startsAt: '2027-01-01T00:00:00Z' }, NOW)).toBe(false);
  });
});

describe('Razorpay signatures', () => {
  it('matches a known HMAC-SHA256 vector', async () => {
    expect(await hmacSha256Hex('key', 'The quick brown fox jumps over the lazy dog')).toBe('f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8');
  });
  it('verifies order|payment signatures and compares in constant time', async () => {
    const sig = await hmacSha256Hex('s3cret', 'order_ABC123|pay_XYZ789');
    expect(await verifyPaymentSignature('order_ABC123', 'pay_XYZ789', sig, 's3cret')).toBe(true);
    expect(await verifyPaymentSignature('order_ABC123', 'pay_XYZ789', sig, 'other')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });
});

describe('handleVerifyPayment', () => {
  const orderId = '33333333-3333-4333-8333-333333333333';
  const vdeps = (over = {}) => ({
    getPayment: async () => ({ shopId: 'shop-1', orderId, amount: 41_800 }),
    getRazorpaySecret: async () => 's3cret',
    markPaid: vi.fn(async () => ({ order_id: orderId, newly_paid: true, status: 'new', refund_needed: false })),
    notifyOrderPlaced: vi.fn(async () => undefined),
    ...over,
  });

  it('marks paid with the DB amount and notifies once', async () => {
    const d = vdeps();
    const sig = await hmacSha256Hex('s3cret', 'order_ABC123|pay_XYZ789');
    const r = await handleVerifyPayment({ orderId, razorpayOrderId: 'order_ABC123', razorpayPaymentId: 'pay_XYZ789', razorpaySignature: sig }, d);
    expect(r).toMatchObject({ status: 200, body: { ok: true, status: 'new' } });
    expect(d.markPaid).toHaveBeenCalledWith('order_ABC123', 'pay_XYZ789', 41_800, null, expect.anything());
    expect(d.notifyOrderPlaced).toHaveBeenCalledTimes(1);
  });

  it('rejects a forged signature or a payment of another order', async () => {
    const d = vdeps();
    const bad = await handleVerifyPayment({ orderId, razorpayOrderId: 'order_ABC123', razorpayPaymentId: 'pay_XYZ789', razorpaySignature: 'f'.repeat(64) }, d);
    expect(bad).toMatchObject({ status: 400, body: { error: 'INVALID_SIGNATURE' } });
    const sig = await hmacSha256Hex('s3cret', 'order_ABC123|pay_XYZ789');
    const other = await handleVerifyPayment(
      { orderId: '44444444-4444-4444-8444-444444444444', razorpayOrderId: 'order_ABC123', razorpayPaymentId: 'pay_XYZ789', razorpaySignature: sig },
      d,
    );
    expect(other.body['error']).toBe('INVALID_SIGNATURE');
    expect(d.markPaid).not.toHaveBeenCalled();
  });

  it('does not notify again for an already-paid order', async () => {
    const d = vdeps({ markPaid: vi.fn(async () => ({ order_id: orderId, newly_paid: false, status: 'new', refund_needed: false })) });
    const sig = await hmacSha256Hex('s3cret', 'order_ABC123|pay_XYZ789');
    await handleVerifyPayment({ orderId, razorpayOrderId: 'order_ABC123', razorpayPaymentId: 'pay_XYZ789', razorpaySignature: sig }, d);
    expect(d.notifyOrderPlaced).not.toHaveBeenCalled();
  });
});

describe('handleRazorpayWebhook', () => {
  const event = (name: string, extra: Record<string, unknown> = {}) =>
    JSON.stringify({ event: name, payload: { payment: { entity: { id: 'pay_XYZ789', order_id: 'order_ABC123', amount: 41_800, method: 'upi', ...extra } } } });
  const wdeps = (over = {}) => ({
    getShopIdBySlug: async () => 'shop-1',
    getWebhookSecret: async () => 'whsec',
    getPayment: async () => ({ shopId: 'shop-1', orderId: 'o-1', amount: 41_800 }),
    markPaid: vi.fn(async () => ({ order_id: 'o-1', newly_paid: true, status: 'new', refund_needed: false })),
    markFailed: vi.fn(async () => undefined),
    notifyOrderPlaced: vi.fn(async () => undefined),
    ...over,
  });

  it('payment.captured with a valid signature marks paid', async () => {
    const d = wdeps();
    const raw = event('payment.captured');
    const r = await handleRazorpayWebhook('greenbasket', raw, await hmacSha256Hex('whsec', raw), d);
    expect(r.status).toBe(200);
    expect(d.markPaid).toHaveBeenCalledWith('order_ABC123', 'pay_XYZ789', 41_800, 'upi', expect.anything());
    expect(d.notifyOrderPlaced).toHaveBeenCalledWith('shop-1', 'o-1');
  });

  it('rejects a bad signature', async () => {
    const d = wdeps();
    const raw = event('payment.captured');
    expect((await handleRazorpayWebhook('greenbasket', raw, 'f'.repeat(64), d)).status).toBe(401);
    expect(d.markPaid).not.toHaveBeenCalled();
  });

  it('payment.failed records the failure; other shops’ payments are ignored', async () => {
    const d = wdeps();
    const raw = event('payment.failed');
    await handleRazorpayWebhook('greenbasket', raw, await hmacSha256Hex('whsec', raw), d);
    expect(d.markFailed).toHaveBeenCalledWith('order_ABC123', 'pay_XYZ789', expect.anything());
    const foreign = wdeps({ getPayment: async () => ({ shopId: 'shop-2', orderId: 'o-9', amount: 1 }) });
    const raw2 = event('payment.captured');
    const r = await handleRazorpayWebhook('greenbasket', raw2, await hmacSha256Hex('whsec', raw2), foreign);
    expect(r.body['ignored']).toBe(true);
    expect(foreign.markPaid).not.toHaveBeenCalled();
  });

  it('an amount mismatch is logged and acknowledged, not marked paid', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const d = wdeps({ markPaid: vi.fn(async () => { throw new Error('AMOUNT_MISMATCH'); }) });
    const raw = event('payment.captured', { amount: 1 });
    const r = await handleRazorpayWebhook('greenbasket', raw, await hmacSha256Hex('whsec', raw), d);
    expect(r).toMatchObject({ status: 200, body: { ignored: true } });
    expect(d.notifyOrderPlaced).not.toHaveBeenCalled();
  });
});

describe('notifications', () => {
  const order: NotifyOrder = {
    id: 'o-1',
    orderNumber: '1042',
    status: 'new',
    paymentMethod: 'cod',
    total: 41_800,
    contact: { name: 'Asha', phone: '+919876543210', email: 'asha@example.com', language: 'ta' },
    items: [{ name: 'Shimla Apples', quantity: 2, lineTotal: 37_800 }],
    address: '12 Gandhi Road, Chennai, 600017',
  };
  const shopInfo: NotifyShop = { slug: 'greenbasket', name: 'GreenBasket', email: 'orders@greenbasket.example', whatsapp: '919000000012', defaultLanguage: 'en' };

  it('order_placed → customer email + WhatsApp, owner email + WhatsApp', () => {
    const rows = buildOutbox('order_placed', order, shopInfo);
    expect(rows.map((r) => `${r.audience}:${r.channel}:${r.recipient}:${r.payload.lang}`)).toEqual([
      'customer:email:asha@example.com:ta',
      'customer:whatsapp:+919876543210:ta',
      'owner:email:orders@greenbasket.example:en',
      'owner:whatsapp:+919000000012:en',
    ]);
  });

  it('status_changed → customer only; no email when none was given', () => {
    const rows = buildOutbox('status_changed', { ...order, status: 'shipped', contact: { ...order.contact, email: null } }, shopInfo);
    expect(rows.map((r) => `${r.audience}:${r.channel}`)).toEqual(['customer:whatsapp']);
  });

  it('renders the customer email in their language and escapes HTML', () => {
    const [row] = buildOutbox('order_placed', { ...order, items: [{ name: '<b>Apples</b>', quantity: 1, lineTotal: 100 }] }, shopInfo);
    const msg = renderEmail(row, { ...order, items: [{ name: '<b>Apples</b>', quantity: 1, lineTotal: 100 }] }, shopInfo);
    expect(msg.subject).toContain('1042');
    expect(msg.text).toContain('வணக்கம் Asha');
    expect(msg.html).toContain('&lt;b&gt;Apples&lt;/b&gt;');
    expect(msg.html).not.toContain('<b>Apples</b>');
  });

  it('WhatsApp parameters and template keys', () => {
    const rows = buildOutbox('order_placed', order, shopInfo);
    expect(whatsappTemplateKey(rows[1])).toBe('orderPlaced');
    expect(whatsappParams(rows[1], order, shopInfo)).toEqual(['Asha', '1042', formatRupees(41_800), 'GreenBasket']);
    expect(whatsappTemplateKey(rows[3])).toBe('ownerNewOrder');
    const [status] = buildOutbox('status_changed', { ...order, status: 'shipped', contact: { ...order.contact, email: null, language: 'en' } }, shopInfo);
    expect(whatsappParams(status, { ...order, status: 'shipped' }, shopInfo)[2]).toBe('on its way');
    expect(statusText('delivered', 'ml')).toBe('ഡെലിവർ ചെയ്തു');
  });

  it('formats rupees with Indian grouping', () => {
    expect(formatRupees(12_345_600)).toBe('₹1,23,456.00');
  });

  it('parses order templates defensively', () => {
    expect(parseOrderTemplates({ orderTemplates: { orderPlaced: { name: 'order_placed', languages: { en: 'en', ta: 'ta', ml: 'bad code' } }, orderStatus: { name: 'BAD NAME' } } })).toEqual({
      orderPlaced: { name: 'order_placed', languages: { en: 'en', ta: 'ta' } },
    });
    expect(parseOrderTemplates(null)).toEqual({});
  });
});

describe('handleOrderLookup', () => {
  const id = '55555555-5555-4555-8555-555555555555';
  const token = 'b'.repeat(64);
  const ldeps = async (over = {}) => ({
    getOrder: async () => ({ shop_slug: 'greenbasket', guest_token_hash: await sha256Hex(token), order: { id, total: 100 } }),
    sha256Hex,
    ...over,
  });

  it('returns the order for the right token and shop', async () => {
    expect(await handleOrderLookup({ shop: 'greenbasket', orderId: id, token }, await ldeps())).toEqual({ status: 200, body: { order: { id, total: 100 } } });
  });

  it('one 404 for wrong token, other shop, missing order, or member orders', async () => {
    const d = await ldeps();
    expect((await handleOrderLookup({ shop: 'greenbasket', orderId: id, token: 'c'.repeat(64) }, d)).status).toBe(404);
    expect((await handleOrderLookup({ shop: 'maison-noir', orderId: id, token }, d)).status).toBe(404);
    expect((await handleOrderLookup({ shop: 'greenbasket', orderId: id, token }, await ldeps({ getOrder: async () => null }))).status).toBe(404);
    expect(
      (await handleOrderLookup({ shop: 'greenbasket', orderId: id, token }, await ldeps({ getOrder: async () => ({ shop_slug: 'greenbasket', guest_token_hash: null, order: {} }) }))).status,
    ).toBe(404);
    expect((await handleOrderLookup({ shop: 'greenbasket', orderId: 'x', token }, d)).status).toBe(400);
  });
});
