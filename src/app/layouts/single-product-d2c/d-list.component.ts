import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideCheck, LucideLoaderCircle } from '@lucide/angular';
import { LanguageService } from '../../core/i18n/language.service';
import type { ProductSummary } from '../../core/models/catalog';
import { CartStore } from '../../core/stores/cart.store';
import { CatalogStore } from '../../core/stores/catalog.store';
import { toFeatureList } from '../../core/stores/product-facts';
import { ProductImageComponent } from '../../shared/components/product-image.component';
import { RevealDirective } from '../../shared/motion/reveal.directive';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { BaseErrorComponent } from '../base/base-states.component';
import { SkinEmptyComponent, SkinListTitleComponent, SkinPaginationComponent, SkinSortComponent, activeRootId } from '../shared/list-parts.component';
import { bundleLabel, isBundle } from './d-data';
import { DProductCardComponent } from './d-product-card.component';

/**
 * Layout D product list (prototype D, "Standard vs Deluxe bundle"): the list is
 * replaced by a side-by-side bundle comparison — `grid-cols-1 md:grid-cols-2 gap-6`
 * with a round "VS" badge between the cards (image, feature checklist from the
 * product description, price, dark "Buy now" → adds and opens the cart). The rest
 * of the catalogue follows with category pills and sort.
 */
@Component({
  selector: 'app-d-list',
  imports: [
    RouterLink,
    TranslatePipe,
    LocalizePipe,
    MoneyPipe,
    RevealDirective,
    ProductImageComponent,
    BaseErrorComponent,
    SkinEmptyComponent,
    SkinListTitleComponent,
    SkinPaginationComponent,
    SkinSortComponent,
    DProductCardComponent,
    LucideCheck,
    LucideLoaderCircle,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (catalog.listState()) {
      @case ('error') {
        <div class="px-4 py-20"><app-base-error (retry)="catalog.retryList()" /></div>
      }
      @case ('ready') {
        @if (compare(); as pair) {
          <section class="bg-surface py-16 sm:py-20" [attr.aria-labelledby]="'d-compare-title'" appReveal>
            <div class="mx-auto max-w-5xl px-4 sm:px-6">
              <div class="text-center" data-reveal>
                <h1 id="d-compare-title" class="font-heading text-4xl font-semibold tracking-tight text-ink sm:text-5xl">
                  {{ 'skinD.compare.title' | translate: { a: label(pair[0]), b: label(pair[1]) } }}
                </h1>
                <p class="mx-auto mt-3 max-w-lg text-muted">{{ 'skinD.compare.intro' | translate }}</p>
              </div>

              <div class="relative mt-12 grid grid-cols-1 gap-6 md:grid-cols-2" data-reveal>
                @for (p of pair; track p.id; let i = $index) {
                  <article
                    class="flex flex-col rounded-[1.5rem] border p-6 transition-shadow hover:shadow-xl sm:p-8"
                    [class]="i === 1 ? 'border-accent bg-accent/25' : 'border-line bg-surface'"
                  >
                    <div class="flex items-start justify-between gap-3">
                      <div>
                        <h2 class="font-heading text-2xl font-semibold text-ink">{{ label(p) }}</h2>
                        <p class="mt-0.5 text-sm text-muted">{{ p.name | localize }}</p>
                      </div>
                      @if (p.discountPercent) {
                        <span class="shrink-0 rounded-btn bg-primary px-3 py-1 text-xs font-semibold text-primary-contrast">{{ 'storefront.product.percentOff' | translate: { percent: p.discountPercent } }}</span>
                      }
                    </div>
                    <a [routerLink]="['/products', p.slug]" class="mt-5 block overflow-hidden rounded-card" tabindex="-1" aria-hidden="true">
                      <app-product-image [src]="p.image?.url" [alt]="p.name | localize" ratio="landscape" [priority]="true" sizes="(min-width: 768px) 440px, 90vw" imgClass="transition-transform duration-700 hover:scale-105" />
                    </a>
                    <ul class="mt-6 flex-1 space-y-2.5">
                      @for (f of features(p); track f) {
                        <li class="flex gap-2.5 text-sm leading-relaxed text-ink">
                          <span class="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-primary text-primary-contrast"><svg lucideCheck [size]="12" [strokeWidth]="3"></svg></span>
                          {{ f }}
                        </li>
                      } @empty {
                        @for (i of [0, 1, 2]; track i) {
                          <li class="skeleton h-5 rounded" aria-hidden="true"></li>
                        }
                      }
                    </ul>
                    <div class="mt-7 flex items-baseline gap-2">
                      <span class="font-heading text-3xl font-semibold tabular-nums text-ink">{{ (p.defaultVariant?.price ?? p.price) | money }}</span>
                      @if (p.compareAtPrice && p.compareAtPrice > p.price) {
                        <span class="text-base tabular-nums text-muted line-through">{{ p.compareAtPrice | money }}</span>
                      }
                    </div>
                    <button
                      type="button"
                      class="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-btn bg-primary text-sm font-semibold text-primary-contrast transition-[opacity,transform] hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
                      [disabled]="soldOut(p) || cart.busyVariantId() === p.defaultVariant?.id"
                      (click)="buyNow(p)"
                    >
                      @if (cart.busyVariantId() === p.defaultVariant?.id) {
                        <svg lucideLoaderCircle [size]="18" class="animate-spin"></svg>
                      } @else if (soldOut(p)) {
                        {{ 'storefront.product.outOfStock' | translate }}
                      } @else {
                        {{ 'skinD.compare.buy' | translate: { name: label(p) } }}
                      }
                    </button>
                  </article>
                  @if (i === 0) {
                    <div class="-my-2 flex justify-center md:hidden" aria-hidden="true">
                      <span class="grid size-12 place-items-center rounded-full bg-primary font-heading text-base font-bold text-primary-contrast shadow-lg">{{ 'skinD.compare.vs' | translate }}</span>
                    </div>
                  }
                }
                <span class="absolute left-1/2 top-1/2 hidden size-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-primary font-heading text-xl font-bold text-primary-contrast shadow-xl ring-8 ring-surface md:grid" aria-hidden="true">
                  {{ 'skinD.compare.vs' | translate }}
                </span>
              </div>
            </div>
          </section>
        }

        <section class="bg-canvas py-14 sm:py-16">
          <div class="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                @if (compare()) {
                  <h2 class="font-heading text-3xl font-semibold tracking-tight text-ink">{{ 'skinD.catalogue.title' | translate }}</h2>
                } @else {
                  <h1 class="font-heading text-3xl font-semibold tracking-tight text-ink sm:text-4xl"><app-skin-list-title /></h1>
                }
                @if (catalog.page(); as page) {
                  <p class="mt-1 text-sm text-muted">{{ 'storefront.list.count' | translate: { count: page.total } }}</p>
                }
              </div>
              <app-skin-sort selectClass="border-line bg-surface text-ink rounded-btn" />
            </div>

            <div class="no-scrollbar -mx-4 mt-6 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0" role="group" [attr.aria-label]="'storefront.nav.categories' | translate">
              <button type="button" class="h-9 shrink-0 rounded-btn border px-4 text-sm font-medium transition-colors" [class]="pill(!catalog.query().category)" [attr.aria-pressed]="!catalog.query().category" (click)="catalog.selectCategory(null)">
                {{ 'storefront.list.all' | translate }}
              </button>
              @for (c of catalog.topCategories(); track c.id) {
                <button type="button" class="h-9 shrink-0 rounded-btn border px-4 text-sm font-medium transition-colors" [class]="pill(rootId() === c.id)" [attr.aria-pressed]="rootId() === c.id" (click)="catalog.selectCategory(c.slug)">
                  {{ c.name | localize }}
                </button>
              }
            </div>

            @if (rest().length) {
              <ul class="mt-8 grid grid-cols-2 gap-x-5 gap-y-10 md:grid-cols-3 lg:grid-cols-4">
                @for (p of rest(); track p.id) {
                  <li><app-d-product-card [product]="p" /></li>
                }
              </ul>
              <app-skin-pagination buttonClass="border-line bg-surface text-ink hover:bg-canvas" />
            } @else if (!compare()) {
              <app-skin-empty />
            }
          </div>
        </section>
      }
      @default {
        <div class="mx-auto max-w-5xl px-4 py-20" aria-hidden="true">
          <div class="skeleton mx-auto h-12 w-2/3 rounded"></div>
          <div class="mt-12 grid gap-6 md:grid-cols-2">
            <div class="skeleton h-[520px] rounded-[1.5rem]"></div>
            <div class="skeleton h-[520px] rounded-[1.5rem]"></div>
          </div>
        </div>
      }
    }
  `,
})
export class DListComponent {
  protected readonly catalog = inject(CatalogStore);
  protected readonly cart = inject(CartStore);
  private readonly router = inject(Router);
  private readonly language = inject(LanguageService);
  protected readonly rootId = activeRootId(this.catalog);

  /** Two bundles (cheapest first) to compare, or null when the current list has fewer than two. */
  protected readonly compare = computed<[ProductSummary, ProductSummary] | null>(() => {
    const bundles = this.catalog
      .products()
      .filter(isBundle)
      .sort((a, b) => (a.defaultVariant?.price ?? a.price) - (b.defaultVariant?.price ?? b.price));
    return bundles.length >= 2 ? [bundles[0], bundles[bundles.length - 1]] : null;
  });
  protected readonly rest = computed(() => {
    const pair = this.compare();
    const ids = new Set(pair?.map((p) => p.id) ?? []);
    return this.catalog.products().filter((p) => !ids.has(p.id));
  });

  constructor() {
    // Bundle descriptions (feature checklists) come from the full products.
    effect(() => {
      const pair = this.compare();
      if (pair) void this.catalog.ensureProducts(pair.map((p) => p.slug));
    });
  }

  protected label(p: ProductSummary): string {
    return bundleLabel(p) ?? this.language.text(p.name);
  }

  protected features(p: ProductSummary): string[] {
    const full = this.catalog.details()[p.slug];
    return full ? toFeatureList(this.language.text(full.description ?? undefined), 6) : [];
  }

  protected soldOut(p: ProductSummary): boolean {
    return !p.defaultVariant || p.defaultVariant.stock.status === 'out_of_stock';
  }

  /** Adds the bundle and shows the cart; bundles with several variants open the detail page. */
  protected async buyNow(p: ProductSummary): Promise<void> {
    const result = await this.cart.quickAdd(p);
    if (result === 'added') this.cart.openDrawer();
    else if (result === 'needs_options') void this.router.navigate(['/products', p.slug]);
  }

  protected pill(active: boolean): string {
    return active ? 'border-primary bg-primary text-primary-contrast' : 'border-line bg-surface text-ink hover:border-ink/40';
  }
}
