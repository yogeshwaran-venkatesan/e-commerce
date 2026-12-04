import { Injectable, Injector, PLATFORM_ID, afterNextRender, computed, effect, inject, signal, untracked } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { AuthService } from '../auth/auth.service';
import { ShopConfigService } from '../config/shop-config.service';
import type { ProductSummary } from '../models/catalog';
import { CatalogService } from '../data/catalog.service';
import { WishlistService } from '../data/wishlist.service';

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
 * Sign-in merge (pure, tested): this device's saved items come first (they are the most
 * recent intent), then the account's. `upload` = local items the account does not have yet.
 */
export function mergeWishlists(local: readonly string[], account: readonly string[]): { merged: string[]; upload: string[] } {
  const merged = cleanWishlist([...local, ...account]);
  const have = new Set(account);
  return { merged, upload: merged.filter((s) => !have.has(s)) };
}

/**
 * Headless wishlist ("saved for later") shared by every skin.
 *  - Guests: localStorage per shop (`angadi-wishlist:<shop>`).
 *  - Signed-in customers: the `wishlists` table (WishlistService). At sign-in this device's
 *    items are merged into the account and the local copy is cleared (so a shared device
 *    does not keep them after sign-out).
 * Respects `features.wishlist`: when off, `enabled()` is false and skins hide hearts, badges
 * and links (the /wishlist route redirects home). Never rendered on the server (always empty).
 */
@Injectable({ providedIn: 'root' })
export class WishlistStore {
  private readonly shop = inject(ShopConfigService);
  private readonly catalog = inject(CatalogService);
  private readonly auth = inject(AuthService);
  private readonly api = inject(WishlistService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly injector = inject(Injector);

  /** The shop has the wishlist feature switched on. */
  readonly enabled = computed(() => this.shop.config()?.features.wishlist ?? false);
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

  /** Customer whose account list is shown (null = guest, localStorage). */
  private syncedCustomerId: string | null = null;

  constructor() {
    if (!this.isBrowser) return;
    // Read storage only after the first render, so hydration sees the same (empty) state
    // the server rendered; badges and hearts then update.
    afterNextRender(() => {
      this.slugs.set(this.readLocal());
      this.ready.set(true);
      effect(
        () => {
          const id = this.auth.customer()?.id ?? null;
          untracked(() => void this.onCustomerChanged(id));
        },
        { injector: this.injector },
      );
    });
  }


  has(slug: string | null | undefined): boolean {
    return !!slug && this.set().has(slug);
  }

  toggle(slug: string): boolean {
    const added = !this.has(slug);
    const next = added ? [slug, ...this.slugs()] : this.slugs().filter((s) => s !== slug);
    this.slugs.set(cleanWishlist(next));
    if (!added) this.products.update((list) => list.filter((p) => p.slug !== slug));
    const customerId = this.syncedCustomerId;
    if (customerId) {
      const write = added ? this.api.add(customerId, [slug]) : this.api.remove(customerId, slug);
      // Optimistic: on failure put the previous state back.
      write.catch((err) => {
        console.error('[WishlistStore] sync failed', err);
        if (this.syncedCustomerId === customerId) this.slugs.set(cleanWishlist(added ? this.slugs().filter((s) => s !== slug) : [slug, ...this.slugs()]));
      });
    } else {
      this.writeLocal(this.slugs());
    }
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

  private async onCustomerChanged(customerId: string | null): Promise<void> {
    if (customerId === this.syncedCustomerId) return;
    if (!customerId) {
      // Signed out: back to this device's (guest) list.
      this.syncedCustomerId = null;
      this.slugs.set(this.readLocal());
      return;
    }
    if (!this.enabled()) return;
    try {
      const account = await this.api.list(customerId);
      const { merged, upload } = mergeWishlists(this.readLocal(), account);
      if (upload.length) await this.api.add(customerId, upload);
      this.syncedCustomerId = customerId;
      this.slugs.set(merged);
      this.writeLocal([]);
    } catch (err) {
      // Keep working from this device; the next sign-in tries again.
      console.error('[WishlistStore] account sync failed', err);
    }
  }

  private readLocal(): string[] {
    const shop = this.shop.slug();
    if (!shop) return [];
    try {
      return cleanWishlist(JSON.parse(localStorage.getItem(this.key(shop)) ?? '[]'));
    } catch {
      return [];
    }
  }

  private writeLocal(slugs: string[]): void {
    const shop = this.shop.slug();
    if (!this.isBrowser || !shop) return;
    try {
      localStorage.setItem(this.key(shop), JSON.stringify(cleanWishlist(slugs)));
    } catch {
      /* storage full or blocked: keep the in-memory list */
    }
  }

  private key(shop: string): string {
    return `angadi-wishlist:${shop}`;
  }
}
