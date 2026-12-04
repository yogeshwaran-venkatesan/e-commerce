/**
 * Per-shop plan limits (migration 20261205000300_shop_plans.sql): defaults 50 products +
 * 50 photos, set only by the platform (service role), enforced on every insert, and a
 * Storage file quota per shop folder.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from './harness';

const OWNER = '00000000-0000-4000-8000-0000000b0001'; // owner, kaveri-silks
const STAFF = '00000000-0000-4000-8000-0000000b0002'; // staff, kaveri-silks
const ALICE = '00000000-0000-4000-8000-0000000b0003'; // customer

let db: TestDb;
let shop: string;

type Usage = { maxProducts: number; maxPhotos: number; refundMode: string; products: number; photos: number };
const usage = async (user = OWNER) => (await db.asUser<{ u: Usage }>(user, `select public.admin_plan_usage($1) as u`, [shop]))[0].u;
const setPlan = (products: number, photos: number, refund = 'manual') =>
  db.asServiceRole(
    `insert into public.shop_plans (shop_id, max_products, max_photos, refund_mode) values ($1, $2, $3, $4)
     on conflict (shop_id) do update set max_products = $2, max_photos = $3, refund_mode = $4`,
    [shop, products, photos, refund],
  );
const product = (slug: string, images: string[] = [], id: string | null = null) =>
  JSON.stringify({
    id,
    shop_id: shop,
    slug,
    name: { en: slug },
    price: 10000,
    gst_rate: 5,
    variants: [{ sku: `PL-${slug}`.toUpperCase(), options: {}, quantity: 1 }],
    images: images.map((url) => ({ url, alt: null })),
  });
const save = (user: string, json: string) =>
  db.asUser<{ id: string }>(user, `select public.admin_save_product($1::jsonb) as id`, [json]).then((r) => r[0].id);

beforeAll(async () => {
  db = await createTestDb();
  await db.createUser(OWNER, { email: 'owner@example.com' });
  await db.createUser(STAFF, { email: 'staff@example.com' });
  await db.createUser(ALICE, { email: 'alice@example.com' });
  await db.asOwner(`select public.grant_shop_admin('kaveri-silks', 'owner@example.com', 'owner')`);
  await db.asOwner(`select public.grant_shop_admin('kaveri-silks', 'staff@example.com', 'staff')`);
  [{ id: shop }] = await db.asOwner<{ id: string }>(`select id from public.shops where slug = 'kaveri-silks'`);
}, 120_000);

describe('shop plans', () => {
  it('defaults to 50 products + 50 photos + manual refunds, and admins see their usage', async () => {
    const u = await usage(STAFF);
    expect(u).toMatchObject({ maxProducts: 50, maxPhotos: 50, refundMode: 'manual' });
    expect(u.products).toBeGreaterThan(0);
    await expect(usage(ALICE)).rejects.toThrow(/not allowed/);
  });

  it('only the platform (service role) can change a plan', async () => {
    await expect(db.asUser(OWNER, `insert into public.shop_plans (shop_id, max_products) values ($1, 9999)`, [shop])).rejects.toThrow(/permission/);
    await setPlan(60, 60);
    await expect(db.asUser(OWNER, `update public.shop_plans set max_products = 9999 where shop_id = $1`, [shop])).rejects.toThrow(/permission/);
    expect((await usage()).maxProducts).toBe(60);
    // Shop admins can read their own plan row; customers see nothing.
    expect(await db.asUser(OWNER, `select max_products from public.shop_plans where shop_id = $1`, [shop])).toHaveLength(1);
    expect(await db.asUser(ALICE, `select max_products from public.shop_plans where shop_id = $1`, [shop])).toHaveLength(0);
  });

  it('blocks new products at the product limit, but existing ones can still be edited', async () => {
    const { products } = await usage();
    await setPlan(products + 1, 1000);
    const id = await save(STAFF, product('plan-one'));
    await expect(save(STAFF, product('plan-two'))).rejects.toThrow(/PLAN_LIMIT_PRODUCTS/);
    await save(STAFF, product('plan-one-renamed', [], id)); // editing is fine at the limit
    await setPlan(products + 2, 1000);
    await save(STAFF, product('plan-two'));
  });

  it('blocks photos beyond the photo limit; re-saving the same photos is fine', async () => {
    const { photos } = await usage();
    await setPlan(1000, photos + 2);
    const id = await save(OWNER, product('plan-photos', ['https://img.example.com/1.webp', 'https://img.example.com/2.webp']));
    // The editor replaces the photo list on every save: same count passes.
    await save(OWNER, product('plan-photos', ['https://img.example.com/2.webp', 'https://img.example.com/1.webp'], id));
    await expect(
      save(OWNER, product('plan-photos', ['https://img.example.com/1.webp', 'https://img.example.com/2.webp', 'https://img.example.com/3.webp'], id)),
    ).rejects.toThrow(/PLAN_LIMIT_PHOTOS/);
    // The failed save rolled back completely: still two photos.
    expect(await db.asOwner(`select 1 from public.product_images where product_id = $1`, [id])).toHaveLength(2);
    // Direct inserts are limited too (not only through the editor).
    await expect(
      db.asUser(OWNER, `insert into public.product_images (shop_id, product_id, url) values ($1, $2, 'https://img.example.com/x.webp')`, [shop, id]),
    ).rejects.toThrow(/PLAN_LIMIT_PHOTOS/);
  });

  it('caps stored files per shop folder (photo limit + 20 spare)', async () => {
    await setPlan(1000, 1);
    const put = (i: number) =>
      db.asUser(STAFF, `insert into storage.objects (bucket_id, name, owner) values ('shop-media', $1, $2)`, [`${shop}/products/q${i}.webp`, STAFF]);
    for (let i = 0; i < 21; i++) await put(i);
    await expect(put(21)).rejects.toThrow(/row-level|violates/);
  });
});
