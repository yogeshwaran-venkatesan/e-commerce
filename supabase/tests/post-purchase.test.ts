/**
 * Post-purchase (migration 20261207000100_post_purchase.sql): customer cancellation until shipped,
 * returns within the shop's window (request → approve/reject → received + restock → refund),
 * policy pages (owner writes, public reads only published), back-in-stock alerts.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from './harness';

const OWNER = '00000000-0000-4000-8000-0000000d0001';
const STAFF = '00000000-0000-4000-8000-0000000d0002';
const ALICE = '00000000-0000-4000-8000-0000000d0003';
const BOB = '00000000-0000-4000-8000-0000000d0004';

let db: TestDb;
let shop: string;
let variant: string;
let product: string;
let alice: string;

const stock = async () => (await db.asOwner<{ quantity: number }>(`select quantity from public.inventory where variant_id = $1`, [variant]))[0].quantity;

async function placeOrder(qty = 2, paid = false): Promise<string> {
  const input = {
    shop_id: shop,
    customer_id: alice,
    payment_method: paid ? 'razorpay' : 'cod',
    items: [{ variant_id: variant, product_id: product, name: { en: 'Kurta' }, sku: 'X', options: {}, unit_price: 50000, quantity: qty }],
    subtotal: 50000 * qty,
    discount: 0,
    shipping_fee: 0,
    total: 50000 * qty,
    coupon_id: null,
    coupon_code: null,
    shipping_option_id: 'standard',
    shipping_address: { fullName: 'Alice', pincode: '600001' },
    contact: { phone: '+919876543210' },
    notes: null,
    delivery_slot: null,
    guest_token_hash: null,
  };
  const [{ r }] = await db.asServiceRole<{ r: { order_id: string } }>(`select public.place_order($1::jsonb) as r`, [JSON.stringify(input)]);
  if (paid) await db.asOwner(`update public.orders set payment_status = 'paid', status = 'new' where id = $1`, [r.order_id]);
  return r.order_id;
}
const setStatus = (order: string, status: string) =>
  db.asUser(STAFF, `select public.admin_update_order_status($1, $2)`, [order, status]);
const cancel = (user: string, order: string) =>
  db.asUser<{ status: string; refund_due: boolean }>(user, `select (o).status, (o).refund_due from (select public.customer_cancel_order($1, 'changed my mind') as o) x`, [order]).then((r) => r[0]);
const itemsOf = (order: string) => db.asOwner<{ id: string; quantity: number }>(`select id, quantity from public.order_items where order_id = $1`, [order]);
const requestReturn = (user: string, order: string, items: unknown, reason = 'damaged') =>
  db
    .asUser<{ id: string; status: string; refund_amount: number }>(
      user,
      `select (r).id, (r).status, (r).refund_amount from (select public.customer_request_return($1, $2::jsonb, $3, 'torn') as r) x`,
      [order, JSON.stringify(items), reason],
    )
    .then((r) => r[0]);
const setReturnDays = (days: number | null) =>
  db.asOwner(
    days === null
      ? `update public.shops set config = config - 'returns' where id = $1`
      : `update public.shops set config = jsonb_set(config, '{returns}', jsonb_build_object('windowDays', ${days})) where id = $1`,
    [shop],
  );

beforeAll(async () => {
  db = await createTestDb();
  for (const [id, email] of [
    [OWNER, 'owner@example.com'],
    [STAFF, 'staff@example.com'],
    [ALICE, 'alice@example.com'],
    [BOB, 'bob@example.com'],
  ]) {
    await db.createUser(id, { email });
  }
  await db.asOwner(`select public.grant_shop_admin('kaveri-silks', 'owner@example.com', 'owner')`);
  await db.asOwner(`select public.grant_shop_admin('kaveri-silks', 'staff@example.com', 'staff')`);
  [{ id: shop }] = await db.asOwner<{ id: string }>(`select id from public.shops where slug = 'kaveri-silks'`);
  [{ id: variant, product_id: product }] = await db.asOwner<{ id: string; product_id: string }>(
    `select id, product_id from public.product_variants where sku = 'KS-MCK-WHT-M'`,
  );
  [{ id: alice }] = await db.asUser<{ id: string }>(ALICE, `select id from public.ensure_customer('kaveri-silks')`);
  await db.asUser(BOB, `select id from public.ensure_customer('kaveri-silks')`);
  await db.asOwner(`update public.inventory set quantity = 50 where variant_id = $1`, [variant]);
}, 120_000);

describe('customer cancellation', () => {
  it('works while new or packing, gives stock back, and flags a refund for paid orders', async () => {
    const before = await stock();
    const o1 = await placeOrder(2);
    expect(await stock()).toBe(before - 2);
    expect(await cancel(ALICE, o1)).toMatchObject({ status: 'cancelled', refund_due: false });
    expect(await stock()).toBe(before);

    const o2 = await placeOrder(1, true);
    await setStatus(o2, 'packing');
    expect(await cancel(ALICE, o2)).toMatchObject({ status: 'cancelled', refund_due: true });
    const [h] = await db.asOwner<{ note: string; changed_by: string }>(
      `select note, changed_by from public.order_status_history where order_id = $1 and status = 'cancelled'`,
      [o2],
    );
    expect(h).toMatchObject({ note: 'Cancelled by the customer: changed my mind', changed_by: ALICE });
  });

  it('is refused once shipped, and for other people', async () => {
    const o = await placeOrder(1);
    await expect(cancel(BOB, o)).rejects.toThrow(/order not found/);
    await expect(db.asAnon(`select public.customer_cancel_order($1)`, [o])).rejects.toThrow(/permission denied/);
    await setStatus(o, 'packing');
    await setStatus(o, 'shipped');
    await expect(cancel(ALICE, o)).rejects.toThrow(/NOT_CANCELLABLE/);
  });
});

describe('returns', () => {
  let delivered: string;
  beforeAll(async () => {
    delivered = await placeOrder(3);
    for (const s of ['packing', 'shipped', 'delivered']) await setStatus(delivered, s);
  });

  it('are refused when the shop accepts no returns or the order is not delivered', async () => {
    await setReturnDays(null);
    const [it] = await itemsOf(delivered);
    await expect(requestReturn(ALICE, delivered, [{ order_item_id: it.id, quantity: 1 }])).rejects.toThrow(/RETURNS_NOT_ACCEPTED/);
    await setReturnDays(7);
    const open = await placeOrder(1);
    const [oi] = await itemsOf(open);
    await expect(requestReturn(ALICE, open, [{ order_item_id: oi.id, quantity: 1 }])).rejects.toThrow(/NOT_DELIVERED/);
  });

  it('are refused after the window and for too many items or other people', async () => {
    const [it] = await itemsOf(delivered);
    await expect(requestReturn(ALICE, delivered, [{ order_item_id: it.id, quantity: 4 }])).rejects.toThrow(/INVALID_INPUT/);
    await expect(requestReturn(BOB, delivered, [{ order_item_id: it.id, quantity: 1 }])).rejects.toThrow(/order not found/);
    await db.asOwner(`update public.order_status_history set created_at = now() - interval '8 days' where order_id = $1 and status = 'delivered'`, [delivered]);
    await expect(requestReturn(ALICE, delivered, [{ order_item_id: it.id, quantity: 1 }])).rejects.toThrow(/RETURN_WINDOW_CLOSED/);
    await db.asOwner(`update public.order_status_history set created_at = now() - interval '2 days' where order_id = $1 and status = 'delivered'`, [delivered]);
  });

  it('request → approve → received with restock → refund recorded; one open request at a time', async () => {
    const [it] = await itemsOf(delivered);
    const r = await requestReturn(ALICE, delivered, [{ order_item_id: it.id, quantity: 2 }]);
    expect(r).toMatchObject({ status: 'requested', refund_amount: 100000 });
    await expect(requestReturn(ALICE, delivered, [{ order_item_id: it.id, quantity: 1 }])).rejects.toThrow(/RETURN_ALREADY_OPEN/);

    // Customers cannot decide their own return.
    await expect(db.asUser(ALICE, `select public.admin_update_return($1, 'approved')`, [r.id])).rejects.toThrow(/return not found/);
    await expect(db.asUser(STAFF, `select public.admin_update_return($1, 'received')`, [r.id])).rejects.toThrow(/invalid return change/);
    await db.asUser(STAFF, `select public.admin_update_return($1, 'approved', 'ok', false, 90000)`, [r.id]);
    const before = await stock();
    await db.asUser(STAFF, `select public.admin_update_return($1, 'received', null, true)`, [r.id]);
    expect(await stock()).toBe(before + 2);

    await expect(db.asUser(OWNER, `select public.record_return_refund($1, 'manual')`, [r.id])).rejects.toThrow(/permission denied/);
    await db.asServiceRole(`select public.record_return_refund($1, 'manual')`, [r.id]);
    const [row] = await db.asUser<{ status: string; refund_amount: number; restocked: boolean }>(
      ALICE,
      `select status, refund_amount, restocked from public.return_requests where id = $1`,
      [r.id],
    );
    expect(row).toMatchObject({ status: 'refunded', refund_amount: 90000, restocked: true });
    expect(await db.asUser(BOB, `select id from public.return_requests`)).toEqual([]);

    // The remaining 1 item can still be returned; 2 more cannot.
    await expect(requestReturn(ALICE, delivered, [{ order_item_id: it.id, quantity: 2 }])).rejects.toThrow(/INVALID_INPUT/);
    const r2 = await requestReturn(ALICE, delivered, [{ order_item_id: it.id, quantity: 1 }], 'quality');
    await db.asUser(OWNER, `select public.admin_update_return($1, 'rejected', 'worn')`, [r2.id]);
  });
});

describe('policy pages', () => {
  it('owner writes; the public sees only published pages; staff and customers cannot write', async () => {
    const page = [shop, 'refund', JSON.stringify({ en: 'Refunds' }), JSON.stringify({ en: '## Returns\nWithin 7 days.' })];
    await expect(db.asUser(STAFF, `insert into public.shop_pages (shop_id, slug, title, body) values ($1, $2, $3, $4)`, page)).rejects.toThrow(/row-level security/);
    await db.asUser(OWNER, `insert into public.shop_pages (shop_id, slug, title, body) values ($1, $2, $3, $4)`, page);
    expect(await db.asAnon(`select slug from public.shop_pages where shop_id = $1`, [shop])).toEqual([]);
    expect(await db.asUser(STAFF, `select slug from public.shop_pages where shop_id = $1`, [shop])).toEqual([{ slug: 'refund' }]);
    await db.asUser(OWNER, `update public.shop_pages set is_published = true where shop_id = $1 and slug = 'refund'`, [shop]);
    expect(await db.asAnon(`select slug from public.shop_pages where shop_id = $1`, [shop])).toEqual([{ slug: 'refund' }]);
    await expect(
      db.asUser(OWNER, `insert into public.shop_pages (shop_id, slug, title, body) values ($1, 'blog', $2, $3)`, [shop, page[2], page[3]]),
    ).rejects.toThrow(/check constraint/);
  });
});

describe('back-in-stock alerts', () => {
  it('customers subscribe for themselves; due alerts appear once stock is back (service role only)', async () => {
    await db.asOwner(`update public.inventory set quantity = 0 where variant_id = $1`, [variant]);
    await db.asUser(ALICE, `insert into public.stock_alerts (shop_id, variant_id, customer_id) values ($1, $2, $3)`, [shop, variant, alice]);
    await expect(
      db.asUser(BOB, `insert into public.stock_alerts (shop_id, variant_id, customer_id) values ($1, $2, $3)`, [shop, variant, alice]),
    ).rejects.toThrow(/row-level security/);
    expect(await db.asServiceRole(`select id from public.due_stock_alerts($1)`, [shop])).toEqual([]);
    await db.asOwner(`update public.inventory set quantity = 4 where variant_id = $1`, [variant]);
    const due = await db.asServiceRole<{ email: string }>(`select email from public.due_stock_alerts($1)`, [shop]);
    expect(due).toHaveLength(1);
    await expect(db.asUser(ALICE, `select * from public.due_stock_alerts($1)`, [shop])).rejects.toThrow(/permission denied/);
    expect(await db.asUser(BOB, `select id from public.stock_alerts`)).toEqual([]);
  });
});
