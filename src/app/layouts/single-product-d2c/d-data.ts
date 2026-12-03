import type { ProductSummary } from '../../core/models/catalog';

/**
 * Data rules for Layout D (no slugs in code): a "bundle" is any product whose
 * default variant carries a `bundle` option (e.g. Standard / Deluxe).
 */
export function isBundle(p: ProductSummary): boolean {
  return !!p.defaultVariant && Object.prototype.hasOwnProperty.call(p.defaultVariant.options, 'bundle');
}

/** Bundle label ("Standard") or the product name's fallback. */
export function bundleLabel(p: ProductSummary): string | null {
  return p.defaultVariant?.options['bundle'] ?? null;
}

/** Hero product: the first featured bundle, else the first featured product, else anything. */
export function pickHero(featured: readonly ProductSummary[], fallback: readonly ProductSummary[] = []): ProductSummary | null {
  return featured.find(isBundle) ?? featured[0] ?? fallback.find(isBundle) ?? fallback[0] ?? null;
}

/** Unique by id, keeping order. */
export function uniqueProducts(...lists: ReadonlyArray<readonly ProductSummary[]>): ProductSummary[] {
  const seen = new Set<string>();
  const out: ProductSummary[] = [];
  for (const list of lists) for (const p of list) if (!seen.has(p.id)) (seen.add(p.id), out.push(p));
  return out;
}
