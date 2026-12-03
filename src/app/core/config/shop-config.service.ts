import { Injectable, PLATFORM_ID, RESPONSE_INIT, TransferState, computed, inject, makeStateKey, signal } from '@angular/core';
import { isPlatformServer } from '@angular/common';
import { RUNTIME_CONFIG } from './runtime-config';
import { SHOP_CONFIG_SOURCE, type LoadedShop } from './shop-config-source';
import type { ShopConfig } from './shop-config.model';

const SHOP_KEY = makeStateKey<LoadedShop | null>('angadi.shop');

/**
 * Holds the current shop (database id + validated config) for the whole app.
 *
 * Server: resolves it through SHOP_CONFIG_SOURCE (server-only provider, so zod and
 * other shops' configs never reach the browser) and transfers it.
 * Browser: reads the transferred value — no second fetch, no flash.
 *
 * Components and services read `config()` / `shopId()` and never hard-code shop details.
 */
@Injectable({ providedIn: 'root' })
export class ShopConfigService {
  private readonly runtime = inject(RUNTIME_CONFIG);
  private readonly state = inject(TransferState);
  private readonly isServer = isPlatformServer(inject(PLATFORM_ID));
  private readonly source = inject(SHOP_CONFIG_SOURCE, { optional: true });
  private readonly responseInit = inject(RESPONSE_INIT, { optional: true });

  private readonly _shop = signal<LoadedShop | null>(null);

  /** The current shop's config, or null if no shop matched this request. */
  readonly config = computed<ShopConfig | null>(() => this._shop()?.config ?? null);
  /** The shop's database id (null in file-config mode). */
  readonly shopId = computed<string | null>(() => this._shop()?.id ?? null);
  readonly slug = computed<string | null>(() => this._shop()?.config.slug ?? null);
  readonly hasShop = computed(() => this._shop() !== null);

  /** Run once from the app initializer. */
  async init(): Promise<void> {
    if (!this.isServer) {
      this._shop.set(this.state.get(SHOP_KEY, null));
      return;
    }

    const shop = await this.loadOnServer();
    this.state.set(SHOP_KEY, shop);
    this._shop.set(shop);
    if (!shop && this.responseInit) {
      this.responseInit.status = 404;
    }
  }

  /** For data services: the shop id, or a clear error if the app runs without a database. */
  requireShopId(): string {
    const id = this.shopId();
    if (!id) {
      throw new Error('No shop database id: set ANGADI_CONFIG_SOURCE=database and SUPABASE_URL/SUPABASE_ANON_KEY');
    }
    return id;
  }

  private async loadOnServer(): Promise<LoadedShop | null> {
    const slug = this.runtime.shopSlug;
    if (!slug || !this.source) return null;

    const shop = await this.source.load(slug);
    if (!shop) return null;
    if (shop.config.slug !== slug) {
      throw new Error(`Shop config slug mismatch: requested "${slug}", config says "${shop.config.slug}"`);
    }
    return shop;
  }
}
