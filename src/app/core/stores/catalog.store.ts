import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ShopConfigService } from '../config/shop-config.service';
import { CatalogService } from '../data/catalog.service';
import type { Banner, Category, Page, Product, ProductSort, ProductSummary, Review } from '../models/catalog';
import { SsrDataCache } from './ssr-data-cache';
import {
  DEFAULT_CATALOG_QUERY,
  buildCategoryTree,
  catalogQueryKey,
  toCatalogParams,
  type CatalogQuery,
} from './catalog-query';

export type LoadState = 'idle' | 'loading' | 'ready' | 'error';

const HOME_SECTION_SIZE = 8;
const RELATED_SIZE = 4;

/**
 * Headless catalog state shared by every storefront skin (PROJECT_GUIDE.md §5a).
 *
 * Pages (features/storefront/pages) call the load* methods from the route;
 * skins only READ these signals and call the intent methods (search,
 * selectCategory, setSort, goToPage), which update the URL. Skins never fetch.
 * All data comes from CatalogService (Supabase, RLS-scoped to this shop).
 */
@Injectable({ providedIn: 'root' })
export class CatalogStore {
  private readonly catalog = inject(CatalogService);
  private readonly shop = inject(ShopConfigService);
  private readonly cache = inject(SsrDataCache);
  private readonly router = inject(Router);

  // ── categories & home ─────────────────────────────────────────────────────
  readonly categories = signal<Category[]>([]);
  readonly categoryTree = computed(() => buildCategoryTree(this.categories()));
  readonly topCategories = computed(() => this.categories().filter((c) => !c.parentId));
  readonly banners = signal<Banner[]>([]);
  readonly featured = signal<ProductSummary[]>([]);
  readonly newArrivals = signal<ProductSummary[]>([]);
  readonly homeState = signal<LoadState>('idle');

  // ── product list ──────────────────────────────────────────────────────────
  readonly query = signal<CatalogQuery>(DEFAULT_CATALOG_QUERY);
  readonly page = signal<Page<ProductSummary> | null>(null);
  readonly products = computed(() => this.page()?.items ?? []);
  readonly listState = signal<LoadState>('idle');
  readonly activeCategory = computed(() => this.categories().find((c) => c.slug === this.query().category) ?? null);

  // ── product detail ────────────────────────────────────────────────────────
  readonly product = signal<Product | null>(null);
  readonly productState = signal<LoadState | 'not_found'>('idle');
  readonly reviews = signal<Review[]>([]);
  readonly related = signal<ProductSummary[]>([]);

  // ── extra full products (quick view, bundle comparison, …) keyed by slug ──
  readonly details = signal<Readonly<Record<string, Product>>>({});

  private listRequest = 0;
  private productRequest = 0;
  private lastPageSize = 24;
  private lastProductSlug: string | null = null;

  // ── loads (called by pages) ───────────────────────────────────────────────
  /** Categories only (for pages without catalog data, e.g. the wishlist): header/footer menus. */
  async ensureCategories(): Promise<void> {
    if (this.categories().length) return;
    if (!this.shop.shopId()) return;
    try {
      this.categories.set(await this.cache.get('categories', () => this.catalog.getCategories()));
    } catch {
      /* menus stay empty; the page itself still works */
    }
  }

  async loadHome(): Promise<void> {
    if (!this.shop.shopId()) return;
    // Hydration: restore exactly what the server rendered, synchronously.
    const c = this.cache.take<Category[]>('categories');
    const b = this.cache.take<Banner[]>('banners:hero');
    const f = this.cache.take<ProductSummary[]>('home:featured');
    const n = this.cache.take<ProductSummary[]>('home:new');
    if (c && b && f && n) {
      this.categories.set(c.value);
      this.banners.set(b.value);
      this.featured.set(f.value);
      this.newArrivals.set(n.value);
      this.homeState.set('ready');
      return;
    }
    this.homeState.set('loading');
    try {
      const [categories, banners, featured, newArrivals] = await Promise.all([
        this.cache.get('categories', () => this.catalog.getCategories()),
        this.cache.get('banners:hero', () => this.catalog.getBanners('hero')),
        this.cache.get('home:featured', async () => (await this.catalog.listProducts({ featured: true, pageSize: HOME_SECTION_SIZE, sort: 'popular' })).items),
        this.cache.get('home:new', async () => (await this.catalog.listProducts({ pageSize: HOME_SECTION_SIZE, sort: 'newest' })).items),
      ]);
      this.categories.set(categories);
      this.banners.set(banners);
      this.featured.set(featured);
      this.newArrivals.set(newArrivals);
      this.homeState.set('ready');
    } catch (err) {
      this.report('home', err);
      this.homeState.set('error');
    }
  }

  async loadList(query: CatalogQuery, pageSize: number): Promise<void> {
    if (!this.shop.shopId()) return;
    const request = ++this.listRequest;
    this.lastPageSize = pageSize;
    this.query.set(query);
    const c = this.cache.take<Category[]>('categories');
    const pg = this.cache.take<Page<ProductSummary>>(catalogQueryKey(query, pageSize));
    if (c && pg) {
      this.categories.set(c.value);
      this.page.set(pg.value);
      this.listState.set('ready');
      return;
    }
    this.listState.set('loading');
    try {
      const [categories, page] = await Promise.all([
        this.cache.get('categories', () => this.catalog.getCategories()),
        this.cache.get(catalogQueryKey(query, pageSize), () =>
          this.catalog.listProducts({
            search: query.search,
            categorySlug: query.category ?? undefined,
            sort: query.sort,
            page: query.page,
            pageSize,
            minPrice: query.min !== null ? query.min * 100 : undefined,
            maxPrice: query.max !== null ? query.max * 100 : undefined,
          }),
        ),
      ]);
      if (request !== this.listRequest) return; // a newer query won
      this.categories.set(categories);
      this.page.set(page);
      this.listState.set('ready');
    } catch (err) {
      if (request !== this.listRequest) return;
      this.report('list', err);
      this.listState.set('error');
    }
  }

  async loadProduct(slug: string): Promise<void> {
    if (!this.shop.shopId()) return;
    const request = ++this.productRequest;
    this.lastProductSlug = slug;
    if (this.restoreProduct(slug)) return;
    this.productState.set('loading');
    this.reviews.set([]);
    this.related.set([]);
    try {
      const [product, categories] = await Promise.all([
        this.cache.get(`product:${slug}`, () => this.catalog.getProductBySlug(slug)),
        this.cache.get('categories', () => this.catalog.getCategories()),
      ]);
      if (request !== this.productRequest) return;
      this.categories.set(categories);
      this.product.set(product);
      if (!product) {
        this.productState.set('not_found');
        return;
      }
      const reviewsOn = this.shop.config()?.features.reviews ?? false;
      const [reviews, related] = await Promise.all([
        reviewsOn ? this.cache.get(`reviews:${product.id}`, () => this.catalog.getReviews(product.id)) : Promise.resolve([]),
        product.category
          ? this.cache.get(`related:${product.id}`, async () =>
              (await this.catalog.listProducts({ categorySlug: product.category!.slug, pageSize: RELATED_SIZE + 1 })).items
                .filter((p) => p.id !== product.id)
                .slice(0, RELATED_SIZE),
            )
          : Promise.resolve([]),
      ]);
      if (request !== this.productRequest) return;
      this.reviews.set(reviews);
      this.related.set(related);
      this.productState.set('ready');
    } catch (err) {
      if (request !== this.productRequest) return;
      this.report('product', err);
      this.productState.set('error');
    }
  }

  /** Reloads the published reviews of the shown product (after the shopper writes/edits one). */
  async refreshReviews(): Promise<void> {
    const product = this.product();
    if (!product) return;
    try {
      const reviews = await this.catalog.getReviews(product.id);
      if (this.product()?.id === product.id) this.reviews.set(reviews);
    } catch (err) {
      this.report('reviews', err);
    }
  }

  /** Synchronous hydration of the product page from SSR data. */
  private restoreProduct(slug: string): boolean {
    const p = this.cache.take<Product | null>(`product:${slug}`);
    if (!p) return false;
    const c = this.cache.take<Category[]>('categories');
    if (c) this.categories.set(c.value);
    this.product.set(p.value);
    if (!p.value) {
      this.productState.set('not_found');
      return true;
    }
    this.reviews.set(this.cache.take<Review[]>(`reviews:${p.value.id}`)?.value ?? []);
    this.related.set(this.cache.take<ProductSummary[]>(`related:${p.value.id}`)?.value ?? []);
    this.productState.set('ready');
    return true;
  }

  /**
   * Loads full products (description, all variants) for overlays and comparisons
   * — e.g. Layout B's quick view, Layout D's Standard-vs-Deluxe table. Results land
   * in `details`. Server-rendered and restored synchronously on hydration like
   * every other load, so calling it from a skin's constructor is SSR-safe.
   */
  async ensureProducts(slugs: readonly string[]): Promise<void> {
    if (!this.shop.shopId()) return;
    const missing = [...new Set(slugs)].filter((s) => s && !this.details()[s]).slice(0, 12);
    if (!missing.length) return;
    const restored: Record<string, Product> = {};
    const toFetch: string[] = [];
    for (const slug of missing) {
      const hit = this.cache.take<Product | null>(`detail:${slug}`);
      if (hit) {
        if (hit.value) restored[slug] = hit.value;
      } else {
        toFetch.push(slug);
      }
    }
    if (Object.keys(restored).length) this.details.update((d) => ({ ...d, ...restored }));
    if (!toFetch.length) return;
    try {
      const loaded = await Promise.all(toFetch.map((slug) => this.cache.get(`detail:${slug}`, () => this.catalog.getProductBySlug(slug))));
      const found: Record<string, Product> = {};
      loaded.forEach((p, i) => {
        if (p) found[toFetch[i]] = p;
      });
      this.details.update((d) => ({ ...d, ...found }));
    } catch (err) {
      this.report('details', err);
    }
  }

  /** Retry after an error (skins' "Try again" buttons). */
  retryList(): Promise<void> {
    return this.loadList(this.query(), this.lastPageSize);
  }

  retryProduct(): Promise<void> {
    return this.lastProductSlug ? this.loadProduct(this.lastProductSlug) : Promise.resolve();
  }

  /** Live search suggestions (browser only, never cached): up to 6 matching products. */
  async suggest(term: string): Promise<ProductSummary[]> {
    const clean = term.trim().slice(0, 80);
    if (clean.length < 2) return [];
    try {
      return (await this.catalog.listProducts({ search: clean, pageSize: 6, sort: 'popular' })).items;
    } catch {
      return [];
    }
  }

  // ── intents (called by skins) — they change the URL; the page reloads data ──
  search(term: string): Promise<boolean> {
    return this.navigate({ ...this.query(), search: term.trim().slice(0, 80), page: 1 });
  }

  /** Price range in whole rupees; null clears a bound. */
  setPriceRange(min: number | null, max: number | null): Promise<boolean> {
    return this.navigate({ ...this.query(), min, max, page: 1 });
  }

  selectCategory(slug: string | null): Promise<boolean> {
    return this.navigate({ ...this.query(), category: slug, page: 1 });
  }

  setSort(sort: ProductSort): Promise<boolean> {
    return this.navigate({ ...this.query(), sort, page: 1 });
  }

  goToPage(page: number): Promise<boolean> {
    const max = this.page()?.pageCount ?? 1;
    return this.navigate({ ...this.query(), page: Math.min(Math.max(1, Math.trunc(page)), Math.max(1, max)) });
  }

  clearFilters(): Promise<boolean> {
    return this.navigate(DEFAULT_CATALOG_QUERY);
  }

  private navigate(q: CatalogQuery): Promise<boolean> {
    return this.router.navigate(['/products'], { queryParams: toCatalogParams(q) });
  }

  private report(where: string, err: unknown): void {
    console.error(`[CatalogStore] ${where} failed`, err);
  }
}
