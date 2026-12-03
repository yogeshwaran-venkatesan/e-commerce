import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideChevronLeft, LucideChevronRight, LucidePackageOpen } from '@lucide/angular';
import { CatalogStore } from '../../core/stores/catalog.store';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import type { ProductSort } from '../../core/models/catalog';
import { PRODUCT_SORTS } from '../../core/stores/catalog-query';

/** Previous / "Page x of y" / Next for the current CatalogStore list. Hidden for a single page. */
@Component({
  selector: 'app-skin-pagination',
  imports: [TranslatePipe, LucideChevronLeft, LucideChevronRight],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (catalog.page(); as page) {
      @if (page.pageCount > 1) {
        <nav class="mt-10 flex items-center justify-center gap-3" [attr.aria-label]="'storefront.list.pagination' | translate">
          <button type="button" class="inline-flex h-10 items-center gap-1 rounded-btn border px-3 text-sm transition-colors disabled:opacity-40" [class]="buttonClass()" [disabled]="page.page <= 1" (click)="catalog.goToPage(page.page - 1)">
            <svg lucideChevronLeft [size]="16"></svg>{{ 'storefront.list.previous' | translate }}
          </button>
          <span class="text-sm tabular-nums opacity-70">{{ 'storefront.list.pageOf' | translate: { page: page.page, count: page.pageCount } }}</span>
          <button type="button" class="inline-flex h-10 items-center gap-1 rounded-btn border px-3 text-sm transition-colors disabled:opacity-40" [class]="buttonClass()" [disabled]="page.page >= page.pageCount" (click)="catalog.goToPage(page.page + 1)">
            {{ 'storefront.list.next' | translate }}<svg lucideChevronRight [size]="16"></svg>
          </button>
        </nav>
      }
    }
  `,
})
export class SkinPaginationComponent {
  protected readonly catalog = inject(CatalogStore);
  readonly buttonClass = input('border-line bg-surface text-ink hover:bg-canvas');
}

/** "No products found" with a clear-filters button. */
@Component({
  selector: 'app-skin-empty',
  imports: [TranslatePipe, LucidePackageOpen],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto flex max-w-md flex-col items-center py-16 text-center">
      <span class="grid size-14 place-items-center rounded-full bg-canvas text-muted"><svg lucidePackageOpen [size]="26"></svg></span>
      <p class="mt-4 font-medium text-ink">{{ 'storefront.list.emptyTitle' | translate }}</p>
      <p class="mt-1 text-sm text-muted">{{ 'storefront.list.emptyBody' | translate }}</p>
      <button type="button" class="mt-5 h-10 rounded-btn bg-primary px-5 text-sm font-semibold text-primary-contrast hover:opacity-90" (click)="catalog.clearFilters()">
        {{ 'storefront.list.clearFilters' | translate }}
      </button>
    </div>
  `,
})
export class SkinEmptyComponent {
  protected readonly catalog = inject(CatalogStore);
}

/** Sort dropdown bound to CatalogStore. */
@Component({
  selector: 'app-skin-sort',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label class="flex items-center gap-2 text-sm" [class]="labelClass()">
      <span class="whitespace-nowrap">{{ 'storefront.list.sortBy' | translate }}</span>
      <select class="h-10 cursor-pointer rounded-btn border px-3 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary" [class]="selectClass()" (change)="catalog.setSort($any($event.target).value)">
        @for (s of sorts; track s) {
          <option [value]="s" [selected]="catalog.query().sort === s">{{ 'storefront.sort.' + s | translate }}</option>
        }
      </select>
    </label>
  `,
})
export class SkinSortComponent {
  protected readonly catalog = inject(CatalogStore);
  protected readonly sorts: readonly ProductSort[] = PRODUCT_SORTS;
  readonly labelClass = input('text-muted');
  readonly selectClass = input('border-line bg-surface text-ink');
}

/** List heading: search term, active category or "All products". */
@Component({
  selector: 'app-skin-list-title',
  imports: [TranslatePipe, LocalizePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (catalog.query().search) {
      {{ 'storefront.list.resultsFor' | translate: { term: catalog.query().search } }}
    } @else if (catalog.activeCategory(); as c) {
      {{ c.name | localize }}
    } @else {
      {{ fallbackKey() | translate }}
    }
  `,
})
export class SkinListTitleComponent {
  protected readonly catalog = inject(CatalogStore);
  readonly fallbackKey = input('storefront.nav.allProducts');
}

/** Helper for skins: which top-level category is "active" (its own slug or one of its children). */
export function activeRootId(catalog: CatalogStore) {
  return computed(() => {
    const active = catalog.activeCategory();
    return active?.parentId ?? active?.id ?? null;
  });
}
