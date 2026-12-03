import { Injectable, inject } from '@angular/core';
import { TranslateLoader, type TranslationObject } from '@ngx-translate/core';
import { from, type Observable } from 'rxjs';
import { loadTranslations } from '../../../i18n';
import { LANGUAGES, type Language } from '../config/shop-config.model';
import { ShopConfigService } from '../config/shop-config.service';

/**
 * ngx-translate loader backed by bundled JSON (SSR-safe, no HTTP). Loads only the
 * active language, and of the per-layout namespaces only the shop's own skin.
 */
@Injectable()
export class BundledTranslateLoader implements TranslateLoader {
  private readonly shop = inject(ShopConfigService);

  getTranslation(lang: string): Observable<TranslationObject> {
    const safe: Language = (LANGUAGES as readonly string[]).includes(lang) ? (lang as Language) : 'en';
    const preset = this.shop.config()?.layout.preset ?? null;
    return from(loadTranslations(safe, preset) as Promise<TranslationObject>);
  }
}
