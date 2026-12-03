import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguageService } from '../../../core/i18n/language.service';

/** Segmented en / ta / ml switcher. Shows only the languages the shop enabled. */
@Component({
  selector: 'app-language-switcher',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (language.available().length > 1) {
      <div role="group" [attr.aria-label]="'common.language.label' | translate"
           class="inline-flex rounded-full border border-line bg-surface p-0.5 text-sm">
        @for (lang of language.available(); track lang) {
          <button type="button" [attr.lang]="lang" [attr.aria-pressed]="language.current() === lang"
                  (click)="language.use(lang)"
                  class="min-h-9 rounded-full px-3 transition-colors"
                  [class]="language.current() === lang ? 'bg-primary text-primary-contrast' : 'text-muted hover:text-ink'">
            {{ 'common.language.names.' + lang | translate }}
          </button>
        }
      </div>
    }
  `,
})
export class LanguageSwitcher {
  protected readonly language = inject(LanguageService);
}
