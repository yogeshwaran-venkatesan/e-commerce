import type { Product, ProductSummary, ProductVariant } from '../../core/models/catalog';

/**
 * Layout E data helpers (pure). A "crate" is any product whose variants carry a
 * `frequency` option (e.g. Weekly / Monthly) — no slugs are hard-coded, so any
 * subscription shop's catalogue works. Everything else is an item preference.
 */
export const FREQUENCY_OPTION = 'frequency';

export function isCrate(p: ProductSummary): boolean {
  return !!p.defaultVariant && FREQUENCY_OPTION in p.defaultVariant.options;
}

/** Crates sorted by price (cheapest first), de-duplicated by id. */
export function cratesOf(products: readonly ProductSummary[]): ProductSummary[] {
  const seen = new Set<string>();
  return products
    .filter((p) => isCrate(p) && !seen.has(p.id) && seen.add(p.id))
    .sort((a, b) => a.price - b.price);
}

export type Cadence = 'weekly' | 'monthly';

/** Interprets a frequency option value. Data is free text; anything not "week…" is monthly. */
export function cadenceOf(value: string | null | undefined): Cadence {
  return value && /week|வார|ആഴ്ച/i.test(value) ? 'weekly' : 'monthly';
}

/** The variant of a crate for a cadence, if the crate offers it. */
export function variantFor(product: Product | null | undefined, cadence: Cadence): ProductVariant | null {
  return product?.variants.find((v) => cadenceOf(v.options[FREQUENCY_OPTION]) === cadence) ?? null;
}

/** ISO yyyy-mm-dd in local time (calendar cells, comparisons). */
export function isoDay(d: Date): string {
  const m = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/**
 * Delivery dates inside [from, to] for a cadence starting at `first`:
 * weekly = every 7 days, monthly = same day-of-month (clamped to month end).
 */
export function deliveryDates(first: Date, cadence: Cadence, from: Date, to: Date): Set<string> {
  const out = new Set<string>();
  const end = to.getTime();
  for (let i = 0; i < 400; i++) {
    let d: Date;
    if (cadence === 'weekly') {
      d = new Date(first.getFullYear(), first.getMonth(), first.getDate() + i * 7);
    } else {
      const y = first.getFullYear();
      const m = first.getMonth() + i;
      const last = new Date(y, m + 1, 0).getDate();
      d = new Date(y, m, Math.min(first.getDate(), last));
    }
    if (d.getTime() > end) break;
    if (d.getTime() >= from.getTime()) out.add(isoDay(d));
  }
  return out;
}

/** 6×7 calendar grid (Sunday first) for the month containing `month`; null = padding cell. */
export function monthGrid(month: Date): Array<Date | null> {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells: Array<Date | null> = Array.from({ length: first.getDay() }, () => null);
  for (let d = 1; d <= days; d++) cells.push(new Date(month.getFullYear(), month.getMonth(), d));
  while (cells.length % 7) cells.push(null);
  return cells;
}
