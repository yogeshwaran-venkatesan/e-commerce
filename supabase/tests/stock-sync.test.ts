/**
 * Loose items + stock sync (migration 20261206000100_stock_sync.sql): a loose product's packs
 * share one pool in grams, checkout takes pack_size × quantity from it, cancelling gives it back,
 * the packs' inventory rows mirror whole packs available, and apply_stock_counts matches
 * billing codes / SKUs / barcodes, converts units, previews without writing, subtracts online
 * orders placed after the count, logs runs, and is service-role only.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from './harness';

const OWNER = '00000000-0000-4000-8000-0000000c0001'; // owner, thottam-fresh
const STAFF = '00000000-0000-4000-8000-0000000c0002'; // staff, thottam-fresh
const ALICE = '00000000-0000-4000-8000-0000000c0003'; // customer

let db: TestDb;
let shop: string;
let dal: string; // loose product (grams)
let dal500: string;
let dal1k: string;
let soap: string; // piece product, one variant
let soapVar: string;

const save = (user: string, p: Record<string, unknown>) =>
  db.asUser<{ id: string }>(user, `select public.admin_save_product($1::jsonb) as id`, [JSON.stringify({ shop_id: shop, ...p })]).then((r) => r[0].id);
const pool = async (productId: string) =>
  (await db.asOwner<{ quantity: number; reserve: number }>(`select quantity::int as quantity, reserve from public.product_stock where product_id = $1`, [productId]))[0];
const packs = async (variantId: string) =>
  (await db.asOwner<{ quantity: number }>(`select quantity from public.inventory where variant_id = $1`, [variantId]))[0].quantity;
const variantId = async (sku: string) =>
  (await db.asOwner<{ id: string }>(`select id from public.product_variants where sku = $1`, [sku]))[0].id;

type Result = {
  runId: string | null;
  summary: { rows: number; matched: number; changed: number; problems: number };
  items: { productId: string; variantId: string | null; unit: string; codes: string[]; current: number; counted: number; onlineSince: number; next: number }[];
  problems: { code: string; problem: string }[];
};
const apply = (p: Record<string, unknown>) =>
  db
    .asServiceRole<{ r: Result }>(`select public.apply_stock_counts($1::jsonb) as r`, [JSON.stringify({ shop_id: shop, source: 'upload', ...p })])
    .then((r) => r[0].r);

function order(items: { variant: string; product: string; qty: number }[]) {
  return {
    shop_id: shop,
    customer_id: null,
    payment_method: 'cod',
    items: items.map((i) => ({ variant_id: i.variant, product_id: i.product, name: { en: 'x' }, sku: 'x', options: {}, unit_price: 1000, quantity: i.qty })),
    subtotal: items.reduce((s, i) => s + 1000 * i.qty, 0),
    discount: 0,
    shipping_fee: 0,
    total: items.reduce((s, i) => s + 1000 * i.qty, 0),
    coupon_id: null,
    coupon_code: null,
    shipping_option_id: 'standard',
    shipping_address: { fullName: 'Guest', pincode: '600001' },
    contact: { phone: '+919876543210' },
    notes: null,
    delivery_slot: null,
    guest_token_hash: 'a'.repeat(64),
  };
}
const place = (items: { variant: string; product: string; qty: number }[]) =>
  db.asServiceRole<{ r: { order_id: string } }>(`select public.place_order($1::jsonb) as r`, [JSON.stringify(order(items))]).then((r) => r[0].r.order_id);

beforeAll(async () => {
  db = await createTestDb();
  await db.createUser(OWNER, { email: 'owner@example.com' });
  await db.createUser(STAFF, { email: 'staff@example.com' });
  await db.createUser(ALICE, { email: 'alice@example.com' });
  await db.asOwner(`select public.grant_shop_admin('thottam-fresh', 'owner@example.com', 'owner')`);
  await db.asOwner(`select public.grant_shop_admin('thottam-fresh', 'staff@example.com', 'staff')`);
  [{ id: shop }] = await db.asOwner<{ id: string }>(`select id from public.shops where slug = 'thottam-fresh'`);
  await db.asServiceRole(`insert into public.shop_plans (shop_id, max_products) values ($1, 500) on conflict (shop_id) do update set max_products = 500`, [shop]);

  dal = await save(STAFF, {
    slug: 'toor-dal-loose',
    name: { en: 'Toor dal (loose)' },
    price: 7000,
    gst_rate: 0,
    stock_unit: 'g',
    billing_code: 'TD01',
    loose: { quantity: 10000, reserve: 500, low_stock_threshold: 2000 },
    variants: [
      { sku: 'TD-500', options: { weight: '500 g' }, pack_size: 500, price: 7000 },
      { sku: 'TD-1K', barcode: '8901234567890', options: { weight: '1 kg' }, pack_size: 1000, price: 13500 },
    ],
  });
  dal500 = await variantId('TD-500');
  dal1k = await variantId('TD-1K');
  soap = await save(STAFF, {
    slug: 'neem-soap',
    name: { en: 'Neem soap' },
    price: 4000,
    gst_rate: 18,
    billing_code: 'SOAP 75G',
    variants: [{ sku: 'NS-75', options: {}, quantity: 20, low_stock_threshold: 5 }],
  });
  soapVar = await variantId('NS-75');
}, 120_000);

describe('loose items', () => {
  it('keeps one pool in grams and mirrors whole packs (pool − reserve) on the pack rows', async () => {
    expect(await pool(dal)).toMatchObject({ quantity: 10000, reserve: 500 });
    expect(await packs(dal500)).toBe(19); // (10000 − 500) / 500
    expect(await packs(dal1k)).toBe(9);
  });

  it('requires a pack size for every loose variant, and unique billing codes / barcodes', async () => {
    await expect(save(STAFF, { slug: 'rice', name: { en: 'Rice' }, price: 100, stock_unit: 'g', variants: [{ sku: 'R-1', options: {} }] })).rejects.toThrow(
      /PACK_SIZE_REQUIRED/,
    );
    await expect(
      save(STAFF, { slug: 'rice', name: { en: 'Rice' }, price: 100, billing_code: 'td01', variants: [{ sku: 'R-1', options: {}, quantity: 1 }] }),
    ).rejects.toThrow(/BILLING_CODE_TAKEN/);
    await expect(
      save(STAFF, { slug: 'rice', name: { en: 'Rice' }, price: 100, variants: [{ sku: 'R-1', barcode: '8901234567890', options: {}, quantity: 1 }] }),
    ).rejects.toThrow(/BARCODE_TAKEN:8901234567890/);
  });

  it('checkout takes pack size × quantity from the pool, refuses more than pool − reserve, and cancelling gives it back', async () => {
    const id = await place([
      { variant: dal500, product: dal, qty: 3 },
      { variant: dal1k, product: dal, qty: 2 },
    ]);
    expect((await pool(dal)).quantity).toBe(6500);
    expect(await packs(dal500)).toBe(12); // (6500 − 500) / 500
    const [item] = await db.asOwner<{ stock_units: number }>(`select stock_units from public.order_items where order_id = $1 and variant_id = $2`, [id, dal500]);
    expect(item.stock_units).toBe(500);

    // 6500 − 500 reserve = 6000 sellable: 7 × 1 kg is too much even though each check alone looked fine before.
    await expect(place([{ variant: dal1k, product: dal, qty: 7 }])).rejects.toThrow(/OUT_OF_STOCK/);
    expect((await pool(dal)).quantity).toBe(6500);

    await db.asServiceRole(`select public.release_order_stock($1)`, [id]);
    expect((await pool(dal)).quantity).toBe(10000);
    await db.asServiceRole(`select public.release_order_stock($1)`, [id]); // only once
    expect((await pool(dal)).quantity).toBe(10000);
  });

  it('pieces still work as before', async () => {
    await place([{ variant: soapVar, product: soap, qty: 2 }]);
    expect(await packs(soapVar)).toBe(18);
  });

  it('switching a product back to pieces drops the pool', async () => {
    const id = await save(OWNER, {
      slug: 'jaggery',
      name: { en: 'Jaggery' },
      price: 100,
      stock_unit: 'g',
      loose: { quantity: 5000 },
      variants: [{ sku: 'JG-1K', options: {}, pack_size: 1000 }],
    });
    expect(await packs(await variantId('JG-1K'))).toBe(5);
    const vid = await variantId('JG-1K');
    await save(OWNER, { id, slug: 'jaggery', name: { en: 'Jaggery' }, price: 100, variants: [{ id: vid, sku: 'JG-1K', options: {}, quantity: 3 }] });
    expect(await pool(id)).toBeUndefined();
    expect(await packs(vid)).toBe(3);
  });
});

describe('apply_stock_counts', () => {
  it('previews without writing: matches billing code, SKU and barcode; converts kg; sums duplicate rows; reports problems', async () => {
    const r = await apply({
      items: [
        { code: 'td01', quantity: 12.5, unit: 'kg' },
        { code: '8901234567890', quantity: 500, unit: 'g' }, // same pool, another batch row
        { code: 'SOAP 75G', quantity: 40 },
        { code: 'NOPE-1', quantity: 3 },
        { code: 'ns-75', quantity: 2.5 },
        { code: 'TD-500', quantity: 1, unit: 'pcs' },
      ],
    });
    expect(r.runId).toBeNull();
    expect(r.summary).toMatchObject({ rows: 6, matched: 3, problems: 3 });
    const dalRow = r.items.find((i) => i.productId === dal)!;
    expect(dalRow).toMatchObject({ unit: 'g', variantId: null, counted: 13000, next: 13000, current: 10000 });
    expect(dalRow.codes.sort()).toEqual(['8901234567890', 'td01']);
    expect(r.items.find((i) => i.productId === soap)).toMatchObject({ variantId: soapVar, counted: 40, next: 40 });
    expect(r.problems).toEqual(
      expect.arrayContaining([
        { code: 'NOPE-1', problem: 'NOT_FOUND' },
        { code: 'ns-75', problem: 'NOT_WHOLE' },
        { code: 'TD-500', problem: 'BAD_UNIT' },
      ]),
    );
    expect((await pool(dal)).quantity).toBe(10000); // nothing written
  });

  it('applies, subtracts online orders placed after the count, logs the run', async () => {
    const [{ t: countedAt }] = await db.asOwner<{ t: string }>(`select (clock_timestamp() - interval '1 millisecond')::text as t`);
    await place([{ variant: dal1k, product: dal, qty: 1 }]); // after the count: 1000 g
    await place([{ variant: soapVar, product: soap, qty: 4 }]);
    const r = await apply({
      dry_run: false,
      counted_at: countedAt,
      subtract_online: true,
      loose_unit: 'kg',
      user_id: STAFF,
      items: [
        { code: 'TD01', quantity: 8 }, // bare number → kg
        { code: 'NS-75', quantity: 30 },
      ],
    });
    expect(r.items.find((i) => i.productId === dal)).toMatchObject({ counted: 8000, onlineSince: 1000, next: 7000 });
    expect(r.items.find((i) => i.productId === soap)).toMatchObject({ counted: 30, onlineSince: 4, next: 26 });
    expect((await pool(dal)).quantity).toBe(7000);
    expect(await packs(dal1k)).toBe(6); // (7000 − 500) / 1000
    expect(await packs(soapVar)).toBe(26);
    const [run] = await db.asUser<{ matched: number; changed: number; source: string }>(STAFF, `select matched, changed, source from public.stock_sync_runs where id = $1`, [r.runId]);
    expect(run).toMatchObject({ matched: 2, changed: 2, source: 'upload' });
  });

  it('negative counts become 0; loose_unit g reads bare numbers as grams', async () => {
    const r = await apply({ dry_run: false, loose_unit: 'g', items: [{ code: 'TD01', quantity: 2500 }, { code: 'NS-75', quantity: -3 }] });
    expect(r.items.find((i) => i.productId === dal)).toMatchObject({ next: 2500 });
    expect(await packs(soapVar)).toBe(0);
  });

  it('is service-role only; settings and runs are per shop admin; keys only for the owner', async () => {
    const body = JSON.stringify({ shop_id: shop, source: 'upload', items: [] });
    await expect(db.asUser(OWNER, `select public.apply_stock_counts($1::jsonb)`, [body])).rejects.toThrow(/permission denied/);
    await expect(db.asAnon(`select public.apply_stock_counts($1::jsonb)`, [body])).rejects.toThrow(/permission denied/);
    await expect(db.asUser(OWNER, `update public.product_stock set quantity = 1 where product_id = $1`, [dal])).rejects.toThrow(/permission denied/);

    await db.asUser(STAFF, `insert into public.stock_sync_settings (shop_id, subtract_online, loose_unit) values ($1, false, 'g')`, [shop]);
    expect(await db.asUser(ALICE, `select * from public.stock_sync_settings`)).toEqual([]);
    expect(await db.asUser(ALICE, `select * from public.stock_sync_runs`)).toEqual([]);

    await db.asServiceRole(
      `insert into public.stock_sync_keys (shop_id, name, key_hash, key_prefix) values ($1, 'Shop PC', $2, 'angsync_abcd')`,
      [shop, 'f'.repeat(64)],
    );
    expect(await db.asUser(OWNER, `select name from public.stock_sync_keys`)).toEqual([{ name: 'Shop PC' }]);
    expect(await db.asUser(STAFF, `select name from public.stock_sync_keys`)).toEqual([]);
    await expect(db.asUser(OWNER, `select key_hash from public.stock_sync_keys`)).rejects.toThrow(/permission denied/);
  });
});
