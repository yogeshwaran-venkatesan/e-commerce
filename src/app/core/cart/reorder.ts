/**
 * "Buy again" planner (pure, unit-tested): which of an old order's lines can go back
 * into the cart now, and how many. Uses current product data (active variants + stock),
 * never the old order's prices. Money is not involved here — the cart reprices.
 */
import type { LocalizedText } from '../config/shop-config.model';
import type { Product } from '../models/catalog';
import type { CartLine, OrderItem } from '../models/commerce';
import { MAX_LINES, MAX_LINE_QUANTITY } from '../../../../supabase/functions/_shared/pricing';

export interface ReorderPlan {
  /** Lines to add (quantity to ADD on top of what is already in the cart). */
  add: CartLine[];
  /** Ordered items that cannot be added at all (inactive, removed or out of stock). */
  skipped: LocalizedText[];
  /** Items added with a smaller quantity than ordered (stock / per-line limit). */
  reduced: LocalizedText[];
}

export function planReorder(items: readonly OrderItem[], products: readonly Product[], cart: readonly CartLine[]): ReorderPlan {
  const variants = new Map<string, { stock: number }>();
  for (const p of products) for (const v of p.variants) variants.set(v.id, { stock: v.stock.quantity });
  const inCart = new Map(cart.map((l) => [l.variantId, l.quantity]));

  // The same variant may appear twice in an order (rare): sum it first.
  const wanted = new Map<string, { quantity: number; name: LocalizedText }>();
  const skipped: LocalizedText[] = [];
  for (const item of items) {
    if (!item.variantId || item.quantity <= 0) {
      skipped.push(item.name);
      continue;
    }
    const prev = wanted.get(item.variantId);
    wanted.set(item.variantId, { quantity: (prev?.quantity ?? 0) + item.quantity, name: item.name });
  }

  const add: CartLine[] = [];
  const reduced: LocalizedText[] = [];
  let lineCount = cart.length;
  for (const [variantId, { quantity, name }] of wanted) {
    const v = variants.get(variantId);
    if (!v || v.stock <= 0) {
      skipped.push(name);
      continue;
    }
    const already = inCart.get(variantId) ?? 0;
    if (!inCart.has(variantId) && lineCount >= MAX_LINES) {
      skipped.push(name);
      continue;
    }
    const cap = Math.min(v.stock, MAX_LINE_QUANTITY);
    const room = Math.max(0, cap - already);
    const qty = Math.min(quantity, room);
    if (qty <= 0) {
      // Already at the stock / per-line limit in the cart: nothing more can be added.
      skipped.push(name);
      continue;
    }
    if (qty < quantity) reduced.push(name);
    if (!inCart.has(variantId)) lineCount++;
    add.push({ variantId, quantity: qty });
  }
  return { add, skipped, reduced };
}
