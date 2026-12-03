import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideChevronLeft, LucideChevronRight, LucidePackageOpen } from '@lucide/angular';
import type { ProductSort } from '../../core/models/catalog';
import { PRODUCT_SORTS } from '../../core/stores/catalog-query';
import { CatalogStore } from '../../core/stores/catalog.store';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { BaseProductCardComponent } from './base-product-card.component';
import { BaseErrorComponent, BaseGridSkeletonComponent } from './base-states.component';

/** Neutral product list: title, category pills, sort, grid, pagination, empty/error states. */
@Component({
  selector: 'app-base-list',
  imports: [TranslatePipe, LocalizePipe, BaseProductCardComponent, BaseGridSkeletonComponent, BaseErrorComponent, LucideChevronLeft, LucideChevronRight, LucidePackageOpen],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 class="text-2xl font-semibold text-ink sm:text-3xl">
            @if (catalog.query().search) {
              {{ 'storefront.list.resultsFor' | translate: { term: catalog.query().search } }}
            } @else if (catalog.activeCategory(); as c) {
              {{ c.name | localize }}
            } @else {
              {{ 'storefront.nav.allProducts' | translate }}
            }
          </h1>
          @if (catalog.page(); as page) {
            <p class="mt-1 text-sm text-muted">{{ 'storefront.list.count' | translate: { count: page.total } }}</p>
          }
        </div>
        <label class="flex items-center gap-2 text-sm text-muted">
          {{ 'storefront.list.sortBy' | translate }}
          <select
            class="h-10 rounded-btn border border-line bg-surface px-3 text-sm text-ink focus:border-primary focus:outline-none"
            [value]="catalog.query().sort"
            (change)="catalog.setSort($any($event.target).value)"
          >
            @for (s of sorts; track s) {
              <option [value]="s" [selected]="catalog.query().sort === s">{{ 'storefront.sort.' + s | translate }}</option>
            }
          </select>
        </label>
      </div>

      <div class="no-scrollbar -mx-4 mt-6 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0" role="group" [attr.aria-label]="'storefront.nav.categories' | translate">
        <button type="button" (click)="catalog.selectCategory(null)" [attr.aria-pressed]="!catalog.query().category" class="h-9 shrink-0 rounded-btn border px-4 text-sm font-medium transition-colors" [class]="pillClass(!catalog.query().category)">
          {{ 'storefront.list.all' | translate }}
        </button>
        @for (c of catalog.topCategories(); track c.id) {
          <button type="button" (click)="catalog.selectCategory(c.slug)" [attr.aria-pressed]="isActive(c.slug, c.id)" class="h-9 shrink-0 rounded-btn border px-4 text-sm font-medium transition-colors" [class]="pillClass(isActive(c.slug, c.id))">
            {{ c.name | localize }}
          </button>
        }
      </div>

      <div class="mt-6">
        @switch (catalog.listState()) {
          @case ('error') {
            <app-base-error (retry)="reload()" />
          }
          @case ('ready') {
            @if (catalog.products().length) {
              <ul class="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
                @for (p of catalog.products(); track p.id; let i = $index) {
                  <li><app-base-product-card [product]="p" [priority]="i < 4" /></li>
                }
              </ul>
              @if (catalog.page(); as page) {
                @if (page.pageCount > 1) {
                  <nav class="mt-10 flex items-center justify-center gap-3" [attr.aria-label]="'storefront.list.pagination' | translate">
                    <button type="button" class="inline-flex h-10 items-center gap-1 rounded-btn border border-line bg-surface px-3 text-sm text-ink hover:bg-canvas disabled:opacity-40" [disabled]="page.page <= 1" (click)="catalog.goToPage(page.page - 1)">
                      <svg lucideChevronLeft [size]="16"></svg>{{ 'storefront.list.previous' | translate }}
                    </button>
                    <span class="text-sm text-muted tabular-nums">{{ 'storefront.list.pageOf' | translate: { page: page.page, count: page.pageCount } }}</span>
                    <button type="button" class="inline-flex h-10 items-center gap-1 rounded-btn border border-line bg-surface px-3 text-sm text-ink hover:bg-canvas disabled:opacity-40" [disabled]="page.page >= page.pageCount" (click)="catalog.goToPage(page.page + 1)">
                      {{ 'storefront.list.next' | translate }}<svg lucideChevronRight [size]="16"></svg>
                    </button>
                  </nav>
                }
              }
            } @else {
              <div class="mx-auto flex max-w-md flex-col items-center py-16 text-center">
                <span class="grid size-14 place-items-center rounded-full bg-surface text-muted"><svg lucidePackageOpen [size]="26"></svg></span>
                <p class="mt-4 font-medium text-ink">{{ 'storefront.list.emptyTitle' | translate }}</p>
                <p class="mt-1 text-sm text-muted">{{ 'storefront.list.emptyBody' | translate }}</p>
                <button type="button" class="mt-5 h-10 rounded-btn bg-primary px-5 text-sm font-semibold text-primary-contrast hover:opacity-90" (click)="catalog.clearFilters()">
                  {{ 'storefront.list.clearFilters' | translate }}
                </button>
              </div>
            }
          }
          @default {
            <app-base-grid-skeleton [count]="8" />
          }
        }
      </div>
    </div>
  `,
})
export class BaseListComponent {
  protected readonly catalog = inject(CatalogStore);
  protected readonly sorts: readonly ProductSort[] = PRODUCT_SORTS;

  /** A top-level pill is active for its own slug and for any of its sub-categories. */
  private readonly activeRootId = computed(() => {
    const active = this.catalog.activeCategory();
    return active?.parentId ?? active?.id ?? null;
  });

  protected isActive(slug: string, id: string): boolean {
    return this.catalog.query().category === slug || this.activeRootId() === id;
  }

  protected pillClass(active: boolean): string {
    return active ? 'border-primary bg-primary text-primary-contrast' : 'border-line bg-surface text-ink hover:border-primary';
  }

  protected reload(): void {
    void this.catalog.retryList();
  }
}
