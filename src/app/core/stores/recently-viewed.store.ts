import { Injectable, PLATFORM_ID, afterNextRender, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { ShopConfigService } from '../config/shop-config.service';
import { CatalogService } from '../data/catalog.service';
import type { ProductSummary } from '../models/catalog';
import { cleanWishlist } from './wishlist.store';

/** Most products the "Recently viewed" list keeps. */
export const MAX_RECENT = 12;

/** Valid, unique slugs, newest first, capped at MAX_RECENT. Pure (tested). */
export function cleanRecent(value: unknown): string[] {
  return cleanWishlist(value).slice(0, MAX_RECENT);
}

/** Moves (or adds) `slug` to the front. Pure (tested). */
export function pushRecent(list: readonly string[], slug: string): string[] {
  return cleanRecent([slug, ...list.filter((s) => s !== slug)]);
}

/**
 * Products this shopper opened recently, per shop in localStorage (`angadi-recent:<shop>`,
 * max 12). Browser only and read after the first render (like WishlistStore), so the
 * server and hydration both render it empty. Skins show it on the home page and under
 * related products on the detail page via the shared RecentlyViewedComponent.
 */
@Injectable({ providedIn: 'root' })
export class RecentlyViewedStore {
  private readonly shop = inject(ShopConfigService);
  private readonly catalog = inject(CatalogService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly slugs = signal<string[]>([]);
  readonly ready = signal(false);
  /** Loaded products in viewed order (products no longer sold drop out). */
  readonly products = signal<ProductSummary[]>([]);
  readonly count = computed(() => this.slugs().length);
  private loadedKey = '';
  /** A view recorded before storage was read (first page load): applied right after. */
  private pending: string | null = null;

  constructor() {
    if (!this.isBrowser) return;
    afterNextRender(() => {
      const shop = this.shop.slug();
      if (shop) {
        try {
          this.slugs.set(cleanRecent(JSON.parse(localStorage.getItem(this.key(shop)) ?? '[]')));
        } catch {
          this.slugs.set([]);
        }
      }
      this.ready.set(true);
      if (this.pending) {
        const slug = this.pending;
        this.pending = null;
        this.record(slug);
      }
    });
  }

  /** Called by the product page when a product is shown. */
  record(slug: string): void {
    if (!this.isBrowser || !slug) return;
    if (!this.ready()) {
      this.pending = slug;
      return;
    }
    this.slugs.set(pushRecent(this.slugs(), slug));
    const shop = this.shop.slug();
    if (!shop) return;
    try {
      localStorage.setItem(this.key(shop), JSON.stringify(this.slugs()));
    } catch {
      /* storage full or blocked */
    }
  }

  clear(): void {
    this.slugs.set([]);
    this.products.set([]);
    this.loadedKey = '';
    const shop = this.shop.slug();
    if (!this.isBrowser || !shop) return;
    try {
      localStorage.removeItem(this.key(shop));
    } catch {
      /* ignore */
    }
  }

  /** Loads product cards for the current list (no-op when already loaded). */
  async load(): Promise<void> {
    const slugs = this.slugs();
    const key = slugs.join(',');
    if (key === this.loadedKey) return;
    this.loadedKey = key;
    if (!slugs.length) {
      this.products.set([]);
      return;
    }
    try {
      const page = await this.catalog.listProducts({ slugs, pageSize: MAX_RECENT });
      if (this.loadedKey !== key) return;
      const order = new Map(slugs.map((s, i) => [s, i]));
      this.products.set([...page.items].sort((a, b) => (order.get(a.slug) ?? 0) - (order.get(b.slug) ?? 0)));
    } catch {
      this.loadedKey = '';
    }
  }

  private key(shop: string): string {
    return `angadi-recent:${shop}`;
  }
}
