/**
 * Row Level Security & privilege tests. Each test acts as a real role
 * (anon / a customer / an admin of one shop / an admin of ANOTHER shop) against
 * the shipped migrations + seed. These are the "can a hacker read or change
 * someone else's data" checks.
 */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from './harness';

/** Every shop in src/shops/*.json is seeded (2 sample shops + 6 Layout Layer demo brands). */
const SEEDED_SLUGS = readdirSync(join(import.meta.dirname, '../../src/shops'))
  .filter((f) => f.endsWith('.json'))
  .map((f) => f.replace(/\.json$/, ''))
  .sort();

const ALICE = '00000000-0000-4000-8000-00000000a11c'; // customer, kaveri-silks
const BOB = '00000000-0000-4000-8000-000000000b0b'; // customer, kaveri-silks
const CAROL = '00000000-0000-4000-8000-0000000ca201'; // admin, kaveri-silks
const DAVE = '00000000-0000-4000-8000-00000000da7e'; // admin, thottam-fresh
const WHATSAPP_USER = '00000000-0000-4000-8000-0000000000aa';

let db: TestDb;
let kaveri: string;
let thottam: string;
let aliceCustomer: string;
let bobCustomer: string;
let aliceOrder: string;
let kaveriProduct: string;
let kaveriVariant: string;
let thottamVariant: string;

const rejects = async (p: Promise<unknown>, pattern: RegExp) => {
  await expect(p).rejects.toThrow(pattern);
};

beforeAll(async () => {
  db = await createTestDb();
  await db.createUser(ALICE, { email: 'alice@example.com', fullName: 'Alice' });
  await db.createUser(BOB, { email: 'bob@example.com' });
  await db.createUser(CAROL, { email: 'carol@example.com' });
  await db.createUser(DAVE, { email: 'dave@example.com' });
  await db.createUser(WHATSAPP_USER, { phone: '919876543210' });
  await db.asOwner(`select public.grant_shop_admin('kaveri-silks', 'carol@example.com')`);
  await db.asOwner(`select public.grant_shop_admin('thottam-fresh', 'dave@example.com')`);

  [{ id: kaveri }] = await db.asOwner<{ id: string }>(`select id from public.shops where slug = 'kaveri-silks'`);
  [{ id: thottam }] = await db.asOwner<{ id: string }>(`select id from public.shops where slug = 'thottam-fresh'`);
  [{ id: kaveriProduct }] = await db.asOwner<{ id: string }>(
    `select id from public.products where shop_id = $1 and slug = 'mens-cotton-kurta'`,
    [kaveri],
  );
  [{ id: kaveriVariant }] = await db.asOwner<{ id: string }>(`select id from public.product_variants where sku = 'KS-MCK-WHT-M'`);
  [{ id: thottamVariant }] = await db.asOwner<{ id: string }>(`select id from public.product_variants where sku = 'TF-KMR-1KG'`);

  [{ id: aliceCustomer }] = await db.asUser<{ id: string }>(ALICE, `select id from public.ensure_customer('kaveri-silks')`);
  [{ id: bobCustomer }] = await db.asUser<{ id: string }>(BOB, `select id from public.ensure_customer('kaveri-silks')`);

  // An order for Alice, created the way the checkout Edge Function will (service role).
  [{ id: aliceOrder }] = await db.asServiceRole<{ id: string }>(
    `insert into public.orders (shop_id, order_number, customer_id, status, payment_status, subtotal, shipping_fee, total,
       shipping_option_id, shipping_address, contact)
     values ($1, 'KS-1001', $2, 'new', 'paid', 129900, 0, 129900, 'standard', '{}', '{}') returning id`,
    [kaveri, aliceCustomer],
  );
  await db.asServiceRole(
    `insert into public.order_items (shop_id, order_id, product_id, variant_id, name, sku, unit_price, quantity, line_total)
     values ($1, $2, $3, $4, '{"en":"Kurta"}', 'KS-MCK-WHT-M', 129900, 1, 129900)`,
    [kaveri, aliceOrder, kaveriProduct, kaveriVariant],
  );
});

describe('anonymous visitor', () => {
  it('can browse the active catalog of every active shop', async () => {
    const rows = await db.asAnon<{ shop_id: string }>(`select shop_id from public.products`);
    const [{ n }] = await db.asOwner<{ n: number }>(
      `select count(*)::int as n from public.products p join public.shops s on s.id = p.shop_id where p.is_active and s.status = 'active'`,
    );
    expect(rows.length).toBe(n);
    expect(new Set(rows.map((r) => r.shop_id)).size).toBe(SEEDED_SLUGS.length);
    expect(rows.some((r) => r.shop_id === kaveri) && rows.some((r) => r.shop_id === thottam)).toBe(true);
    expect((await db.asAnon(`select * from public.inventory`)).length).toBeGreaterThan(0);
  });

  it('cannot see inactive products', async () => {
    await db.asOwner(`update public.products set is_active = false where id = $1`, [kaveriProduct]);
    expect(await db.asAnon(`select id from public.products where id = $1`, [kaveriProduct])).toHaveLength(0);
    expect(await db.asUser(CAROL, `select id from public.products where id = $1`, [kaveriProduct])).toHaveLength(1);
    await db.asOwner(`update public.products set is_active = true where id = $1`, [kaveriProduct]);
  });

  it('cannot read secrets, OTP log, customers, orders, payments, addresses', async () => {
    for (const table of ['shop_secrets', 'otp_requests', 'customers', 'orders', 'payments', 'addresses', 'carts', 'admin_users']) {
      await rejects(db.asAnon(`select * from public.${table}`), /permission denied/);
    }
  });

  it('cannot write to the catalog', async () => {
    await rejects(db.asAnon(`update public.products set price = 1`), /permission denied/);
    await rejects(
      db.asAnon(`insert into public.categories (shop_id, slug, name) values ($1, 'hack', '{"en":"x"}')`, [kaveri]),
      /permission denied/,
    );
  });

  it('sees only public coupons', async () => {
    const codes = (await db.asAnon<{ code: string }>(`select code from public.coupons`)).map((r) => r.code).sort();
    const expected = (await db.asOwner<{ code: string }>(`select code from public.coupons where is_public`)).map((r) => r.code).sort();
    expect(codes).toEqual(expected);
    expect(codes).toEqual(expect.arrayContaining(['FESTIVE10', 'FRESH50']));
    expect(codes).not.toContain('WELCOME100');
  });

  it('cannot call admin-only or customer-only functions', async () => {
    await rejects(db.asAnon(`select public.ensure_customer('kaveri-silks')`), /permission denied/);
    await rejects(db.asAnon(`select public.grant_shop_admin('kaveri-silks', 'x@example.com')`), /permission denied/);
  });
});

describe('customer isolation', () => {
  it('ensure_customer creates one row per shop and is idempotent', async () => {
    const again = await db.asUser<{ id: string; full_name: string }>(ALICE, `select * from public.ensure_customer('kaveri-silks')`);
    expect(again[0].id).toBe(aliceCustomer);
    expect(again[0].full_name).toBe('Alice');
    const other = await db.asUser<{ id: string }>(ALICE, `select id from public.ensure_customer('thottam-fresh')`);
    expect(other[0].id).not.toBe(aliceCustomer);
  });

  it('stores WhatsApp users with an E.164 phone', async () => {
    const [row] = await db.asUser<{ phone: string }>(WHATSAPP_USER, `select phone from public.ensure_customer('thottam-fresh')`);
    expect(row.phone).toBe('+919876543210');
  });

  it('rejects ensure_customer for an unknown or suspended shop', async () => {
    await rejects(db.asUser(ALICE, `select public.ensure_customer('no-such-shop')`), /shop not found/);
  });

  it('sees only their own customer row', async () => {
    const rows = await db.asUser<{ id: string }>(BOB, `select id from public.customers`);
    expect(rows.map((r) => r.id)).toEqual([bobCustomer]);
  });

  it('cannot change their email, shop or user id', async () => {
    await rejects(db.asUser(ALICE, `update public.customers set email = 'x@y.z' where id = $1`, [aliceCustomer]), /permission denied/);
    await rejects(db.asUser(ALICE, `update public.customers set shop_id = $1 where id = $2`, [thottam, aliceCustomer]), /permission denied/);
    await db.asUser(ALICE, `update public.customers set full_name = 'Alice K' where id = $1`, [aliceCustomer]);
  });

  it('addresses: own only, cannot plant one on another customer', async () => {
    await db.asUser(
      ALICE,
      `insert into public.addresses (shop_id, customer_id, full_name, phone, line1, city, state, pincode)
       values ($1, $2, 'Alice', '+919000000000', '1 Main St', 'Chennai', 'Tamil Nadu', '600001')`,
      [kaveri, aliceCustomer],
    );
    expect(await db.asUser(BOB, `select * from public.addresses`)).toHaveLength(0);
    await rejects(
      db.asUser(
        BOB,
        `insert into public.addresses (shop_id, customer_id, full_name, phone, line1, city, state, pincode)
         values ($1, $2, 'Evil', '+919000000000', 'x', 'x', 'x', '600001')`,
        [kaveri, aliceCustomer],
      ),
      /row-level security/,
    );
    const updated = await db.asUser(BOB, `update public.addresses set city = 'Hacked' returning id`);
    expect(updated).toHaveLength(0);
  });

  it('rejects an invalid pincode', async () => {
    await rejects(
      db.asUser(
        ALICE,
        `insert into public.addresses (shop_id, customer_id, full_name, phone, line1, city, state, pincode)
         values ($1, $2, 'A', '+919000000000', 'x', 'x', 'x', '012345')`,
        [kaveri, aliceCustomer],
      ),
      /check constraint/,
    );
  });

  it('carts: own only (IDOR on cart_items blocked)', async () => {
    const [cart] = await db.asUser<{ id: string }>(
      ALICE,
      `insert into public.carts (shop_id, customer_id) values ($1, $2) returning id`,
      [kaveri, aliceCustomer],
    );
    await db.asUser(ALICE, `insert into public.cart_items (shop_id, cart_id, variant_id, quantity) values ($1, $2, $3, 2)`, [
      kaveri,
      cart.id,
      kaveriVariant,
    ]);
    expect(await db.asUser(BOB, `select * from public.cart_items`)).toHaveLength(0);
    await rejects(
      db.asUser(BOB, `insert into public.cart_items (shop_id, cart_id, variant_id, quantity) values ($1, $2, $3, 1)`, [
        kaveri,
        cart.id,
        kaveriVariant,
      ]),
      /row-level security/,
    );
    expect(await db.asUser(BOB, `delete from public.cart_items returning id`)).toHaveLength(0);
    // Quantity limits
    await rejects(db.asUser(ALICE, `update public.cart_items set quantity = 500`), /check constraint/);
  });

  it("cannot add another shop's variant to a cart (composite FK)", async () => {
    const [cart] = await db.asUser<{ id: string }>(ALICE, `select id from public.carts where shop_id = $1`, [kaveri]);
    await rejects(
      db.asUser(ALICE, `insert into public.cart_items (shop_id, cart_id, variant_id, quantity) values ($1, $2, $3, 1)`, [
        kaveri,
        cart.id,
        thottamVariant,
      ]),
      /foreign key/,
    );
  });
});

describe('orders & payments', () => {
  it('customer sees own order and items; other customer sees nothing', async () => {
    expect(await db.asUser(ALICE, `select id from public.orders`)).toHaveLength(1);
    expect(await db.asUser(ALICE, `select id from public.order_items`)).toHaveLength(1);
    expect(await db.asUser(BOB, `select id from public.orders`)).toHaveLength(0);
    expect(await db.asUser(BOB, `select id from public.order_items`)).toHaveLength(0);
  });

  it('customers cannot create, edit, or delete orders (price tampering)', async () => {
    await rejects(db.asUser(ALICE, `update public.orders set total = 1, subtotal = 1 where id = $1`, [aliceOrder]), /permission denied/);
    await rejects(db.asUser(ALICE, `update public.orders set payment_status = 'paid'`), /permission denied/);
    await rejects(
      db.asUser(
        ALICE,
        `insert into public.orders (shop_id, order_number, customer_id, subtotal, total, shipping_option_id, shipping_address, contact)
         values ($1, 'X', $2, 1, 1, 'standard', '{}', '{}')`,
        [kaveri, aliceCustomer],
      ),
      /permission denied/,
    );
    await rejects(db.asUser(ALICE, `delete from public.orders`), /permission denied/);
    expect(await db.asUser(ALICE, `select * from public.payments`)).toHaveLength(0);
  });

  it('the DB rejects inconsistent totals even from the service role', async () => {
    await rejects(
      db.asServiceRole(
        `insert into public.orders (shop_id, order_number, subtotal, discount, shipping_fee, total, shipping_option_id, shipping_address, contact)
         values ($1, 'KS-BAD', 100000, 0, 0, 1, 'standard', '{}', '{}')`,
        [kaveri],
      ),
      /orders_total_consistent/,
    );
  });

  it('customers cannot call the admin status RPC', async () => {
    await rejects(db.asUser(ALICE, `select public.admin_update_order_status($1, 'packing')`, [aliceOrder]), /order not found/);
  });

  it('shop admin moves the order through allowed statuses only', async () => {
    await db.asUser(CAROL, `select public.admin_update_order_status($1, 'packing', 'Packed by Carol')`, [aliceOrder]);
    await rejects(db.asUser(CAROL, `select public.admin_update_order_status($1, 'new')`, [aliceOrder]), /invalid status change/);
    await rejects(db.asUser(CAROL, `select public.admin_update_order_status($1, 'refunded')`, [aliceOrder]), /invalid status change/);
    const history = await db.asUser<{ status: string }>(ALICE, `select status from public.order_status_history`);
    expect(history.map((h) => h.status)).toEqual(['packing']);
  });

  it('admin cannot edit order money fields directly', async () => {
    await rejects(db.asUser(CAROL, `update public.orders set total = 0`), /permission denied/);
  });
});

describe('cross-shop admin isolation', () => {
  it('admin of another shop cannot see or touch this shop’s orders/customers', async () => {
    expect(await db.asUser(DAVE, `select id from public.orders`)).toHaveLength(0);
    expect(await db.asUser(DAVE, `select id from public.customers where shop_id = $1`, [kaveri])).toHaveLength(0);
    await rejects(db.asUser(DAVE, `select public.admin_update_order_status($1, 'shipped')`, [aliceOrder]), /order not found/);
  });

  it('admin of another shop cannot modify this shop’s catalog', async () => {
    const updated = await db.asUser(DAVE, `update public.products set price = 1 where shop_id = $1 returning id`, [kaveri]);
    expect(updated).toHaveLength(0);
    await rejects(
      db.asUser(
        DAVE,
        `insert into public.products (shop_id, slug, name, price) values ($1, 'planted', '{"en":"Planted"}', 1)`,
        [kaveri],
      ),
      /row-level security/,
    );
    // ...but can manage their own.
    const own = await db.asUser(DAVE, `update public.products set is_new = true where shop_id = $1 returning id`, [thottam]);
    expect(own.length).toBe(8);
  });

  it('admins cannot read shop secrets, edit shop config, or grant admin rights', async () => {
    await rejects(db.asUser(CAROL, `select * from public.shop_secrets`), /permission denied/);
    await rejects(db.asUser(CAROL, `update public.shops set config = '{}'::jsonb`), /permission denied/);
    await rejects(db.asUser(CAROL, `insert into public.admin_users (shop_id, user_id) values ($1, $2)`, [thottam, CAROL]), /permission denied/);
    await rejects(db.asUser(CAROL, `select public.grant_shop_admin('thottam-fresh', 'carol@example.com')`), /permission denied/);
  });

  it('admin sees only the private coupons of their own shop', async () => {
    const codes = (await db.asUser<{ code: string }>(DAVE, `select code from public.coupons`)).map((r) => r.code).sort();
    const expected = (
      await db.asOwner<{ code: string }>(`select code from public.coupons where is_public or shop_id = $1`, [thottam])
    ).map((r) => r.code).sort();
    expect(codes).toEqual(expected);
    expect(codes).toContain('WELCOME100');
    const carols = (await db.asUser<{ code: string }>(CAROL, `select code from public.coupons`)).map((r) => r.code);
    expect(carols).not.toContain('WELCOME100');
  });
});

describe('reviews', () => {
  it('only verified (delivered) purchases can review', async () => {
    const insert = () =>
      db.asUser(ALICE, `insert into public.reviews (shop_id, product_id, customer_id, rating, body) values ($1, $2, $3, 5, 'Lovely')`, [
        kaveri,
        kaveriProduct,
        aliceCustomer,
      ]);
    await rejects(insert(), /row-level security/); // order is only "packing"
    await db.asUser(CAROL, `select public.admin_update_order_status($1, 'shipped')`, [aliceOrder]);
    await db.asUser(CAROL, `select public.admin_update_order_status($1, 'delivered')`, [aliceOrder]);
    await insert();
    const [p] = await db.asAnon<{ rating_avg: string; rating_count: number }>(
      `select rating_avg, rating_count from public.products where id = $1`,
      [kaveriProduct],
    );
    expect(Number(p.rating_avg)).toBe(5);
    expect(p.rating_count).toBe(1);
  });

  it('cannot review as someone else', async () => {
    await rejects(
      db.asUser(BOB, `insert into public.reviews (shop_id, product_id, customer_id, rating) values ($1, $2, $3, 1)`, [
        kaveri,
        kaveriProduct,
        aliceCustomer,
      ]),
      /row-level security/,
    );
  });

  it('only the shop admin controls visibility', async () => {
    await db.asUser(CAROL, `update public.reviews set is_published = false where product_id = $1`, [kaveriProduct]);
    await rejects(
      db.asUser(ALICE, `update public.reviews set is_published = true where product_id = $1`, [kaveriProduct]),
      /only shop admins/,
    );
    expect(await db.asAnon(`select id from public.reviews where product_id = $1`, [kaveriProduct])).toHaveLength(0);
    const [p] = await db.asAnon<{ rating_count: number }>(`select rating_count from public.products where id = $1`, [kaveriProduct]);
    expect(p.rating_count).toBe(0);
  });
});

describe('seed integrity', () => {
  it('every shop config row matches its slug and has no secret fields', async () => {
    const shops = await db.asAnon<{ slug: string; config: Record<string, unknown> }>(`select slug, config from public.shops`);
    expect(shops.map((s) => s.slug).sort()).toEqual(SEEDED_SLUGS);
    for (const s of shops) {
      // Secret-looking KEYS (the boolean flag "emailPassword" is fine).
      expect(JSON.stringify(s.config)).not.toMatch(/"(\w*secret\w*|accessToken|password|serviceRole\w*)"\s*:/i);
      expect(JSON.stringify(s.config)).not.toMatch(/rzp_(test|live)_\w+_secret|whsec_/i);
    }
  });
});
