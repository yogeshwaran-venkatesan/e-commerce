import { DOCUMENT, Injectable, PLATFORM_ID, REQUEST, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { LANGUAGES, type Language, type LocalizedText, localize } from '../config/shop-config.model';
import { ShopConfigService } from '../config/shop-config.service';
import { ThemeService } from '../theme/theme.service';

export const LANGUAGE_COOKIE = 'angadi_lang';

/**
 * Current UI language (en / ta / ml).
 * Order: the shopper's saved choice (cookie) → the shop's defaultLanguage → en.
 * The cookie is read on the server too, so SSR renders in the right language
 * and hydration doesn't flip text.
 */
@Injectable({ providedIn: 'root' })
export class LanguageService {
  private readonly translate = inject(TranslateService);
  private readonly shop = inject(ShopConfigService);
  private readonly theme = inject(ThemeService);
  private readonly doc = inject(DOCUMENT);
  private readonly request = inject(REQUEST, { optional: true });
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly _current = signal<Language>('en');
  readonly current = this._current.asReadonly();

  /** Languages this shop offers, in the shop's order. */
  readonly available = computed<readonly Language[]>(() => {
    const enabled = this.shop.config()?.i18n.enabledLanguages;
    return enabled?.length ? enabled : LANGUAGES;
  });

  async init(): Promise<void> {
    const saved = this.readCookie();
    const fallback = this.shop.config()?.i18n.defaultLanguage ?? 'en';
    const lang = saved && this.available().includes(saved) ? saved : fallback;
    await this.apply(lang, false);
  }

  async use(lang: Language): Promise<void> {
    if (!this.available().includes(lang) || lang === this._current()) return;
    await this.apply(lang, true);
  }

  /** Localize a config value (shop name, address, …) into the current language. */
  text(value: LocalizedText | undefined): string {
    return localize(value, this._current());
  }

  private async apply(lang: Language, persist: boolean): Promise<void> {
    this.translate.setFallbackLang('en');
    await firstValueFrom(this.translate.use(lang));
    this._current.set(lang);
    const cfg = this.shop.config();
    if (cfg) {
      this.theme.apply(cfg, lang);
    } else {
      this.doc.documentElement.lang = lang;
    }
    if (persist && this.isBrowser) {
      this.doc.cookie = `${LANGUAGE_COOKIE}=${lang}; Path=/; Max-Age=31536000; SameSite=Lax`;
    }
  }

  private readCookie(): Language | null {
    const raw = this.isBrowser ? this.doc.cookie : (this.request?.headers.get('cookie') ?? '');
    const match = raw.match(new RegExp(`(?:^|;\\s*)${LANGUAGE_COOKIE}=([a-z]{2})`));
    const value = match?.[1];
    return value && (LANGUAGES as readonly string[]).includes(value) ? (value as Language) : null;
  }
}
