/**
 * Pure helpers for the product-list URL ⇄ query mapping and the category tree.
 * The URL (/products?q=…&category=…&sort=…&page=…) is the source of truth for
 * list filters, so lists are shareable, back-button friendly and SSR-rendered.
 */
import type { Category, ProductSort } from '../models/catalog';

export const PRODUCT_SORTS: readonly ProductSort[] = ['newest', 'popular', 'rating', 'price_asc', 'price_desc'];

export interface CatalogQuery {
  search: string;
  category: string | null;
  sort: ProductSort;
  /** 1-based */
  page: number;
  /** Price range in whole rupees (URL `min` / `max`); null = no bound. */
  min: number | null;
  max: number | null;
}

export const DEFAULT_CATALOG_QUERY: CatalogQuery = { search: '', category: null, sort: 'newest', page: 1, min: null, max: null };

/** Largest price bound accepted from the URL (₹1 crore). */
const MAX_RUPEES = 10_000_000;

/** A whole-rupee bound from untrusted input, or null. */
export function parseRupees(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(String(value).trim());
  return Number.isInteger(n) && n >= 0 && n <= MAX_RUPEES ? n : null;
}

type Params = Record<string, string | string[] | null | undefined>;

const first = (v: string | string[] | null | undefined): string => (Array.isArray(v) ? (v[0] ?? '') : (v ?? ''));

/** Untrusted URL params → a safe, normalised query. */
export function parseCatalogQuery(params: Params): CatalogQuery {
  const search = first(params['q']).trim().slice(0, 80);
  const category = first(params['category']).trim();
  const sort = first(params['sort']) as ProductSort;
  const page = Number.parseInt(first(params['page']), 10);
  let min = parseRupees(first(params['min']));
  let max = parseRupees(first(params['max']));
  if (min !== null && max !== null && min > max) [min, max] = [max, min];
  return {
    search,
    category: /^[a-z0-9][a-z0-9-]{0,78}[a-z0-9]$/.test(category) ? category : null,
    sort: PRODUCT_SORTS.includes(sort) ? sort : DEFAULT_CATALOG_QUERY.sort,
    page: Number.isInteger(page) && page >= 1 && page <= 10_000 ? page : 1,
    min,
    max,
  };
}

/** Query → URL params, omitting defaults so URLs stay short. */
export function toCatalogParams(q: CatalogQuery): Record<string, string | null> {
  return {
    q: q.search || null,
    category: q.category,
    sort: q.sort === DEFAULT_CATALOG_QUERY.sort ? null : q.sort,
    page: q.page > 1 ? String(q.page) : null,
    min: q.min !== null ? String(q.min) : null,
    max: q.max !== null ? String(q.max) : null,
  };
}

export function catalogQueryKey(q: CatalogQuery, pageSize: number): string {
  return `list:${q.category ?? '*'}:${q.sort}:${q.page}:${pageSize}:${q.min ?? ''}-${q.max ?? ''}:${q.search}`;
}

export interface CategoryNode extends Category {
  children: CategoryNode[];
}

/** Flat categories → tree (sorted by sortOrder). Orphans (missing parent) become roots. */
export function buildCategoryTree(categories: readonly Category[]): CategoryNode[] {
  const nodes = new Map<string, CategoryNode>();
  for (const c of [...categories].sort((a, b) => a.sortOrder - b.sortOrder)) nodes.set(c.id, { ...c, children: [] });
  const roots: CategoryNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.parentId ? nodes.get(node.parentId) : undefined;
    if (parent && parent !== node) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
}
