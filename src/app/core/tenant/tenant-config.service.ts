import { Injectable, computed, inject } from '@angular/core';
import { ShopConfigService } from '../config/shop-config.service';
import { LanguageService } from '../i18n/language.service';
import { toTenantConfig, type TenantConfig } from './tenant-config';

/**
 * The single place storefront skins read shop identity, tokens, preset and
 * feature flags from. It only DERIVES from ShopConfigService, which resolves
 * the shop on the server (host / env) and transfers it to the browser through
 * TransferState, so there is no hydration flicker and no second fetch.
 *
 * CSS variables are written by ThemeService during SSR (both the Tailwind names
 * and the spec names: --color-primary, --color-accent, --color-bg,
 * --color-surface, --radius-card, --radius-btn, --font-heading, --font-body).
 */
@Injectable({ providedIn: 'root' })
export class TenantConfigService {
  private readonly shop = inject(ShopConfigService);
  private readonly language = inject(LanguageService);

  /** Current tenant, or null when no shop matched the request. */
  readonly config = computed<TenantConfig | null>(() => {
    const cfg = this.shop.config();
    return cfg ? toTenantConfig(cfg, this.shop.shopId(), this.language.current()) : null;
  });

  readonly preset = computed(() => this.config()?.layout_preset ?? null);
  readonly features = computed(() => this.config()?.features ?? null);
}
