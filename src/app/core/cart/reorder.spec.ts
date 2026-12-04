import type { Product, ProductVariant } from '../models/catalog';
import type { OrderItem } from '../models/commerce';
import { planReorder } from './reorder';

const V1 = '00000000-0000-4000-8000-000000000001';
const V2 = '00000000-0000-4000-8000-000000000002';
const V3 = '00000000-0000-4000-8000-000000000003';

function variant(id: string, quantity: number): ProductVariant {
  return { id, sku: id.slice(-3), options: {}, price: 1000, stock: { quantity, lowStockThreshold: 2, status: quantity > 0 ? 'in_stock' : 'out_of_stock' } };
}

function product(variants: ProductVariant[]): Product {
  return { variants } as unknown as Product;
}

function item(variantId: string | null, quantity: number, name = variantId ?? 'gone'): OrderItem {
  return { productId: null, variantId, name: { en: name }, sku: '', options: {}, unitPrice: 1000, quantity, lineTotal: 1000 * quantity };
}

describe('planReorder', () => {
  it('adds available variants with their ordered quantity', () => {
    const plan = planReorder([item(V1, 2), item(V2, 1)], [product([variant(V1, 10), variant(V2, 5)])], []);
    expect(plan.add).toEqual([
      { variantId: V1, quantity: 2 },
      { variantId: V2, quantity: 1 },
    ]);
    expect(plan.skipped).toEqual([]);
    expect(plan.reduced).toEqual([]);
  });

  it('skips inactive/removed, out-of-stock and deleted-variant lines', () => {
    const plan = planReorder([item(V1, 1), item(V2, 1), item(null, 1, 'old')], [product([variant(V2, 0)])], []);
    expect(plan.add).toEqual([]);
    expect(plan.skipped.map((n) => n.en)).toEqual(['old', V1, V2]);
  });

  it('caps at stock minus what is already in the cart and reports it', () => {
    const plan = planReorder([item(V1, 5)], [product([variant(V1, 4)])], [{ variantId: V1, quantity: 1 }]);
    expect(plan.add).toEqual([{ variantId: V1, quantity: 3 }]);
    expect(plan.reduced.map((n) => n.en)).toEqual([V1]);
  });

  it('respects the 99-per-line limit', () => {
    const plan = planReorder([item(V1, 50)], [product([variant(V1, 500)])], [{ variantId: V1, quantity: 90 }]);
    expect(plan.add).toEqual([{ variantId: V1, quantity: 9 }]);
    const full = planReorder([item(V3, 1)], [product([variant(V3, 500)])], [{ variantId: V3, quantity: 99 }]);
    expect(full.add).toEqual([]);
    expect(full.skipped.map((n) => n.en)).toEqual([V3]);
  });

  it('sums duplicate variants in one order', () => {
    const plan = planReorder([item(V1, 1), item(V1, 2)], [product([variant(V1, 10)])], []);
    expect(plan.add).toEqual([{ variantId: V1, quantity: 3 }]);
  });
});
