import { Injectable, effect, inject, signal } from '@angular/core';
import type { ResolveFn } from '@angular/router';
import { TranslateService, type TranslationObject } from '@ngx-translate/core';
import { loadAdminTranslations } from '../../../i18n';
import type { Language } from '../../core/config/shop-config.model';
import { LanguageService } from '../../core/i18n/language.service';

/**
 * Admin panel text (namespaces admin, adminCatalog, adminMarketing, adminSettings, adminStock, adminPost) is loaded
 * only inside /admin, so shoppers never download it. The routes wait for it (adminI18nResolver,
 * on the server too); a language switch reloads it before the shell shows the page again.
 */
@Injectable({ providedIn: 'root' })
export class AdminI18n {
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);
  private readonly loaded = new Map<Language, Promise<void>>();
  /** False while the current language's admin text is loading. */
  readonly ready = signal(false);

  constructor() {
    effect(() => void this.ensure(this.language.current()));
  }

  ensure(lang: Language = this.language.current()): Promise<void> {
    let p = this.loaded.get(lang);
    if (!p) {
      this.ready.set(false);
      p = loadAdminTranslations(lang).then((dict) => this.translate.setTranslation(lang, dict as TranslationObject, true));
      this.loaded.set(lang, p);
    }
    return p.then(() => {
      if (lang === this.language.current()) this.ready.set(true);
    });
  }
}

export const adminI18nResolver: ResolveFn<boolean> = () =>
  inject(AdminI18n)
    .ensure()
    .then(() => true);
