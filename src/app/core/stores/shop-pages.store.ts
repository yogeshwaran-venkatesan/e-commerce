import { Injectable, inject, signal } from '@angular/core';
import { ShopConfigService } from '../config/shop-config.service';
import { ShopPagesService, type PublishedPage, type PublishedPageLink } from '../data/shop-pages.service';
import type { PolicySlug } from '../content/policy-text';
import { SsrDataCache } from './ssr-data-cache';

/**
 * Published policy pages for the footer, checkout and /pages/:slug. The link list is loaded once
 * per app (per request on the server) and SSR-cached, so hydration renders the same links.
 * A failure just means no links (pages are optional).
 */
@Injectable({ providedIn: 'root' })
export class ShopPagesStore {
  private readonly api = inject(ShopPagesService);
  private readonly shop = inject(ShopConfigService);
  private readonly cache = inject(SsrDataCache);
  private linksLoading: Promise<void> | null = null;

  readonly links = signal<PublishedPageLink[]>([]);
  readonly page = signal<PublishedPage | null>(null);
  readonly pageState = signal<'idle' | 'loading' | 'ready' | 'not_found' | 'error'>('idle');

  /** Footer / checkout links. Safe to call from many components: loads once. */
  loadLinks(): Promise<void> {
    if (!this.shop.shopId()) return Promise.resolve();
    const hit = this.cache.take<PublishedPageLink[]>('pages:published');
    if (hit) {
      this.links.set(hit.value);
      this.linksLoading = Promise.resolve();
    }
    this.linksLoading ??= this.cache
      .get('pages:published', () => this.api.listPublished().catch(() => [] as PublishedPageLink[]))
      .then((list) => this.links.set(list));
    return this.linksLoading;
  }

  hasLink(slug: PolicySlug): boolean {
    return this.links().some((l) => l.slug === slug);
  }

  /** One page for /pages/:slug ('not_found' when missing or not published). */
  async loadPage(slug: PolicySlug): Promise<void> {
    if (!this.shop.shopId()) {
      this.page.set(null);
      this.pageState.set('not_found');
      return;
    }
    const key = `page:${slug}`;
    const hit = this.cache.take<PublishedPage | null>(key);
    if (hit) return this.setPage(hit.value);
    if (this.page()?.slug !== slug) this.pageState.set('loading');
    try {
      this.setPage(await this.cache.get(key, () => this.api.getPublished(slug)));
    } catch (err) {
      console.error('[ShopPagesStore] page failed', err);
      this.pageState.set('error');
    }
  }

  private setPage(p: PublishedPage | null): void {
    this.page.set(p);
    this.pageState.set(p ? 'ready' : 'not_found');
  }
}
