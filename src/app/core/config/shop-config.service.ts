import { Injectable, PLATFORM_ID, RESPONSE_INIT, TransferState, computed, inject, makeStateKey, signal } from '@angular/core';
import { isPlatformServer } from '@angular/common';
import { RUNTIME_CONFIG } from './runtime-config';
import { SHOP_CONFIG_SOURCE } from './shop-config-source';
import type { ShopConfig } from './shop-config.model';

const SHOP_CONFIG_KEY = makeStateKey<ShopConfig | null>('angadi.shopConfig');

/**
 * Holds the current shop's validated config for the whole app.
 *
 * Server: resolves the validated config through SHOP_CONFIG_SOURCE (server-only
 * provider, so zod and other shops' configs never reach the browser) and transfers it.
 * Browser: reads the transferred config — no second fetch, no flash.
 *
 * Components and services read `config()` and never hard-code shop details.
 */
@Injectable({ providedIn: 'root' })
export class ShopConfigService {
  private readonly runtime = inject(RUNTIME_CONFIG);
  private readonly state = inject(TransferState);
  private readonly isServer = isPlatformServer(inject(PLATFORM_ID));
  private readonly source = inject(SHOP_CONFIG_SOURCE, { optional: true });
  private readonly responseInit = inject(RESPONSE_INIT, { optional: true });

  private readonly _config = signal<ShopConfig | null>(null);

  /** The current shop's config, or null if no shop matched this request. */
  readonly config = this._config.asReadonly();
  readonly hasShop = computed(() => this._config() !== null);

  /** Run once from the app initializer. */
  async init(): Promise<void> {
    if (!this.isServer) {
      this._config.set(this.state.get(SHOP_CONFIG_KEY, null));
      return;
    }

    const cfg = await this.loadOnServer();
    this.state.set(SHOP_CONFIG_KEY, cfg);
    this._config.set(cfg);
    if (!cfg && this.responseInit) {
      this.responseInit.status = 404;
    }
  }

  private async loadOnServer(): Promise<ShopConfig | null> {
    const slug = this.runtime.shopSlug;
    if (!slug || !this.source) return null;

    // The source validates (and throws loudly on a broken config — never serve half a shop).
    const cfg = await this.source.load(slug);
    if (!cfg) return null;
    if (cfg.slug !== slug) {
      throw new Error(`Shop config slug mismatch: requested "${slug}", config says "${cfg.slug}"`);
    }
    return cfg;
  }
}
