/**
 * Admin database layer (migration 20261205000100_admin.sql), against the real migrations + seed:
 * owner vs staff rights, the one-transaction product editor, tracking on shipping, refund_due
 * and record_refund, GST invoices (bill of supply / CGST+SGST / IGST, numbering), the
 * dashboard, and Storage upload rules.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from './harness';

const OWNER = '00000000-0000-4000-8000-0000000a0001'; // owner, kaveri-silks
const STAFF = '00000000-0000-4000-8000-0000000a0002'; // staff, kaveri-silks
const OTHER = '00000000-0000-4000-8000-0000000a0003'; // owner, thottam-fresh
const ALICE = '00000000-0000-4000-8000-0000000a0004'; // customer, kaveri-silks
const BOB = '00000000-0000-4000-8000-0000000a0005'; // customer, kaveri-silks

let db: TestDb;
let shop: string;
let otherShop: string;
let alice: string;
let variant: string;
let product: string;

const expectDenied = async (p: Promise<unknown>, re: RegExp = /permission|row-level|not allowed|violates/i) =>
  expect(p).rejects.toThrow(re);

async function placeOrder(over: Record<string, unknown> = {}) {
  const input = {
    shop_id: shop,
    customer_id: alice,
    payment_method: 'cod',
    items: [{ variant_id: variant, product_id: product, name: { en: 'Kurta' }, sku: 'KS-MCK-WHT-M', options: {}, unit_price: 118000, quantity: 1 }],
    subtotal: 118000,
    discount: 0,
    shipping_fee: 0,
    total: 118000,
    coupon_id: null,
    coupon_code: null,
    shipping_option_id: 'standard',
    shipping_address: { fullName: 'Alice', phone: '+919876543210', line1: '1 Street', city: 'Chennai', state: 'Tamil Nadu', pincode: '600001' },
    contact: { email: 'alice@example.com' },
    notes: null,
    delivery_slot: null,
    guest_token_hash: null,
    ...over,
  };
  const [{ r }] = await db.asServiceRole<{ r: { order_id: string } }>(`select public.place_order($1::jsonb) as r`, [JSON.stringify(input)]);
  return r.order_id;
}

async function paidOnlineOrder(): Promise<string> {
  const id = await placeOrder({ payment_method: 'razorpay' });
  const rzp = `order_T${Math.random().toString(36).slice(2, 12)}`;
  await db.asServiceRole(`insert into public.payments (shop_id, order_id, razorpay_order_id, amount) values ($1, $2, $3, 118000)`, [shop, id, rzp]);
  await db.asServiceRole(`select public.mark_order_paid($1, $2, 118000)`, [rzp, `pay_${rzp.slice(7)}`]);
  return id;
}

const setStatus = (user: string, id: string, status: string, tracking: unknown = null) =>
  db.asUser(user, `select status, tracking from public.admin_update_order_status($1, $2, null, $3::jsonb)`, [id, status, tracking === null ? null : JSON.stringify(tracking)]);

beforeAll(async () => {
  db = await createTestDb();
  await db.createUser(OWNER, { email: 'owner@example.com' });
  await db.createUser(STAFF, { email: 'staff@example.com' });
  await db.createUser(OTHER, { email: 'other@example.com' });
  await db.createUser(ALICE, { email: 'alice@example.com' });
  await db.createUser(BOB, { email: 'bob@example.com' });
  await db.asOwner(`select public.grant_shop_admin('kaveri-silks', 'owner@example.com', 'owner')`);
  await db.asOwner(`select public.grant_shop_admin('kaveri-silks', 'staff@example.com', 'staff')`);
  await db.asOwner(`select public.grant_shop_admin('thottam-fresh', 'other@example.com', 'owner')`);
  [{ id: shop }] = await db.asOwner<{ id: string }>(`select id from public.shops where slug = 'kaveri-silks'`);
  [{ id: otherShop }] = await db.asOwner<{ id: string }>(`select id from public.shops where slug = 'thottam-fresh'`);
  [{ id: variant, product_id: product }] = await db.asOwner<{ id: string; product_id: string }>(
    `select id, product_id from public.product_variants where sku = 'KS-MCK-WHT-M'`,
  );
  [{ id: alice }] = await db.asUser<{ id: string }>(ALICE, `select id from public.ensure_customer('kaveri-silks')`);
  await db.asUser(BOB, `select id from public.ensure_customer('kaveri-silks')`);
  await db.asOwner(`update public.inventory set quantity = 100 where variant_id = $1`, [variant]);
  await db.asOwner(`update public.products set gst_rate = 18, hsn_code = '6211' where id = $1`, [product]);
}, 120_000);

describe('roles', () => {
  it('reports the caller role', async () => {
    expect((await db.asUser<{ r: string }>(OWNER, `select public.my_admin_role($1) as r`, [shop]))[0].r).toBe('owner');
    expect((await db.asUser<{ r: string }>(STAFF, `select public.my_admin_role($1) as r`, [shop]))[0].r).toBe('staff');
    expect((await db.asUser<{ r: string | null }>(ALICE, `select public.my_admin_role($1) as r`, [shop]))[0].r).toBeNull();
  });

  it('staff can edit categories but not coupons or banners; the owner can', async () => {
    await db.asUser(STAFF, `update public.categories set sort_order = sort_order where shop_id = $1`, [shop]);
    await expectDenied(
      db.asUser(STAFF, `insert into public.coupons (shop_id, code, discount_type, discount_value) values ($1, 'STAFF10', 'percent', 10)`, [shop]),
    );
    await expectDenied(db.asUser(STAFF, `insert into public.banners (shop_id, title) values ($1, '{"en":"x"}')`, [shop]));
    await db.asUser(OWNER, `insert into public.coupons (shop_id, code, discount_type, discount_value) values ($1, 'OWNER10', 'percent', 10)`, [shop]);
    await db.asUser(OWNER, `insert into public.banners (shop_id, title) values ($1, '{"en":"Sale"}')`, [shop]);
  });

  it('staff cannot see private coupons, payments or the rest of the team', async () => {
    const coupons = await db.asUser<{ code: string }>(STAFF, `select code from public.coupons where code = 'OWNER10'`);
    expect(coupons).toHaveLength(0);
    await paidOnlineOrder();
    expect(await db.asUser(STAFF, `select id from public.payments where shop_id = $1`, [shop])).toHaveLength(0);
    expect((await db.asUser(OWNER, `select id from public.payments where shop_id = $1`, [shop])).length).toBeGreaterThan(0);
    expect(await db.asUser(STAFF, `select user_id from public.admin_users where shop_id = $1`, [shop])).toHaveLength(1);
    expect(await db.asUser(OWNER, `select user_id from public.admin_users where shop_id = $1`, [shop])).toHaveLength(2);
  });

  it('team and e-mail lookup are service-role only', async () => {
    await expectDenied(db.asUser(OWNER, `select * from public.shop_team($1)`, [shop]), /permission/);
    await expectDenied(db.asUser(OWNER, `select public.find_auth_user_by_email('alice@example.com')`), /permission/);
    const team = await db.asServiceRole<{ email: string; role: string }>(`select email, role from public.shop_team($1)`, [shop]);
    expect(team.map((t) => t.role)).toEqual(['owner', 'staff']);
    const [{ id }] = await db.asServiceRole<{ id: string }>(`select public.find_auth_user_by_email(' ALICE@example.com ') as id`);
    expect(id).toBe(ALICE);
  });
});

describe('admin_save_product', () => {
  const base = () => ({
    shop_id: shop,
    category_id: null,
    slug: 'test-saree',
    name: { en: 'Test Saree', ta: 'சோதனை' },
    description: { en: 'A saree' },
    price: 250000,
    compare_at_price: 300000,
    hsn_code: '5007',
    gst_rate: 5,
    is_active: true,
    variants: [
      { sku: 'TS-RED', options: { colour: 'Red' }, price: null, is_active: true, quantity: 4, low_stock_threshold: 2 },
      { sku: 'TS-BLUE', options: { colour: 'Blue' }, price: 260000, is_active: true, quantity: 0, low_stock_threshold: 2 },
    ],
    images: [{ url: 'https://images.example.com/a.webp', alt: { en: 'front' } }, { url: '/shops/x/b.webp', alt: null }],
  });
  let id: string;

  it('creates product, variants, stock and images together (staff allowed)', async () => {
    [{ id }] = await db.asUser<{ id: string }>(STAFF, `select public.admin_save_product($1::jsonb) as id`, [JSON.stringify(base())]);
    const vars = await db.asOwner<{ sku: string; quantity: number }>(
      `select v.sku, i.quantity from public.product_variants v join public.inventory i on i.variant_id = v.id where v.product_id = $1 order by v.sort_order`,
      [id],
    );
    expect(vars).toEqual([{ sku: 'TS-RED', quantity: 4 }, { sku: 'TS-BLUE', quantity: 0 }]);
    const imgs = await db.asOwner<{ url: string }>(`select url from public.product_images where product_id = $1 order by sort_order`, [id]);
    expect(imgs.map((i) => i.url)).toEqual(['https://images.example.com/a.webp', '/shops/x/b.webp']);
  });

  it('updates in place, removes missing variants and replaces images', async () => {
    const [red] = await db.asOwner<{ id: string }>(`select id from public.product_variants where sku = 'TS-RED'`);
    const input = { ...base(), id, name: { en: 'Renamed' }, variants: [{ id: red.id, sku: 'TS-RED', options: { colour: 'Red' }, quantity: 9 }], images: [] };
    await db.asUser(OWNER, `select public.admin_save_product($1::jsonb)`, [JSON.stringify(input)]);
    const [p] = await db.asOwner<{ name: { en: string } }>(`select name from public.products where id = $1`, [id]);
    expect(p.name.en).toBe('Renamed');
    expect(await db.asOwner(`select 1 from public.product_variants where sku = 'TS-BLUE'`)).toHaveLength(0);
    const [{ quantity }] = await db.asOwner<{ quantity: number }>(`select quantity from public.inventory where variant_id = $1`, [red.id]);
    expect(quantity).toBe(9);
    expect(await db.asOwner(`select 1 from public.product_images where product_id = $1`, [id])).toHaveLength(0);
  });

  it('rejects duplicate slugs and SKUs, bad input and empty variant lists', async () => {
    await expect(db.asUser(OWNER, `select public.admin_save_product($1::jsonb)`, [JSON.stringify(base())])).rejects.toThrow(/SLUG_TAKEN/);
    await expect(
      db.asUser(OWNER, `select public.admin_save_product($1::jsonb)`, [JSON.stringify({ ...base(), slug: 'another', variants: [{ sku: 'KS-MCK-WHT-M', quantity: 1 }] })]),
    ).rejects.toThrow(/SKU_TAKEN/);
    await expect(
      db.asUser(OWNER, `select public.admin_save_product($1::jsonb)`, [JSON.stringify({ ...base(), slug: 'Bad Slug!' })]),
    ).rejects.toThrow(/INVALID_INPUT/);
    await expect(
      db.asUser(OWNER, `select public.admin_save_product($1::jsonb)`, [JSON.stringify({ ...base(), slug: 'x-y', gst_rate: 7 })]),
    ).rejects.toThrow(/INVALID_INPUT/);
    await expect(
      db.asUser(OWNER, `select public.admin_save_product($1::jsonb)`, [JSON.stringify({ ...base(), slug: 'x-z', variants: [{ sku: 'XZ-1', quantity: 1 }], images: [{ url: 'javascript:alert(1)' }] })]),
    ).rejects.toThrow(/INVALID_INPUT/);
    await expect(db.asUser(OWNER, `select public.admin_save_product($1::jsonb)`, [JSON.stringify({ ...base(), slug: 'x-w', variants: [] })])).rejects.toThrow(
      /NO_VARIANTS/,
    );
  });

  it('is refused for customers and for admins of another shop', async () => {
    await expectDenied(db.asUser(ALICE, `select public.admin_save_product($1::jsonb)`, [JSON.stringify({ ...base(), slug: 'alice-x' })]));
    await expectDenied(db.asUser(OTHER, `select public.admin_save_product($1::jsonb)`, [JSON.stringify({ ...base(), slug: 'other-x' })]));
    // Editing a product of shop A while claiming shop B's id:
    await expectDenied(
      db.asUser(OTHER, `select public.admin_save_product($1::jsonb)`, [JSON.stringify({ ...base(), id, shop_id: otherShop, slug: 'steal' })]),
    );
  });
});

describe('orders: tracking, tax snapshot, refunds', () => {
  it('copies HSN and GST rate onto order items', async () => {
    const id = await placeOrder();
    const [item] = await db.asOwner<{ hsn_code: string; gst_rate: string }>(`select hsn_code, gst_rate from public.order_items where order_id = $1`, [id]);
    expect(item.hsn_code).toBe('6211');
    expect(Number(item.gst_rate)).toBe(18);
  });

  it('stores tracking when shipping and rejects unsafe links', async () => {
    const id = await placeOrder();
    await setStatus(STAFF, id, 'packing');
    await expect(setStatus(STAFF, id, 'shipped', { courier: 'DTDC', url: 'javascript:alert(1)' })).rejects.toThrow(/invalid tracking/);
    const [row] = await setStatus(STAFF, id, 'shipped', { courier: ' DTDC ', number: 'D123', url: 'https://track.example.com/D123', extra: 'x' });
    expect(row['tracking']).toEqual({ courier: 'DTDC', number: 'D123', url: 'https://track.example.com/D123' });
  });

  it('cancelling a paid online order flags a refund; only the service role records it, once', async () => {
    const id = await paidOnlineOrder();
    await setStatus(OWNER, id, 'cancelled');
    const [o] = await db.asOwner<{ refund_due: boolean }>(`select refund_due from public.orders where id = $1`, [id]);
    expect(o.refund_due).toBe(true);
    await expectDenied(db.asUser(OWNER, `select public.record_refund($1, 'manual')`, [id]), /permission/);
    const [{ r }] = await db.asServiceRole<{ r: { newly_refunded: boolean } }>(`select public.record_refund($1, 'razorpay', 'rfnd_ABC123', null, $2) as r`, [id, OWNER]);
    expect(r.newly_refunded).toBe(true);
    const [after] = await db.asOwner<{ status: string; payment_status: string; refund_due: boolean }>(
      `select status, payment_status, refund_due from public.orders where id = $1`,
      [id],
    );
    expect(after).toEqual({ status: 'refunded', payment_status: 'refunded', refund_due: false });
    const [pay] = await db.asOwner<{ status: string; refund_id: string }>(`select status, refund_id from public.payments where order_id = $1`, [id]);
    expect(pay).toEqual({ status: 'refunded', refund_id: 'rfnd_ABC123' });
    const [{ r: again }] = await db.asServiceRole<{ r: { newly_refunded: boolean } }>(`select public.record_refund($1, 'manual') as r`, [id]);
    expect(again.newly_refunded).toBe(false);
  });

  it('refuses refunds for orders that are not cancelled-and-paid', async () => {
    const cod = await placeOrder();
    await expect(db.asServiceRole(`select public.record_refund($1, 'manual')`, [cod])).rejects.toThrow(/NOT_REFUNDABLE/);
    const paid = await paidOnlineOrder();
    await expect(db.asServiceRole(`select public.record_refund($1, 'manual')`, [paid])).rejects.toThrow(/NOT_REFUNDABLE/);
  });
});

describe('invoices', () => {
  const issue = (user: string, id: string) =>
    db.asUser<{ invoice_number: string; kind: string; lines: Array<Record<string, number>>; totals: Record<string, unknown> }>(
      user,
      `select invoice_number, kind, lines, totals from public.issue_invoice($1)`,
      [id],
    );

  it('without a GSTIN issues a bill of supply with no tax lines', async () => {
    const id = await placeOrder();
    const [inv] = await issue(STAFF, id);
    expect(inv.kind).toBe('bill_of_supply');
    expect(inv.invoice_number).toMatch(/^\d{4}-\d{2}\/00001$/);
    expect(inv.totals['cgst']).toBe(0);
    expect(inv.totals['igst']).toBe(0);
    expect(inv.lines[0]['taxable']).toBe(118000);
  });

  it('with a GSTIN in the same state splits CGST + SGST, numbers run on, and re-issuing returns the same invoice', async () => {
    await db.asOwner(
      `update public.shops set config = config || '{"business":{"legalName":"Kaveri Silks Pvt Ltd","gstin":"33ABCDE1234F1Z5","address":"1 Silk St, Kanchipuram","state":"Tamil Nadu"}}'::jsonb where id = $1`,
      [shop],
    );
    const id = await placeOrder({ discount: 18000, total: 100000, shipping_fee: 0 });
    const [inv] = await issue(OWNER, id);
    expect(inv.kind).toBe('tax_invoice');
    expect(inv.invoice_number).toMatch(/\/00002$/);
    // 1180.00 − 180.00 discount = 1000.00 incl. 18 % → taxable 847.46, tax 152.54 → 76.27 + 76.27
    expect(inv.lines[0]).toMatchObject({ discount: 18000, taxable: 84746, cgst: 7627, sgst: 7627, igst: 0 });
    expect(inv.totals).toMatchObject({ taxable: 84746, cgst: 7627, sgst: 7627, igst: 0, total: 100000, intraState: true });
    const [again] = await issue(OWNER, id);
    expect(again.invoice_number).toBe(inv.invoice_number);
  });

  it('to another state charges IGST, including on delivery at the highest item rate', async () => {
    const id = await placeOrder({
      shipping_fee: 11800,
      total: 129800,
      shipping_address: { fullName: 'Alice', phone: '+919876543210', line1: 'x', city: 'Kochi', state: 'Kerala', pincode: '682001' },
    });
    const [inv] = await issue(OWNER, id);
    const totals = inv.totals as { igst: number; cgst: number; shipping: Record<string, number>; intraState: boolean };
    expect(totals.intraState).toBe(false);
    expect(totals.cgst).toBe(0);
    expect(totals.shipping).toMatchObject({ amount: 11800, rate: 18, taxable: 10000, igst: 1800 });
    expect(totals.igst).toBe(18000 + 1800);
  });

  it('is refused for unconfirmed orders, customers and other shops; customers read only their own', async () => {
    const pending = await placeOrder({ payment_method: 'razorpay' });
    await expect(issue(OWNER, pending)).rejects.toThrow(/NOT_INVOICEABLE/);
    const id = await placeOrder();
    await expect(issue(ALICE, id)).rejects.toThrow(/order not found/);
    await expect(issue(OTHER, id)).rejects.toThrow(/order not found/);
    await issue(OWNER, id);
    expect(await db.asUser(ALICE, `select id from public.invoices where order_id = $1`, [id])).toHaveLength(1);
    expect(await db.asUser(BOB, `select id from public.invoices where order_id = $1`, [id])).toHaveLength(0);
    expect(await db.asAnon(`select id from public.invoices`).catch(() => [])).toHaveLength(0);
  });
});

describe('dashboard', () => {
  it('gives the owner sales figures, staff only counts, others nothing', async () => {
    const [{ d: owner }] = await db.asUser<{ d: Record<string, unknown> }>(OWNER, `select public.admin_dashboard($1) as d`, [shop]);
    expect(owner['isOwner']).toBe(true);
    expect((owner['today'] as { sales: number }).sales).toBeGreaterThan(0);
    expect(owner['last7']).toHaveLength(7);
    expect(typeof owner['refundsDue']).toBe('number');
    const [{ d: staff }] = await db.asUser<{ d: Record<string, unknown> }>(STAFF, `select public.admin_dashboard($1) as d`, [shop]);
    expect((staff['today'] as { sales: number | null; orders: number }).sales).toBeNull();
    expect((staff['today'] as { orders: number }).orders).toBeGreaterThan(0);
    expect(staff['refundsDue']).toBeNull();
    await expectDenied(db.asUser(OTHER, `select public.admin_dashboard($1)`, [shop]));
    await expectDenied(db.asUser(ALICE, `select public.admin_dashboard($1)`, [shop]));
  });

  it('lists low stock', async () => {
    await db.asOwner(`update public.inventory set quantity = 1 where variant_id = $1`, [variant]);
    const [{ d }] = await db.asUser<{ d: { lowStock: Array<{ sku: string }> } }>(STAFF, `select public.admin_dashboard($1) as d`, [shop]);
    expect(d.lowStock.map((l) => l.sku)).toContain('KS-MCK-WHT-M');
    await db.asOwner(`update public.inventory set quantity = 100 where variant_id = $1`, [variant]);
  });
});

describe('storage uploads', () => {
  const put = (user: string, name: string) =>
    db.asUser(user, `insert into storage.objects (bucket_id, name, owner) values ('shop-media', $1, $2)`, [name, user]);

  it('admins upload product photos only into their own shop folder', async () => {
    await put(STAFF, `${shop}/products/kurta-1.webp`);
    await expectDenied(put(OTHER, `${shop}/products/evil.webp`));
    await expectDenied(put(ALICE, `${shop}/products/alice.webp`));
    await expectDenied(put(STAFF, `${shop}/products/../../x.webp`));
    await expectDenied(put(STAFF, `${shop}/other/x.webp`));
  });

  it('banner images are owner-only', async () => {
    await expectDenied(put(STAFF, `${shop}/banners/b.webp`));
    await put(OWNER, `${shop}/banners/b.webp`);
  });

  it('the bucket is public, 5 MB, images only', async () => {
    const [b] = await db.asOwner<{ public: boolean; file_size_limit: string; allowed_mime_types: string[] }>(
      `select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'shop-media'`,
    );
    expect(b.public).toBe(true);
    expect(Number(b.file_size_limit)).toBe(5242880);
    expect(b.allowed_mime_types).not.toContain('image/svg+xml');
  });
});

describe('rate limiter', () => {
  it('allows up to the limit per bucket, then refuses; buckets are separate; service role only', async () => {
    const hit = (bucket: string) =>
      db.asServiceRole<{ ok: boolean }>(`select public.hit_rate_limit($1, 3, 600) as ok`, [bucket]).then((r) => r[0].ok);
    expect([await hit('t:1'), await hit('t:1'), await hit('t:1'), await hit('t:1')]).toEqual([true, true, true, false]);
    expect(await hit('t:2')).toBe(true);
    await expectDenied(db.asUser(OWNER, `select public.hit_rate_limit('t:3', 3, 600)`), /permission/);
    await expectDenied(db.asAnon(`select * from public.rate_limit_hits`), /permission/);
  });
});
