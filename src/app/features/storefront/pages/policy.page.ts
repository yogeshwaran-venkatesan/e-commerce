import { ChangeDetectionStrategy, Component, DestroyRef, RESPONSE_INIT, computed, effect, inject, input, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { LucideFileX } from '@lucide/angular';
import { isPolicySlug, parsePolicyText } from '../../../core/content/policy-text';
import { LanguageService } from '../../../core/i18n/language.service';
import { SeoService } from '../../../core/seo/seo.service';
import { CatalogStore } from '../../../core/stores/catalog.store';
import { ShopPagesStore } from '../../../core/stores/shop-pages.store';

/**
 * Route "/pages/:slug" (terms, privacy, refund, shipping, about — every skin, theme tokens only).
 * Shows the shop's PUBLISHED page in the current language (English fallback). The owner's light
 * format is parsed into headings / paragraphs / lists and rendered with text bindings only (never
 * innerHTML). Missing or unpublished pages show "Page not found" (HTTP 404 during SSR).
 */
@Component({
  selector: 'app-policy-page',
  imports: [RouterLink, DatePipe, TranslatePipe, LucideFileX],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      @switch (state()) {
        @case ('ready') {
          <article>
            <h1 class="font-heading text-2xl font-bold text-ink sm:text-3xl">{{ title() }}</h1>
            @if (store.page()?.updatedAt; as at) {
              <p class="mt-2 text-xs text-muted">{{ 'postPurchase.pages.updated' | translate: { date: (at | date: 'mediumDate') } }}</p>
            }
            <div class="mt-6 space-y-4 text-[15px] leading-relaxed text-ink">
              @for (b of blocks(); track $index) {
                @switch (b.type) {
                  @case ('h2') {
                    <h2 class="pt-2 font-heading text-lg font-semibold text-ink">{{ b.text }}</h2>
                  }
                  @case ('ul') {
                    <ul class="list-disc space-y-1 ps-6">
                      @for (item of b.items; track $index) {
                        <li>{{ item }}</li>
                      }
                    </ul>
                  }
                  @default {
                    <p class="whitespace-pre-line">{{ b.text }}</p>
                  }
                }
              }
            </div>
          </article>
        }
        @case ('error') {
          <div class="rounded-card border border-line bg-surface p-6 text-center">
            <p class="text-sm text-ink">{{ 'postPurchase.pages.loadError' | translate }}</p>
            <button type="button" class="mt-4 inline-flex h-10 items-center rounded-btn border border-line px-5 text-sm font-semibold text-ink hover:bg-canvas" (click)="reload()">
              {{ 'postPurchase.pages.retry' | translate }}
            </button>
          </div>
        }
        @case ('not_found') {
          <div class="mx-auto flex max-w-md flex-col items-center py-10 text-center">
            <span class="grid size-14 place-items-center rounded-full bg-canvas text-muted"><svg lucideFileX [size]="26" aria-hidden="true"></svg></span>
            <h1 class="mt-4 font-heading text-2xl font-semibold text-ink">{{ 'postPurchase.pages.notFoundTitle' | translate }}</h1>
            <p class="mt-2 text-muted">{{ 'postPurchase.pages.notFoundBody' | translate }}</p>
            <a routerLink="/" class="mt-6 inline-flex h-11 items-center rounded-btn bg-primary px-5 text-sm font-semibold text-primary-contrast hover:opacity-90">
              {{ 'postPurchase.pages.backHome' | translate }}
            </a>
          </div>
        }
        @default {
          <div class="space-y-4" aria-hidden="true">
            <div class="skeleton h-9 w-2/3 rounded-card"></div>
            <div class="skeleton h-4 rounded-card"></div>
            <div class="skeleton h-4 w-5/6 rounded-card"></div>
            <div class="skeleton h-4 w-4/6 rounded-card"></div>
          </div>
        }
      }
    </div>
  `,
})
export class PolicyPage {
  /** Route param (component input binding). */
  readonly slug = input.required<string>();

  protected readonly store = inject(ShopPagesStore);
  private readonly language = inject(LanguageService);

  /** An unknown slug is "not found" without asking the database. */
  protected readonly state = computed(() => (isPolicySlug(this.slug()) ? this.store.pageState() : 'not_found'));
  protected readonly title = computed(() => {
    this.language.current();
    const p = this.store.page();
    return p ? this.language.text(p.title) : '';
  });
  protected readonly blocks = computed(() => {
    this.language.current();
    const p = this.store.page();
    return p ? parsePolicyText(this.language.text(p.body)) : [];
  });

  constructor() {
    const seo = inject(SeoService);
    const translate = inject(TranslateService);
    const responseInit = inject(RESPONSE_INIT, { optional: true });
    seo.resetOnDestroy(inject(DestroyRef));
    void inject(CatalogStore).ensureCategories(); // header/footer menus

    effect(() => {
      const slug = this.slug();
      untracked(() => {
        if (isPolicySlug(slug)) void this.store.loadPage(slug);
      });
    });

    effect(() => {
      const state = this.state();
      this.language.current();
      if (state === 'not_found') {
        if (responseInit) responseInit.status = 404;
        seo.setPage(translate.instant('postPurchase.pages.notFoundTitle'), '');
      } else if (state === 'ready' && this.store.page()?.slug === this.slug()) {
        const first = this.blocks().find((b) => b.type === 'p');
        seo.setPage(this.title(), first && first.type === 'p' ? first.text : '');
      }
    });
  }

  protected reload(): void {
    const slug = this.slug();
    if (isPolicySlug(slug)) void this.store.loadPage(slug);
  }
}
