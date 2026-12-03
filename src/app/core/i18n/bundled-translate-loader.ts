import { Injectable } from '@angular/core';
import { TranslateLoader, type TranslationObject } from '@ngx-translate/core';
import { from, type Observable } from 'rxjs';
import { loadTranslations } from '../../../i18n';
import { LANGUAGES, type Language } from '../config/shop-config.model';

/** ngx-translate loader backed by bundled JSON (SSR-safe, no HTTP). */
@Injectable()
export class BundledTranslateLoader implements TranslateLoader {
  getTranslation(lang: string): Observable<TranslationObject> {
    const safe: Language = (LANGUAGES as readonly string[]).includes(lang) ? (lang as Language) : 'en';
    return from(loadTranslations(safe) as Promise<TranslationObject>);
  }
}
