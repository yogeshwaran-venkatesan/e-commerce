import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideX } from '@lucide/angular';
import { CatalogStore } from '../../core/stores/catalog.store';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { BaseErrorComponent } from '../base/base-states.component';
import { SkinEmptyComponent, SkinListTitleComponent, SkinPaginationComponent, SkinSortComponent, activeRootId } from '../shared/list-parts.component';
import { CProductCardComponent } from './c-product-card.component';

/**
 * Layout C product list (prototype C): "Product list" title with a sticky bar of
 * rounded category pills (active = forest green), sort on the right, then a dense
 * `grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3` grid of compact cards.
 */
@Component({
  selector: 'app-c-list',
  imports: [TranslatePipe, LocalizePipe, BaseErrorComponent, SkinEmptyComponent, SkinListTitleComponent, SkinPaginationComponent, SkinSortComponent, CProductCardComponent, LucideX],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-7xl px-3 pb-8 sm:px-5">
      <div class="z-30 -mx-3 border-b border-line bg-canvas/95 px-3 pb-3 pt-4 backdrop-blur sm:-mx-5 sm:px-5 lg:sticky lg:top-[100px]">
        <div class="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div class="flex items-baseline gap-2">
            <h1 class="font-heading text-xl font-bold tracking-tight text-ink sm:text-2xl"><app-skin-list-title fallbackKey="skinC.productList" /></h1>
            @if (catalog.page(); as page) {
              <span class="text-xs text-muted tabular-nums">{{ 'storefront.list.count' | translate: { count: page.total } }}</span>
            }
          </div>
          <div class="no-scrollbar order-3 -mx-3 flex w-[calc(100%+1.5rem)] gap-2 overflow-x-auto px-3 lg:order-2 lg:mx-0 lg:w-auto lg:flex-1 lg:px-0" role="group" [attr.aria-label]="'storefront.nav.categories' | translate">
            <button type="button" [attr.aria-pressed]="!catalog.query().category" class="h-8 shrink-0 rounded-full border px-3.5 text-[13px] font-medium transition-colors" [class]="pill(!catalog.query().category)" (click)="catalog.selectCategory(null)">
              {{ 'storefront.list.all' | translate }}
            </button>
            @for (c of catalog.topCategories(); track c.id) {
              <button type="button" [attr.aria-pressed]="rootId() === c.id" class="h-8 shrink-0 rounded-full border px-3.5 text-[13px] font-medium transition-colors" [class]="pill(rootId() === c.id)" (click)="catalog.selectCategory(c.slug)">
                {{ c.name | localize }}
              </button>
            }
          </div>
          <div class="order-2 ml-auto lg:order-3"><app-skin-sort selectClass="h-9 border-line bg-surface text-ink" /></div>
        </div>
        @if (catalog.query().search) {
          <button type="button" class="mt-3 inline-flex h-7 items-center gap-1.5 rounded-full bg-ink px-3 text-xs font-medium text-surface" (click)="catalog.search('')">
            “{{ catalog.query().search }}”<svg lucideX [size]="12"></svg><span class="sr-only">{{ 'storefront.list.clearFilters' | translate }}</span>
          </button>
        }
      </div>

      <div class="mt-4">
        @switch (catalog.listState()) {
          @case ('error') {
            <app-base-error (retry)="catalog.retryList()" />
          }
          @case ('ready') {
            @if (catalog.products().length) {
              <ul class="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
                @for (p of catalog.products(); track p.id; let i = $index) {
                  <li><app-c-product-card [product]="p" [priority]="i < 5" /></li>
                }
              </ul>
              <app-skin-pagination />
            } @else {
              <app-skin-empty />
            }
          }
          @default {
            <ul class="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5" aria-hidden="true">
              @for (i of skeleton; track i) {
                <li class="rounded-card border border-line bg-surface p-2.5">
                  <div class="skeleton aspect-square rounded-card"></div>
                  <div class="skeleton mt-2 h-3.5 w-4/5 rounded"></div>
                  <div class="skeleton mt-2 h-4 w-1/3 rounded"></div>
                  <div class="skeleton mt-3 h-8 w-full rounded"></div>
                </li>
              }
            </ul>
          }
        }
      </div>
    </div>
  `,
})
export class CListComponent {
  protected readonly catalog = inject(CatalogStore);
  protected readonly rootId = activeRootId(this.catalog);
  protected readonly skeleton = Array.from({ length: 10 }, (_, i) => i);

  protected pill(active: boolean): string {
    return active ? 'border-primary bg-primary text-primary-contrast' : 'border-line bg-surface text-ink hover:border-primary';
  }
}
