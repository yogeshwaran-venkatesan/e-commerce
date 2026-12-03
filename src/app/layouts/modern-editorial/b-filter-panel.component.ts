import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideCheck, LucideChevronDown, LucideSearch, LucideX } from '@lucide/angular';
import type { ProductSort } from '../../core/models/catalog';
import { PRODUCT_SORTS, parseRupees } from '../../core/stores/catalog-query';
import { CatalogStore } from '../../core/stores/catalog.store';
import type { LocalizedText } from '../../core/config/shop-config.model';
import { LanguageService } from '../../core/i18n/language.service';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { activeRootId } from '../shared/list-parts.component';
import { SearchSuggestComponent } from '../shared/search-suggest.component';

type Section = 'search' | 'category' | 'price' | 'sort';

/**
 * Layout B filter panel (prototype B, left column, w-64), used on the home page AND the
 * product list: Search (field with live suggestions + quick searches), Filter (category
 * checkboxes), Price (min/max in ₹) and Sort. Each section collapses with a chevron.
 * Every choice goes through CatalogStore, so it keeps the other active filters, and the
 * boxes show what is currently applied.
 */
@Component({
  selector: 'app-b-filter-panel',
  imports: [TranslatePipe, LocalizePipe, SearchSuggestComponent, LucideSearch, LucideChevronDown, LucideCheck, LucideX],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let query = catalog.query();
    <aside class="bg-canvas px-6 py-7 text-sm text-ink" [attr.aria-label]="'skinB.filters.title' | translate">
      @if (hasFilters()) {
        <button type="button" class="mb-5 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink underline-offset-4 hover:underline" (click)="clearAll()">
          <svg lucideX [size]="13"></svg>{{ 'storefront.list.clearFilters' | translate }}
        </button>
      }

      <!-- Search -->
      <section class="pb-5">
        <h2 class="font-semibold">{{ 'skinB.filters.search' | translate }}</h2>
        <form role="search" class="relative mt-3" (submit)="search($event, q.value)">
          <label for="b-panel-search" class="sr-only">{{ 'storefront.search.label' | translate }}</label>
          <div class="flex items-center gap-2 border-b border-line pb-1.5 focus-within:border-ink">
            <svg lucideSearch [size]="15" [strokeWidth]="1.5" class="shrink-0 text-muted"></svg>
            <input
              #q
              id="b-panel-search"
              type="search"
              maxlength="80"
              enterkeyhint="search"
              [value]="query.search"
              [placeholder]="'skinB.filters.searchPlaceholder' | translate"
              class="min-w-0 flex-1 bg-transparent py-1 text-sm placeholder:text-muted focus:outline-none"
            />
          </div>
          <app-search-suggest [input]="q" panelClass="-left-2 w-80" />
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
              @let on = rootId() === c.id;
              <li [class.mt-3]="first" class="mt-2.5">
                <button
                  type="button"
                  role="checkbox"
                  [attr.aria-checked]="on"
                  class="group inline-flex items-center gap-2.5 transition-colors hover:text-ink"
                  [class]="on ? 'font-semibold text-ink' : 'text-muted'"
                  (click)="catalog.selectCategory(on ? null : c.slug)"
                >
                  <span class="grid size-4 place-items-center border transition-colors" [class]="on ? 'border-ink bg-ink text-canvas' : 'border-line group-hover:border-ink'" aria-hidden="true">
                    @if (on) {
                      <svg lucideCheck [size]="11"></svg>
                    }
                  </span>
                  {{ c.name | localize }}
                </button>
              </li>
            }
          </ul>
        </div>
      </section>

      <!-- Price -->
      <section class="border-t border-line py-5">
        <h2>
          <button type="button" class="flex w-full items-center justify-between font-semibold" [attr.aria-expanded]="open('price')" aria-controls="b-panel-price" (click)="toggle('price')">
            {{ 'skinB.filters.price' | translate }}
            <svg lucideChevronDown [size]="16" [strokeWidth]="1.5" class="transition-transform duration-300" [class.rotate-180]="open('price')"></svg>
          </button>
        </h2>
        <div id="b-panel-price" class="grid transition-[grid-template-rows] duration-300 ease-out" [class]="open('price') ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'">
          <form class="overflow-hidden" [attr.inert]="open('price') ? null : ''" (submit)="applyPrice($event, minInput.value, maxInput.value)">
            <div class="mt-3 flex items-end gap-2">
              <label class="min-w-0 flex-1">
                <span class="text-xs text-muted">{{ 'skinB.filters.min' | translate }}</span>
                <span class="mt-1 flex items-center gap-1 border-b border-line pb-1 focus-within:border-ink">
                  <span class="text-muted" aria-hidden="true">₹</span>
                  <input #minInput type="number" inputmode="numeric" min="0" step="1" [value]="query.min ?? ''" class="w-full min-w-0 bg-transparent py-1 text-sm focus:outline-none" />
                </span>
              </label>
              <span class="pb-2 text-muted" aria-hidden="true">–</span>
              <label class="min-w-0 flex-1">
                <span class="text-xs text-muted">{{ 'skinB.filters.max' | translate }}</span>
                <span class="mt-1 flex items-center gap-1 border-b border-line pb-1 focus-within:border-ink">
                  <span class="text-muted" aria-hidden="true">₹</span>
                  <input #maxInput type="number" inputmode="numeric" min="0" step="1" [value]="query.max ?? ''" class="w-full min-w-0 bg-transparent py-1 text-sm focus:outline-none" />
                </span>
              </label>
            </div>
            <div class="mt-3 flex items-center gap-4">
              <button type="submit" class="h-9 border border-ink px-4 text-xs font-semibold uppercase tracking-wider text-ink transition-colors hover:bg-ink hover:text-canvas">
                {{ 'skinB.filters.apply' | translate }}
              </button>
              @if (query.min !== null || query.max !== null) {
                <button type="button" class="text-xs text-muted underline-offset-4 hover:text-ink hover:underline" (click)="catalog.setPriceRange(null, null)">
                  {{ 'skinB.filters.clearPrice' | translate }}
                </button>
              }
            </div>
          </form>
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
          <ul class="overflow-hidden" role="radiogroup" [attr.aria-label]="'skinB.filters.sort' | translate" [attr.inert]="open('sort') ? null : ''">
            @for (s of sorts; track s; let first = $first) {
              @let on = query.sort === s;
              <li [class.mt-3]="first" class="mt-2.5">
                <button
                  type="button"
                  role="radio"
                  [attr.aria-checked]="on"
                  class="group inline-flex items-center gap-2.5 transition-colors hover:text-ink"
                  [class]="on ? 'font-semibold text-ink' : 'text-muted'"
                  (click)="sort(s)"
                >
                  <span class="grid size-4 place-items-center border transition-colors" [class]="on ? 'border-ink bg-ink text-canvas' : 'border-line group-hover:border-ink'" aria-hidden="true">
                    @if (on) {
                      <svg lucideCheck [size]="11"></svg>
                    }
                  </span>
                  {{ 'storefront.sort.' + s | translate }}
                </button>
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
  private readonly language = inject(LanguageService);
  protected readonly sorts: readonly ProductSort[] = PRODUCT_SORTS;
  protected readonly rootId = activeRootId(this.catalog);
  private readonly openSections = signal<ReadonlySet<Section>>(new Set<Section>(['category', 'price', 'sort']));

  protected hasFilters(): boolean {
    const q = this.catalog.query();
    return !!q.search || !!q.category || q.min !== null || q.max !== null;
  }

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

  protected quickSearch(name: LocalizedText): void {
    void this.catalog.search(this.language.text(name));
  }

  protected search(event: Event, term: string): void {
    event.preventDefault();
    void this.catalog.search(term);
  }

  protected sort(s: ProductSort): void {
    void this.catalog.setSort(s);
  }

  protected applyPrice(event: Event, min: string, max: string): void {
    event.preventDefault();
    let lo = parseRupees(min);
    let hi = parseRupees(max);
    if (lo !== null && hi !== null && lo > hi) [lo, hi] = [hi, lo];
    void this.catalog.setPriceRange(lo, hi);
  }

  protected clearAll(): void {
    void this.catalog.clearFilters();
  }
}
