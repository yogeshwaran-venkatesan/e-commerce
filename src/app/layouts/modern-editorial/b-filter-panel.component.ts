import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideCheck, LucideChevronDown, LucideSearch } from '@lucide/angular';
import type { ProductSort } from '../../core/models/catalog';
import { PRODUCT_SORTS } from '../../core/stores/catalog-query';
import { CatalogStore } from '../../core/stores/catalog.store';
import type { LocalizedText } from '../../core/config/shop-config.model';
import { LanguageService } from '../../core/i18n/language.service';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';

type Section = 'search' | 'category' | 'sort';

/**
 * Layout B home filter panel (prototype B, left column, w-64): minimal sections —
 * Search (field + quick searches), Filter (category checkboxes) and Sort
 * (checkbox-style options). Each section collapses with a chevron. Every choice
 * is real navigation to the product list through CatalogStore / router links.
 */
@Component({
  selector: 'app-b-filter-panel',
  imports: [RouterLink, TranslatePipe, LocalizePipe, LucideSearch, LucideChevronDown, LucideCheck],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <aside class="bg-canvas px-6 py-7 text-sm text-ink" [attr.aria-label]="'skinB.filters.title' | translate">
      <!-- Search -->
      <section class="pb-5">
        <h2 class="font-semibold">{{ 'skinB.filters.search' | translate }}</h2>
        <form role="search" class="mt-3" (submit)="search($event, q.value)">
          <label for="b-panel-search" class="sr-only">{{ 'storefront.search.label' | translate }}</label>
          <div class="flex items-center gap-2 border-b border-line pb-1.5 focus-within:border-ink">
            <svg lucideSearch [size]="15" [strokeWidth]="1.5" class="shrink-0 text-muted"></svg>
            <input #q id="b-panel-search" type="search" maxlength="80" enterkeyhint="search" [placeholder]="'skinB.filters.searchPlaceholder' | translate" class="min-w-0 flex-1 bg-transparent py-1 text-sm placeholder:text-muted focus:outline-none" />
          </div>
        </form>
        <ul class="mt-3 space-y-2">
          @for (c of catalog.topCategories().slice(0, 3); track c.id) {
            <li>
              <button type="button" class="inline-flex items-center gap-2 text-muted transition-colors hover:text-ink" (click)="quickSearch(c.name)">
                <svg lucideSearch [size]="14" [strokeWidth]="1.5"></svg>{{ c.name | localize }}
              </button>
            </li>
          }
        </ul>
      </section>

      <!-- Filter: categories -->
      <section class="border-t border-line py-5">
        <h2>
          <button type="button" class="flex w-full items-center justify-between font-semibold" [attr.aria-expanded]="open('category')" aria-controls="b-panel-category" (click)="toggle('category')">
            {{ 'skinB.filters.filter' | translate }}
            <svg lucideChevronDown [size]="16" [strokeWidth]="1.5" class="transition-transform duration-300" [class.rotate-180]="open('category')"></svg>
          </button>
        </h2>
        <div id="b-panel-category" class="grid transition-[grid-template-rows] duration-300 ease-out" [class]="open('category') ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'">
          <ul class="overflow-hidden" [attr.inert]="open('category') ? null : ''">
            @for (c of catalog.topCategories(); track c.id; let first = $first) {
              <li [class.mt-3]="first" class="mt-2.5">
                <a routerLink="/products" [queryParams]="{ category: c.slug }" class="group inline-flex items-center gap-2.5 text-muted transition-colors hover:text-ink">
                  <span class="grid size-4 place-items-center border border-line transition-colors group-hover:border-ink" aria-hidden="true"></span>
                  {{ c.name | localize }}
                </a>
              </li>
            }
          </ul>
        </div>
      </section>

      <!-- Sort -->
      <section class="border-t border-line pt-5">
        <h2>
          <button type="button" class="flex w-full items-center justify-between font-semibold" [attr.aria-expanded]="open('sort')" aria-controls="b-panel-sort" (click)="toggle('sort')">
            {{ 'skinB.filters.sort' | translate }}
            <svg lucideChevronDown [size]="16" [strokeWidth]="1.5" class="transition-transform duration-300" [class.rotate-180]="open('sort')"></svg>
          </button>
        </h2>
        <div id="b-panel-sort" class="grid transition-[grid-template-rows] duration-300 ease-out" [class]="open('sort') ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'">
          <ul class="overflow-hidden" [attr.inert]="open('sort') ? null : ''">
            @for (s of sorts; track s; let first = $first) {
              <li [class.mt-3]="first" class="mt-2.5">
                <a routerLink="/products" [queryParams]="{ sort: s }" class="group inline-flex items-center gap-2.5 text-muted transition-colors hover:text-ink">
                  <span class="grid size-4 place-items-center border border-line transition-colors group-hover:border-ink" aria-hidden="true">
                    <svg lucideCheck [size]="11" class="opacity-0 transition-opacity group-hover:opacity-60"></svg>
                  </span>
                  {{ 'storefront.sort.' + s | translate }}
                </a>
              </li>
            }
          </ul>
        </div>
      </section>
    </aside>
  `,
})
export class BFilterPanelComponent {
  protected readonly catalog = inject(CatalogStore);
  protected readonly sorts: readonly ProductSort[] = PRODUCT_SORTS;
  private readonly openSections = signal<ReadonlySet<Section>>(new Set<Section>(['category', 'sort']));

  protected open(s: Section): boolean {
    return this.openSections().has(s);
  }

  protected toggle(s: Section): void {
    this.openSections.update((set) => {
      const next = new Set(set);
      if (next.has(s)) next.delete(s);
      else next.add(s);
      return next;
    });
  }

  private readonly language = inject(LanguageService);

  protected quickSearch(name: LocalizedText): void {
    void this.catalog.search(this.language.text(name));
  }

  protected search(event: Event, term: string): void {
    event.preventDefault();
    void this.catalog.search(term);
  }
}
