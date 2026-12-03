import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideX } from '@lucide/angular';
import { CatalogStore } from '../../core/stores/catalog.store';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { BaseErrorComponent } from '../base/base-states.component';
import { SkinEmptyComponent, SkinListTitleComponent, SkinPaginationComponent, SkinSortComponent, activeRootId } from '../shared/list-parts.component';
import { BProductCardComponent } from './b-product-card.component';
import { BQuickViewComponent } from './b-quick-view.component';

/**
 * Layout B product list (prototype B): a large serif title with the sort control
 * on the right, quiet underlined category links, then a spacious
 * `grid-cols-1 md:grid-cols-3 gap-6` of tall editorial cards with quick view.
 */
@Component({
  selector: 'app-b-list',
  imports: [
    TranslatePipe,
    LocalizePipe,
    BaseErrorComponent,
    SkinEmptyComponent,
    SkinListTitleComponent,
    SkinPaginationComponent,
    SkinSortComponent,
    BProductCardComponent,
    BQuickViewComponent,
    LucideX,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-7xl px-5 py-10 sm:px-8 sm:py-14">
      <div class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div class="min-w-0">
          <h1 class="font-heading text-4xl leading-tight text-ink sm:text-5xl"><app-skin-list-title fallbackKey="skinB.productList" /></h1>
          @if (catalog.page(); as page) {
            <p class="mt-2 text-sm text-muted">{{ 'storefront.list.count' | translate: { count: page.total } }}</p>
          }
        </div>
        <app-skin-sort selectClass="border-line bg-canvas text-ink" />
      </div>

      <nav class="no-scrollbar mt-8 flex gap-6 overflow-x-auto border-b border-line" [attr.aria-label]="'storefront.nav.categories' | translate">
        <button type="button" class="-mb-px shrink-0 border-b-2 pb-3 text-sm transition-colors" [class]="!catalog.query().category ? 'border-ink font-semibold text-ink' : 'border-transparent text-muted hover:text-ink'" [attr.aria-pressed]="!catalog.query().category" (click)="catalog.selectCategory(null)">
          {{ 'storefront.list.all' | translate }}
        </button>
        @for (c of catalog.topCategories(); track c.id) {
          <button
            type="button"
            class="-mb-px shrink-0 border-b-2 pb-3 text-sm transition-colors"
            [class]="rootId() === c.id ? 'border-ink font-semibold text-ink' : 'border-transparent text-muted hover:text-ink'"
            [attr.aria-pressed]="rootId() === c.id"
            (click)="catalog.selectCategory(c.slug)"
          >
            {{ c.name | localize }}
          </button>
        }
      </nav>

      @if (catalog.query().search) {
        <button type="button" class="mt-5 inline-flex items-center gap-2 border border-line px-3 py-1.5 text-xs text-ink hover:border-ink" (click)="catalog.search('')">
          “{{ catalog.query().search }}”<svg lucideX [size]="12"></svg><span class="sr-only">{{ 'storefront.list.clearFilters' | translate }}</span>
        </button>
      }

      <div class="mt-8">
        @switch (catalog.listState()) {
          @case ('error') {
            <app-base-error (retry)="catalog.retryList()" />
          }
          @case ('ready') {
            @if (catalog.products().length) {
              <ul class="grid grid-cols-1 gap-6 md:grid-cols-3">
                @for (p of catalog.products(); track p.id; let i = $index) {
                  <li><app-b-product-card [product]="p" [priority]="i < 3" (quickView)="quickSlug.set($event.slug)" /></li>
                }
              </ul>
              <app-skin-pagination buttonClass="border-line bg-canvas text-ink hover:border-ink" />
            } @else {
              <app-skin-empty />
            }
          }
          @default {
            <ul class="grid grid-cols-1 gap-6 md:grid-cols-3" aria-hidden="true">
              @for (i of skeleton; track i) {
                <li class="skeleton aspect-[3/4] rounded-card"></li>
              }
            </ul>
          }
        }
      </div>
    </div>

    <app-b-quick-view [slug]="quickSlug()" (close)="quickSlug.set(null)" />
  `,
})
export class BListComponent {
  protected readonly catalog = inject(CatalogStore);
  protected readonly rootId = activeRootId(this.catalog);
  protected readonly quickSlug = signal<string | null>(null);
  protected readonly skeleton = [0, 1, 2, 3, 4, 5];
}
