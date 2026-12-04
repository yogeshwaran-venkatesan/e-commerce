import { Injectable, inject, signal } from '@angular/core';
import { ShopConfigService } from '../config/shop-config.service';
import { CatalogService } from '../data/catalog.service';
import type { Banner, PublicCoupon } from '../models/catalog';
import type { LoadState } from './catalog.store';
import { SsrDataCache } from './ssr-data-cache';

/**
 * Public offers for every skin: coupons the shop advertises (`is_public`), `offer`
 * banners (the /offers page) and `strip` banners (thin promo bar above the header on
 * home). SSR-cached and restored synchronously on hydration like CatalogStore.
 */
@Injectable({ providedIn: 'root' })
export class OffersStore {
  private readonly catalog = inject(CatalogService);
  private readonly shop = inject(ShopConfigService);
  private readonly cache = inject(SsrDataCache);

  readonly coupons = signal<PublicCoupon[]>([]);
  readonly couponsState = signal<LoadState>('idle');
  readonly offerBanners = signal<Banner[]>([]);
  readonly stripBanners = signal<Banner[]>([]);
  readonly pageState = signal<LoadState>('idle');

  /** Public coupons (cart drawer). Loaded once; errors just leave the list empty. */
  async loadCoupons(): Promise<void> {
    if (!this.shop.shopId() || this.couponsState() === 'ready' || this.couponsState() === 'loading') return;
    const hit = this.cache.take<PublicCoupon[]>('coupons:public');
    if (hit) {
      this.coupons.set(hit.value);
      this.couponsState.set('ready');
      return;
    }
    this.couponsState.set('loading');
    try {
      this.coupons.set(await this.cache.get('coupons:public', () => this.catalog.getPublicCoupons()));
      this.couponsState.set('ready');
    } catch (err) {
      console.error('[OffersStore] coupons failed', err);
      this.couponsState.set('error');
    }
  }

  /** The /offers page: public coupons + offer banners. */
  async loadPage(): Promise<void> {
    if (!this.shop.shopId()) return;
    const c = this.cache.take<PublicCoupon[]>('coupons:public');
    const b = this.cache.take<Banner[]>('banners:offer');
    if (c && b) {
      this.coupons.set(c.value);
      this.offerBanners.set(b.value);
      this.couponsState.set('ready');
      this.pageState.set('ready');
      return;
    }
    this.pageState.set('loading');
    try {
      const [coupons, banners] = await Promise.all([
        this.cache.get('coupons:public', () => this.catalog.getPublicCoupons()),
        this.cache.get('banners:offer', () => this.catalog.getBanners('offer')),
      ]);
      this.coupons.set(coupons);
      this.couponsState.set('ready');
      this.offerBanners.set(banners);
      this.pageState.set('ready');
    } catch (err) {
      console.error('[OffersStore] offers page failed', err);
      this.pageState.set('error');
    }
  }

  /** Thin promo strip above the header on home (skins with a hero). Failures hide it. */
  async loadStrip(): Promise<void> {
    if (!this.shop.shopId()) return;
    const hit = this.cache.take<Banner[]>('banners:strip');
    if (hit) {
      this.stripBanners.set(hit.value);
      return;
    }
    try {
      this.stripBanners.set(await this.cache.get('banners:strip', () => this.catalog.getBanners('strip')));
    } catch (err) {
      console.error('[OffersStore] strip failed', err);
      this.stripBanners.set([]);
    }
  }
}
