import { Pipe, PipeTransform, inject } from '@angular/core';
import type { LocalizedText } from '../../core/config/shop-config.model';
import { LanguageService } from '../../core/i18n/language.service';

/**
 * `{{ product.name | localize }}` — picks the current language from a {en, ta?, ml?}
 * value (shop/product data), falling back to English. UI strings use `translate` instead.
 */
@Pipe({ name: 'localize', pure: false })
export class LocalizePipe implements PipeTransform {
  private readonly language = inject(LanguageService);

  transform(value: LocalizedText | null | undefined): string {
    return value ? this.language.text(value) : '';
  }
}
