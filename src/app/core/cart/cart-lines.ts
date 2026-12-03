/** Pure cart-line operations (unit-tested). Quantities always stay within 1..MAX_LINE_QUANTITY. */
import type { CartLine } from '../models/commerce';
import { MAX_LINES, MAX_LINE_QUANTITY } from '../../../../supabase/functions/_shared/pricing';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function clampQuantity(q: number, max = MAX_LINE_QUANTITY): number {
  if (!Number.isFinite(q)) return 1;
  return Math.min(Math.max(Math.trunc(q), 1), Math.min(max, MAX_LINE_QUANTITY));
}

export function addToLines(lines: CartLine[], variantId: string, quantity: number, maxForVariant?: number): CartLine[] {
  const existing = lines.find((l) => l.variantId === variantId);
  if (existing) {
    return lines.map((l) => (l.variantId === variantId ? { ...l, quantity: clampQuantity(l.quantity + quantity, maxForVariant) } : l));
  }
  if (lines.length >= MAX_LINES) return lines;
  return [...lines, { variantId, quantity: clampQuantity(quantity, maxForVariant) }];
}

export function setLineQuantity(lines: CartLine[], variantId: string, quantity: number, maxForVariant?: number): CartLine[] {
  if (quantity <= 0) return lines.filter((l) => l.variantId !== variantId);
  return lines.map((l) => (l.variantId === variantId ? { ...l, quantity: clampQuantity(quantity, maxForVariant) } : l));
}

/** Guest cart merged into the server cart at sign-in: quantities add up, capped. */
export function mergeLines(server: CartLine[], guest: CartLine[]): CartLine[] {
  return guest.reduce((acc, g) => addToLines(acc, g.variantId, g.quantity), server);
}

/** Parses untrusted stored data (localStorage) into valid lines. */
export function parseStoredLines(raw: string | null): CartLine[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw) as unknown;
    if (!Array.isArray(data)) return [];
    const out: CartLine[] = [];
    for (const item of data.slice(0, MAX_LINES)) {
      const v = (item as CartLine)?.variantId;
      const q = (item as CartLine)?.quantity;
      if (typeof v === 'string' && UUID.test(v) && typeof q === 'number' && q > 0) {
        if (!out.some((l) => l.variantId === v)) out.push({ variantId: v, quantity: clampQuantity(q) });
      }
    }
    return out;
  } catch {
    return [];
  }
}
