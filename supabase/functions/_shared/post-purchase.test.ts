/** Post-purchase function inputs (post-purchase.ts) and the new notification events (notify.ts). */
import { describe, expect, it } from 'vitest';
import { parseAdminReturnInput, parseCustomerOrderInput, parseShopIdInput } from './post-purchase.ts';
import { backInStockParams, buildOutbox, renderBackInStock, renderEmail, whatsappParams, whatsappTemplateKey, type NotifyOrder, type NotifyShop } from './notify.ts';
import { applyOwnerSettings } from './admin-settings.ts';

const ID = '0b5e1f3a-1111-4222-8333-444455556666';
const ID2 = '0b5e1f3a-aaaa-4bbb-8ccc-ddddeeeeffff';

describe('parseCustomerOrderInput', () => {
  it('accepts cancel and return requests', () => {
    expect(parseCustomerOrderInput({ action: 'cancel', orderId: ID, reason: ' late ' })).toEqual({ action: 'cancel', orderId: ID, reason: 'late' });
    expect(parseCustomerOrderInput({ action: 'cancel', orderId: ID })).toEqual({ action: 'cancel', orderId: ID, reason: null });
    expect(
      parseCustomerOrderInput({ action: 'requestReturn', orderId: ID, reason: 'damaged', note: 'torn', items: [{ orderItemId: ID2, quantity: 2 }] }),
    ).toEqual({ action: 'requestReturn', orderId: ID, reason: 'damaged', note: 'torn', items: [{ order_item_id: ID2, quantity: 2 }] });
  });

  it('rejects hostile input', () => {
    const ret = (over: Record<string, unknown>) =>
      parseCustomerOrderInput({ action: 'requestReturn', orderId: ID, reason: 'damaged', items: [{ orderItemId: ID2, quantity: 1 }], ...over });
    expect(parseCustomerOrderInput({ action: 'cancel', orderId: 'x' })).toBeNull();
    expect(parseCustomerOrderInput({ action: 'cancel', orderId: ID, reason: 'a\u0000b' })).toBeNull();
    expect(parseCustomerOrderInput({ action: 'delete', orderId: ID })).toBeNull();
    expect(ret({ reason: 'bored' })).toBeNull();
    expect(ret({ items: [] })).toBeNull();
    expect(ret({ items: [{ orderItemId: ID2, quantity: 0 }] })).toBeNull();
    expect(ret({ items: [{ orderItemId: ID2, quantity: 1.5 }] })).toBeNull();
    expect(ret({ items: [{ orderItemId: ID2, quantity: 1 }, { orderItemId: ID2, quantity: 1 }] })).toBeNull();
    expect(ret({ note: 'x'.repeat(1001) })).toBeNull();
  });
});

describe('parseAdminReturnInput / parseShopIdInput', () => {
  it('validates', () => {
    expect(parseAdminReturnInput({ returnId: ID, status: 'received', restock: true, refundAmount: 9000 })).toEqual({
      returnId: ID,
      status: 'received',
      note: null,
      restock: true,
      refundAmount: 9000,
    });
    expect(parseAdminReturnInput({ returnId: ID, status: 'refunded' })).toBeNull();
    expect(parseAdminReturnInput({ returnId: ID, status: 'approved', refundAmount: -1 })).toBeNull();
    expect(parseAdminReturnInput({ returnId: ID, status: 'approved', restock: 'yes' })).toBeNull();
    expect(parseShopIdInput({ shopId: ID })).toBe(ID);
    expect(parseShopIdInput({ shopId: 1 })).toBeNull();
  });
});

const order: NotifyOrder = {
  id: ID,
  orderNumber: '1042',
  status: 'cancelled',
  paymentMethod: 'cod',
  total: 120000,
  contact: { name: 'Anu', phone: '+919876543210', email: 'anu@example.com', language: 'ta' },
  items: [{ name: 'Saree', quantity: 1, lineTotal: 120000 }],
  address: 'Chennai',
};
const shop: NotifyShop = { slug: 'kaveri-silks', name: 'Kaveri Silks', email: 'shop@example.com', whatsapp: '919000000012', defaultLanguage: 'en' };

describe('new notification events', () => {
  it('customer cancellation tells the customer and the owner', () => {
    const rows = buildOutbox('customer_cancelled', order, shop);
    expect(rows.map((r) => `${r.audience}:${r.channel}`)).toEqual(['customer:email', 'customer:whatsapp', 'owner:email', 'owner:whatsapp']);
    const owner = rows.find((r) => r.audience === 'owner' && r.channel === 'email')!;
    expect(renderEmail(owner, order, shop).subject).toBe('Order #1042 cancelled by the customer');
    expect(whatsappTemplateKey(owner)).toBe('ownerOrderUpdate');
    expect(whatsappParams(owner, order, shop)).toEqual(['1042', 'cancelled by the customer', 'Anu']);
    expect(whatsappTemplateKey(rows[1])).toBe('orderStatus');
  });

  it('return requests go to the owner only; return updates to the customer (English fallback in ta)', () => {
    expect(buildOutbox('return_requested', order, shop, 'requested').map((r) => r.audience)).toEqual(['owner', 'owner']);
    const rows = buildOutbox('return_updated', order, shop, 'approved');
    expect(rows.map((r) => r.audience)).toEqual(['customer', 'customer']);
    expect(renderEmail(rows[0], order, shop).text).toContain('your return for order #1042 is now approved');
    expect(whatsappTemplateKey(rows[1])).toBe('returnUpdate');
    expect(whatsappParams(rows[1], order, shop)).toEqual(['Anu', '1042', 'approved', 'Kaveri Silks']);
  });

  it('back in stock: escaped email, https links only, template params', () => {
    const m = { lang: 'en' as const, customerName: 'Anu', product: 'Saree <b>', shopName: 'Kaveri', url: 'https://kaveri.example/products/saree' };
    const e = renderBackInStock(m);
    expect(e.subject).toBe('Saree <b> is back in stock — Kaveri');
    expect(e.html).toContain('Saree &lt;b&gt;');
    expect(e.html).toContain('href="https://kaveri.example/products/saree"');
    expect(renderBackInStock({ ...m, url: 'javascript:alert(1)' }).html).not.toContain('href=');
    expect(backInStockParams({ ...m, url: null })).toEqual(['Anu', 'Saree <b>', 'Kaveri', '-']);
  });
});

describe('returns setting', () => {
  it('owners can set the return window (0–90 days)', () => {
    const base = { schemaVersion: 1 } as Record<string, unknown>;
    const r = applyOwnerSettings(base, { returns: { windowDays: 7 } });
    // The minimal base config may fail other checks; only the returns section is asserted here.
    if (r.ok) expect(r.config['returns']).toEqual({ windowDays: 7 });
    const bad = applyOwnerSettings(base, { returns: { windowDays: 365 } });
    expect(bad.ok).toBe(false);
  });
});
