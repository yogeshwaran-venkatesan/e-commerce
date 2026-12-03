import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideChevronRight, LucideX } from '@lucide/angular';
import { CatalogStore } from '../../core/stores/catalog.store';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { BaseErrorComponent } from '../base/base-states.component';
import { SkinEmptyComponent, SkinListTitleComponent, SkinPaginationComponent, SkinSortComponent } from '../shared/list-parts.component';
import { AProductCardComponent } from './a-product-card.component';

/**
 * Layout A product list (prototype A): header bar ("Product List" / category /
 * search term + count on the left, sort dropdown on the right), sub-category chips
 * for the active branch, then `grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4`.
 */
@Component({
  selector: 'app-a-list',
  imports: [
    RouterLink,
    TranslatePipe,
    LocalizePipe,
    AProductCardComponent,
    BaseErrorComponent,
    SkinEmptyComponent,
    SkinListTitleComponent,
    SkinPaginationComponent,
    SkinSortComponent,
    LucideChevronRight,
    LucideX,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-screen-2xl px-4 py-6 sm:px-6">
      <nav class="flex flex-wrap items-center gap-1 text-xs text-muted" [attr.aria-label]="'storefront.product.breadcrumb' | translate">
        <a routerLink="/" class="hover:text-ink">{{ 'storefront.nav.home' | translate }}</a>
        <svg lucideChevronRight [size]="12"></svg>
        <a routerLink="/products" class="hover:text-ink">{{ 'storefront.nav.allProducts' | translate }}</a>
        @if (parent(); as parentCat) {
          <svg lucideChevronRight [size]="12"></svg>
          <a routerLink="/products" [queryParams]="{ category: parentCat.slug }" class="hover:text-ink">{{ parentCat.name | localize }}</a>
        }
        @if (catalog.activeCategory(); as c) {
          <svg lucideChevronRight [size]="12"></svg>
          <span class="text-ink" aria-current="page">{{ c.name | localize }}</span>
        }
      </nav>

      <div class="mt-3 flex flex-col gap-3 rounded-card border border-line bg-surface px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div class="min-w-0">
          <h1 class="truncate font-heading text-2xl font-extrabold tracking-tight text-ink"><app-skin-list-title fallbackKey="skinA.productList" /></h1>
          @if (catalog.page(); as page) {
            <p class="text-xs text-muted">{{ 'storefront.list.count' | translate: { count: page.total } }}</p>
          }
        </div>
        <app-skin-sort />
      </div>

      @if (chips().length || catalog.query().search) {
        <div class="no-scrollbar mt-3 flex gap-2 overflow-x-auto" role="group" [attr.aria-label]="'storefront.nav.categories' | translate">
          @if (catalog.query().search) {
            <button type="button" class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-primary px-3 text-xs font-semibold text-primary-contrast" (click)="catalog.search('')">
              “{{ catalog.query().search }}”<svg lucideX [size]="12"></svg><span class="sr-only">{{ 'storefront.list.clearFilters' | translate }}</span>
            </button>
          }
          @for (chip of chips(); track chip.id) {
            <a
              routerLink="/products"
              [queryParams]="{ category: chip.slug }"
              class="inline-flex h-8 shrink-0 items-center rounded-full border px-3 text-xs font-medium transition-colors"
              [class]="catalog.query().category === chip.slug ? 'border-accent bg-accent text-accent-contrast' : 'border-line bg-surface text-ink hover:border-accent'"
            >
              {{ chip.name | localize }}
            </a>
          }
        </div>
      }

      <div class="mt-5">
        @switch (catalog.listState()) {
          @case ('error') {
            <app-base-error (retry)="catalog.retryList()" />
          }
          @case ('ready') {
            @if (catalog.products().length) {
              <ul class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                @for (p of catalog.products(); track p.id; let i = $index) {
                  <li><app-a-product-card [product]="p" [priority]="i < 4" /></li>
                }
              </ul>
              <app-skin-pagination />
            } @else {
              <app-skin-empty />
            }
          }
          @default {
            <ul class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-hidden="true">
              @for (i of skeleton; track i) {
                <li class="overflow-hidden rounded-card border border-line bg-surface">
                  <div class="skeleton aspect-square"></div>
                  <div class="space-y-2 p-3.5">
                    <div class="skeleton h-4 w-4/5 rounded"></div>
                    <div class="skeleton h-3 w-2/5 rounded"></div>
                    <div class="skeleton h-5 w-1/3 rounded"></div>
                    <div class="skeleton h-10 w-full rounded"></div>
                  </div>
                </li>
              }
            </ul>
          }
        }
      </div>
    </div>
  `,
})
export class AListComponent {
  protected readonly catalog = inject(CatalogStore);
  protected readonly skeleton = [0, 1, 2, 3, 4, 5, 6, 7];
  protected readonly parent = computed(() => {
    const a = this.catalog.activeCategory();
    return a?.parentId ? (this.catalog.categories().find((c) => c.id === a.parentId) ?? null) : null;
  });
  /** Sub-categories of the active branch, or the top-level categories when nothing is selected. */
  protected readonly chips = computed(() => {
    const active = this.catalog.activeCategory();
    const tree = this.catalog.categoryTree();
    if (!active) return tree;
    const rootId = active.parentId ?? active.id;
    return tree.find((n) => n.id === rootId)?.children ?? [];
  });
}
