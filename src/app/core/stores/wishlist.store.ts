import { Injectable, PLATFORM_ID, afterNextRender, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { ShopConfigService } from '../config/shop-config.service';
import type { ProductSummary } from '../models/catalog';
import { CatalogService } from '../data/catalog.service';

/** Most products one wishlist keeps (oldest are dropped first). */
export const MAX_WISHLIST = 60;
const SLUG = /^[a-z0-9][a-z0-9-]{0,98}[a-z0-9]$/;

/** Keeps only valid, unique product slugs, newest first, capped at MAX_WISHLIST. Pure (tested). */
export function cleanWishlist(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const v of value) if (typeof v === 'string' && SLUG.test(v) && !out.includes(v)) out.push(v);
  return out.slice(0, MAX_WISHLIST);
}

/**
 * Headless wishlist ("saved for later") shared by every skin. Stored per shop in
 * localStorage (`angadi-wishlist:<shop>`), so it works without an account; Batch 3 syncs
 * it to the customer's account after login. Never rendered on the server (always empty there).
 */
@Injectable({ providedIn: 'root' })
export class WishlistStore {
  private readonly shop = inject(ShopConfigService);
  private readonly catalog = inject(CatalogService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  /** Saved product slugs, newest first. */
  readonly slugs = signal<string[]>([]);
  readonly count = computed(() => this.slugs().length);
  /** True once the saved list has been read from storage (browser only). */
  readonly ready = signal(false);
  private readonly set = computed(() => new Set(this.slugs()));

  /** Products for the wishlist page (loaded on demand). */
  readonly products = signal<ProductSummary[]>([]);
  readonly loading = signal(false);
  readonly loadError = signal(false);

  constructor() {
    if (!this.isBrowser) return;
    // Read storage only after the first render, so hydration sees the same (empty) state
    // the server rendered; badges and hearts then update.
    afterNextRender(() => {
      const shop = this.shop.slug();
      if (!shop) return this.ready.set(true);
      try {
        this.slugs.set(cleanWishlist(JSON.parse(localStorage.getItem(this.key(shop)) ?? '[]')));
      } catch {
        this.slugs.set([]);
      }
      this.ready.set(true);
    });
  }

  has(slug: string | null | undefined): boolean {
    return !!slug && this.set().has(slug);
  }

  toggle(slug: string): boolean {
    const added = !this.has(slug);
    this.write(added ? [slug, ...this.slugs()] : this.slugs().filter((s) => s !== slug));
    if (!added) this.products.update((list) => list.filter((p) => p.slug !== slug));
    return added;
  }

  remove(slug: string): void {
    if (this.has(slug)) this.toggle(slug);
  }

  /** Loads the saved products (in saved order). Products no longer sold simply drop out. */
  async loadProducts(): Promise<void> {
    const slugs = this.slugs();
    if (!slugs.length) {
      this.products.set([]);
      return;
    }
    this.loading.set(true);
    this.loadError.set(false);
    try {
      const page = await this.catalog.listProducts({ slugs, pageSize: MAX_WISHLIST });
      const order = new Map(slugs.map((s, i) => [s, i]));
      this.products.set([...page.items].sort((a, b) => (order.get(a.slug) ?? 0) - (order.get(b.slug) ?? 0)));
    } catch {
      this.loadError.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  private write(slugs: string[]): void {
    const clean = cleanWishlist(slugs);
    this.slugs.set(clean);
    const shop = this.shop.slug();
    if (!this.isBrowser || !shop) return;
    try {
      localStorage.setItem(this.key(shop), JSON.stringify(clean));
    } catch {
      /* storage full or blocked: keep the in-memory list */
    }
  }

  private key(shop: string): string {
    return `angadi-wishlist:${shop}`;
  }
}
