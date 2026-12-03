import { Pipe, PipeTransform, inject } from '@angular/core';
import type { Language } from '../../core/config/shop-config.model';
import { LanguageService } from '../../core/i18n/language.service';

const formatters = new Map<string, Intl.NumberFormat>();

/**
 * Formats integer paise as Indian rupees in the current language's locale:
 * 129900 → "₹1,299", 12950 → "₹129.50". Whole rupees drop the ".00".
 * Indian digit grouping (₹1,29,900) is used for all three languages.
 */
export function formatMoney(paise: number | null | undefined, lang: Language = 'en'): string {
  if (paise === null || paise === undefined || !Number.isFinite(paise)) return '';
  const fraction = Math.abs(paise) % 100 === 0 ? 0 : 2;
  const key = `${lang}:${fraction}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat(`${lang}-IN`, {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: fraction,
      maximumFractionDigits: fraction,
      numberingSystem: 'latn',
    });
    formatters.set(key, f);
  }
  return f.format(paise / 100);
}

/** `{{ product.price | money }}` — re-evaluates when the language changes. */
@Pipe({ name: 'money', pure: false })
export class MoneyPipe implements PipeTransform {
  private readonly language = inject(LanguageService);

  transform(paise: number | null | undefined): string {
    return formatMoney(paise, this.language.current());
  }
}
