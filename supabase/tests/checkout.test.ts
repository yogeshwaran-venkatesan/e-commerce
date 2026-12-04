/**
 * Checkout database functions (migration 20261204000100_checkout.sql), run against the
 * real migrations + seed: stock locking and decrement, coupon usage limits, order
 * numbering, unpaid-order expiry, idempotent payment marking, admin cancel → restock,
 * delivered COD → paid, and that none of it is callable by shoppers.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from './harness';

const ALICE = '00000000-0000-4000-8000-00000000a11c'; // customer, kaveri-silks
const CAROL = '00000000-0000-4000-8000-0000000ca201'; // admin, kaveri-silks

let db: TestDb;
let shop: string;
let aliceCustomer: string;
let variant: string;
let product: string;
let coupon: string;

const stockOf = async (v: string) =>
  (await db.asOwner<{ quantity: number }>(`select quantity from public.inventory where variant_id = $1`, [v]))[0].quantity;

function orderInput(over: Record<string, unknown> = {}) {
  return {
    shop_id: shop,
    customer_id: aliceCustomer,
    payment_method: 'cod',
    items: [{ variant_id: variant, product_id: product, name: { en: 'Kurta' }, sku: 'KS-MCK-WHT-M', options: {}, unit_price: 100000, quantity: 2 }],
    subtotal: 200000,
    discount: 0,
    shipping_fee: 0,
    total: 200000,
    coupon_id: null,
    coupon_code: null,
    shipping_option_id: 'standard',
    shipping_address: { fullName: 'Alice', pincode: '600001' },
    contact: { phone: '+919876543210' },
    notes: null,
    delivery_slot: null,
    guest_token_hash: null,
    ...over,
  };
}

const place = (input: Record<string, unknown>) =>
  db.asServiceRole<{ r: { order_id: string; order_number: string; status: string } }>(`select public.place_order($1::jsonb) as r`, [JSON.stringify(input)]).then((rows) => rows[0].r);

beforeAll(async () => {
  db = await createTestDb();
  await db.createUser(ALICE, { email: 'alice@example.com' });
  await db.createUser(CAROL, { email: 'carol@example.com' });
  await db.asOwner(`select public.grant_shop_admin('kaveri-silks', 'carol@example.com')`);
  [{ id: shop }] = await db.asOwner<{ id: string }>(`select id from public.shops where slug = 'kaveri-silks'`);
  [{ id: variant, product_id: product }] = await db.asOwner<{ id: string; product_id: string }>(
    `select id, product_id from public.product_variants where sku = 'KS-MCK-WHT-M'`,
  );
  [{ id: aliceCustomer }] = await db.asUser<{ id: string }>(ALICE, `select id from public.ensure_customer('kaveri-silks')`);
  await db.asOwner(`update public.inventory set quantity = 10 where variant_id = $1`, [variant]);
  [{ id: coupon }] = await db.asOwner<{ id: string }>(
    `insert into public.coupons (shop_id, code, discount_type, discount_value, usage_limit) values ($1, 'ONCE10', 'percent', 10, 1) returning id`,
    [shop],
  );
});

describe('place_order', () => {
  it('creates a COD order as "new", numbers it, decrements stock and records history', async () => {
    const r = await place(orderInput());
    expect(r.status).toBe('new');
    expect(Number(r.order_number)).toBeGreaterThanOrEqual(1001);
    expect(await stockOf(variant)).toBe(8);
    const [o] = await db.asOwner<{ payment_method: string; payment_status: string }>(
      `select payment_method, payment_status from public.orders where id = $1`,
      [r.order_id],
    );
    expect(o).toEqual({ payment_method: 'cod', payment_status: 'pending' });
    const items = await db.asOwner<{ line_total: number }>(`select line_total from public.order_items where order_id = $1`, [r.order_id]);
    expect(items).toEqual([{ line_total: 200000 }]);
    const next = await place(orderInput({ items: [{ ...orderInput().items[0], quantity: 1 }], subtotal: 100000, total: 100000 }));
    expect(Number(next.order_number)).toBe(Number(r.order_number) + 1);
    expect(await stockOf(variant)).toBe(7);
  });

  it('refuses more than the stock and changes nothing', async () => {
    const before = await stockOf(variant);
    await expect(place(orderInput({ items: [{ ...orderInput().items[0], quantity: 99 }], subtotal: 9900000, total: 9900000 }))).rejects.toThrow(
      /OUT_OF_STOCK/,
    );
    expect(await stockOf(variant)).toBe(before);
  });

  it('enforces the coupon usage limit', async () => {
    const withCoupon = orderInput({ coupon_id: coupon, coupon_code: 'ONCE10', discount: 20000, total: 180000 });
    await place(withCoupon);
    const stock = await stockOf(variant);
    await expect(place(withCoupon)).rejects.toThrow(/COUPON_EXHAUSTED/);
    expect(await stockOf(variant)).toBe(stock); // rolled back with the failed order
  });

  it('online orders start pending_payment', async () => {
    const r = await place(orderInput({ payment_method: 'razorpay', items: [{ ...orderInput().items[0], quantity: 1 }], subtotal: 100000, total: 100000 }));
    expect(r.status).toBe('pending_payment');
  });

  it('is not callable by shoppers or admins', async () => {
    await expect(db.asUser(ALICE, `select public.place_order($1::jsonb)`, [JSON.stringify(orderInput())])).rejects.toThrow(/permission denied/);
    await expect(db.asAnon(`select public.place_order($1::jsonb)`, [JSON.stringify(orderInput())])).rejects.toThrow(/permission denied/);
    await expect(db.asUser(CAROL, `select public.mark_order_paid('x', 'y', 1)`)).rejects.toThrow(/permission denied/);
    await expect(db.asUser(CAROL, `select public.expire_unpaid_orders($1)`, [shop])).rejects.toThrow(/permission denied/);
  });
});

describe('online payment', () => {
  let orderId: string;

  beforeAll(async () => {
    await db.asOwner(`update public.inventory set quantity = 10 where variant_id = $1`, [variant]);
    const r = await place(orderInput({ payment_method: 'razorpay' }));
    orderId = r.order_id;
    await db.asServiceRole(
      `insert into public.payments (shop_id, order_id, razorpay_order_id, amount) values ($1, $2, 'order_TEST1', 200000)`,
      [shop, orderId],
    );
  });

  it('rejects a wrong amount', async () => {
    await expect(db.asServiceRole(`select public.mark_order_paid('order_TEST1', 'pay_1', 1)`)).rejects.toThrow(/AMOUNT_MISMATCH/);
  });

  it('marks the order paid + new, once (idempotent)', async () => {
    const [{ r }] = await db.asServiceRole<{ r: { newly_paid: boolean; status: string } }>(
      `select public.mark_order_paid('order_TEST1', 'pay_1', 200000, 'upi') as r`,
    );
    expect(r).toMatchObject({ newly_paid: true, status: 'new', refund_needed: false });
    const [{ r: again }] = await db.asServiceRole<{ r: { newly_paid: boolean } }>(`select public.mark_order_paid('order_TEST1', 'pay_1', 200000) as r`);
    expect(again).toMatchObject({ newly_paid: false, refund_needed: false });
    const [{ r: other }] = await db.asServiceRole<{ r: { refund_needed: boolean } }>(`select public.mark_order_paid('order_TEST1', 'pay_2', 200000) as r`);
    expect(other.refund_needed).toBe(true);
    const [o] = await db.asOwner<{ status: string; payment_status: string }>(`select status, payment_status from public.orders where id = $1`, [orderId]);
    expect(o).toEqual({ status: 'new', payment_status: 'paid' });
  });

  it('expires unpaid orders and gives the stock back exactly once', async () => {
    const r = await place(orderInput({ payment_method: 'razorpay', items: [{ ...orderInput().items[0], quantity: 3 }], subtotal: 300000, total: 300000 }));
    const before = await stockOf(variant);
    await db.asOwner(`update public.orders set created_at = now() - interval '2 hours' where id = $1`, [r.order_id]);
    const [{ n }] = await db.asServiceRole<{ n: number }>(`select public.expire_unpaid_orders($1, 30) as n`, [shop]);
    expect(n).toBeGreaterThanOrEqual(1);
    expect(await stockOf(variant)).toBe(before + 3);
    await db.asServiceRole(`select public.cancel_unpaid_order($1)`, [r.order_id]);
    await db.asServiceRole(`select public.release_order_stock($1)`, [r.order_id]);
    expect(await stockOf(variant)).toBe(before + 3);

    // Late payment for the expired order: paid but stays cancelled, flagged for refund.
    await db.asServiceRole(`insert into public.payments (shop_id, order_id, razorpay_order_id, amount) values ($1, $2, 'order_LATE', 300000)`, [shop, r.order_id]);
    const [{ x }] = await db.asServiceRole<{ x: { status: string; refund_needed: boolean } }>(`select public.mark_order_paid('order_LATE', 'pay_L', 300000) as x`);
    expect(x).toMatchObject({ status: 'cancelled', refund_needed: true });
  });
});

describe('admin status changes', () => {
  it('cancelling gives stock back; delivered COD becomes paid', async () => {
    await db.asOwner(`update public.inventory set quantity = 10 where variant_id = $1`, [variant]);
    const cancelMe = await place(orderInput());
    expect(await stockOf(variant)).toBe(8);
    await db.asUser(CAROL, `select public.admin_update_order_status($1, 'cancelled', 'Customer asked')`, [cancelMe.order_id]);
    expect(await stockOf(variant)).toBe(10);

    const deliverMe = await place(orderInput());
    for (const s of ['packing', 'shipped', 'delivered']) {
      await db.asUser(CAROL, `select public.admin_update_order_status($1, $2)`, [deliverMe.order_id, s]);
    }
    const [o] = await db.asOwner<{ status: string; payment_status: string }>(`select status, payment_status from public.orders where id = $1`, [deliverMe.order_id]);
    expect(o).toEqual({ status: 'delivered', payment_status: 'paid' });
  });

  it('shoppers cannot read the outbox, counters or attempts', async () => {
    for (const t of ['shop_order_counters', 'order_attempts']) {
      await expect(db.asUser(ALICE, `select * from public.${t}`)).rejects.toThrow(/permission denied/);
      await expect(db.asUser(CAROL, `select * from public.${t}`)).rejects.toThrow(/permission denied/);
    }
    // The outbox is readable by the shop's admins (admin migration), never by shoppers.
    expect(await db.asUser(ALICE, `select * from public.notifications`)).toHaveLength(0);
    await expect(db.asUser(CAROL, `select * from public.notifications`)).resolves.toBeInstanceOf(Array);
  });
});
