import { Injectable, inject, signal } from '@angular/core';
import { ShopConfigService } from '../core/config/shop-config.service';
import { loadSkin, type LayoutSkin } from './layout-registry';

/**
 * Holds the active skin for the current shop. `init()` runs in the app
 * initializer (server AND browser) so the skin's lazy chunk is loaded before the
 * first render — SSR output and hydration use the same components, no flicker.
 */
@Injectable({ providedIn: 'root' })
export class LayoutService {
  private readonly shop = inject(ShopConfigService);
  private readonly _skin = signal<LayoutSkin | null>(null);
  readonly skin = this._skin.asReadonly();

  async init(): Promise<void> {
    const cfg = this.shop.config();
    if (!cfg) return;
    this._skin.set(await loadSkin(cfg.layout.preset));
  }
}
