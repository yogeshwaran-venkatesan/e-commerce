import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { LucideCheck, LucideChevronRight, LucideLoaderCircle, LucideShieldCheck, LucideShoppingCart, LucideTruck } from '@lucide/angular';
import { LanguageService } from '../../core/i18n/language.service';
import { CartStore } from '../../core/stores/cart.store';
import { CatalogStore } from '../../core/stores/catalog.store';
import { createProductPurchase } from '../../core/stores/product-purchase';
import { toFeatureList } from '../../core/stores/product-facts';
import { TenantConfigService } from '../../core/tenant/tenant-config.service';
import { ProductImageComponent } from '../../shared/components/product-image.component';
import { QuantityStepperComponent } from '../../shared/components/quantity-stepper.component';
import { RatingStarsComponent } from '../../shared/components/rating-stars.component';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { BaseErrorComponent } from '../base/base-states.component';
import { ProductNotFoundComponent } from '../shared/product-not-found.component';
import { WishlistButtonComponent } from '../shared/wishlist-button.component';
import { ShareButtonComponent } from '../shared/share-button.component';
import { ReviewComposerComponent } from '../shared/review-composer.component';
import { AProductCardComponent } from './a-product-card.component';
import { StockAlertComponent } from '../shared/stock-alert.component';

type ATab = 'description' | 'specs' | 'reviews';

/**
 * Layout A product detail (prototype A): navy title band, summary block (gallery +
 * buy box), then a tabbed container with an underlined active tab —
 * Description | Specs | Reviews. Specs = two key/value tables side by side
 * (`grid-cols-1 md:grid-cols-2 gap-6`) with alternating light rows, built only from
 * product data (details + every variant's options, price and stock).
 */
@Component({
  selector: 'app-a-detail',
  imports: [
    StockAlertComponent,
    RouterLink,
    DatePipe,
    TranslatePipe,
    LocalizePipe,
    MoneyPipe,
    ProductImageComponent,
    QuantityStepperComponent,
    RatingStarsComponent,
    AProductCardComponent,
    BaseErrorComponent,
    ProductNotFoundComponent,
    WishlistButtonComponent,
    ShareButtonComponent,
    ReviewComposerComponent,
    LucideChevronRight,
    LucideShoppingCart,
    LucideCheck,
    LucideLoaderCircle,
    LucideTruck,
    LucideShieldCheck,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (catalog.productState()) {
      @case ('not_found') {
        <app-product-not-found />
      }
      @case ('error') {
        <div class="px-4 py-16"><app-base-error (retry)="catalog.retryProduct()" /></div>
      }
      @default {
        @if (buy.product(); as p) {
          <!-- Navy title band -->
          <div class="bg-primary text-primary-contrast">
            <div class="mx-auto max-w-screen-2xl px-4 py-5 sm:px-6">
              <nav class="flex flex-wrap items-center gap-1 text-xs text-primary-contrast/70" [attr.aria-label]="'storefront.product.breadcrumb' | translate">
                <a routerLink="/" class="hover:text-primary-contrast">{{ 'storefront.nav.home' | translate }}</a>
                <svg lucideChevronRight [size]="12"></svg>
                @if (p.category; as c) {
                  <a routerLink="/products" [queryParams]="{ category: c.slug }" class="hover:text-primary-contrast">{{ c.name | localize }}</a>
                  <svg lucideChevronRight [size]="12"></svg>
                }
                <span class="line-clamp-1 text-primary-contrast" aria-current="page">{{ p.name | localize }}</span>
              </nav>
              <h1 class="mt-1.5 font-heading text-2xl font-extrabold tracking-tight sm:text-3xl">{{ p.name | localize }}</h1>
            </div>
          </div>

          <div class="mx-auto max-w-screen-2xl px-4 py-6 sm:px-6">
            <!-- Summary block -->
            <div class="grid gap-6 rounded-card border border-line bg-surface p-4 sm:p-6 lg:grid-cols-2 lg:gap-10">
              <div>
                <app-product-image [src]="buy.images()[buy.activeImage()]?.url" [alt]="p.name | localize" [priority]="true" fit="contain" sizes="(min-width: 1024px) 560px, 100vw" boxClass="rounded-card bg-canvas" />
                @if (buy.images().length > 1) {
                  <ul class="mt-3 grid grid-cols-5 gap-2" role="list">
                    @for (img of buy.images(); track img.url; let i = $index) {
                      <li>
                        <button
                          type="button"
                          class="block w-full overflow-hidden rounded-card border-2 bg-canvas transition-colors"
                          [class]="i === buy.activeImage() ? 'border-accent' : 'border-transparent hover:border-line'"
                          [attr.aria-label]="'storefront.product.showImage' | translate: { n: i + 1 }"
                          [attr.aria-pressed]="i === buy.activeImage()"
                          (click)="buy.activeImage.set(i)"
                        >
                          <app-product-image [src]="img.url" alt="" fit="contain" sizes="110px" boxClass="bg-transparent" />
                        </button>
                      </li>
                    }
                  </ul>
                }
              </div>

              <div>
                @if (buy.reviewsOn() && p.rating.count > 0) {
                  <button type="button" class="inline-flex items-center gap-2 text-sm text-muted hover:text-ink" (click)="openTab('reviews')">
                    <app-rating-stars [rating]="p.rating.average" [count]="p.rating.count" [size]="16" tone="text-warning" />
                  </button>
                }
                <div class="mt-3 flex flex-wrap items-baseline gap-3">
                  <span class="text-3xl font-extrabold tabular-nums text-ink">{{ buy.price() | money }}</span>
                  @if (buy.compareAt(); as c) {
                    <span class="text-lg tabular-nums text-muted line-through">{{ c | money }}</span>
                    <span class="rounded-btn bg-danger px-2 py-0.5 text-xs font-bold text-surface">{{ 'storefront.product.percentOff' | translate: { percent: buy.discountPercent() } }}</span>
                  }
                </div>
                <p class="mt-1 text-xs text-muted">{{ 'storefront.product.taxIncluded' | translate }}</p>

                @for (group of p.optionGroups; track group.name) {
                  <fieldset class="mt-5">
                    <legend class="text-sm font-semibold text-ink">{{ buy.optionLabel(group.name) }}: <span class="font-normal text-muted">{{ buy.selection()[group.name] }}</span></legend>
                    <div class="mt-2 flex flex-wrap gap-2">
                      @for (value of group.values; track value) {
                        <button
                          type="button"
                          class="min-h-10 rounded-btn border px-4 text-sm font-medium transition-colors"
                          [class]="buy.isSelected(group.name, value) ? 'border-primary bg-primary text-primary-contrast' : buy.isAvailable(group.name, value) ? 'border-line bg-surface text-ink hover:border-primary' : 'border-dashed border-line text-muted line-through'"
                          [attr.aria-pressed]="buy.isSelected(group.name, value)"
                          (click)="buy.choose(group.name, value)"
                        >
                          {{ value }}
                        </button>
                      }
                    </div>
                  </fieldset>
                }

                <p class="mt-5 text-sm font-semibold" [class]="'text-' + buy.stockTone()">{{ buy.stockText() }}</p>

                <div class="mt-3 flex flex-wrap items-center gap-3">
                  <app-quantity-stepper [value]="buy.quantity()" [max]="buy.maxQuantity()" [disabled]="!buy.canBuy()" (change)="buy.setQuantity($event)" />
                  <button
                    type="button"
                    class="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-btn bg-primary px-6 text-sm font-semibold text-primary-contrast transition-[opacity,transform] hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 sm:max-w-xs"
                    [disabled]="!buy.canBuy() || buy.busy()"
                    (click)="buy.addToCart()"
                  >
                    @if (buy.busy()) {
                      <svg lucideLoaderCircle [size]="18" class="animate-spin"></svg>
                    } @else if (buy.justAdded()) {
                      <svg lucideCheck [size]="18"></svg>{{ 'storefront.product.added' | translate }}
                    } @else {
                      <svg lucideShoppingCart [size]="18"></svg>{{ 'storefront.product.addToCart' | translate }}
                    }
                  </button>
                  <app-wishlist-button
                    [slug]="p.slug"
                    [name]="p.name | localize"
                    [size]="20"
                    buttonClass="grid size-11 place-items-center rounded-btn border border-line bg-surface text-ink transition-colors hover:border-primary"
                  />
                  <app-share-button [name]="p.name | localize" [path]="'/products/' + p.slug" />
                </div>
                <app-stock-alert
                  class="mt-3"
                  [variant]="buy.variant()"
                  [productSlug]="p.slug"
                  [productName]="p.name | localize"
                  buttonClass="inline-flex h-11 items-center justify-center gap-2 rounded-btn border-2 border-primary bg-surface px-6 text-sm font-semibold text-primary transition-colors hover:bg-primary hover:text-primary-contrast disabled:opacity-50"
                />
                @if (buy.inCart() > 0) {
                  <p class="mt-2 text-sm text-muted" aria-live="polite">
                    {{ 'storefront.product.inCartCount' | translate: { count: buy.inCart() } }} ·
                    <button type="button" class="font-semibold text-accent hover:underline" (click)="cart.openDrawer()">{{ 'storefront.product.viewCart' | translate }}</button>
                  </p>
                }

                <ul class="mt-6 space-y-2 border-t border-line pt-5 text-sm text-muted">
                  @if (buy.shippingNote(); as note) {
                    <li class="flex items-center gap-2"><svg lucideTruck [size]="18" class="shrink-0 text-accent"></svg>{{ note }}</li>
                  }
                  <li class="flex items-center gap-2"><svg lucideShieldCheck [size]="18" class="shrink-0 text-accent"></svg>{{ 'skinA.securePayment' | translate }}</li>
                </ul>
                @if (buy.variant(); as v) {
                  <p class="mt-4 text-xs text-muted">{{ 'skinA.sku' | translate }}: <span class="font-mono">{{ v.sku }}</span></p>
                }
              </div>
            </div>

            <!-- Tabs -->
            <section class="mt-6 rounded-card border border-line bg-surface">
              <div class="flex gap-2 overflow-x-auto border-b border-line px-4 sm:px-6" role="tablist" [attr.aria-label]="'skinA.productInfo' | translate" (keydown)="onTabKey($event)">
                @for (t of tabs(); track t) {
                  <button
                    type="button"
                    role="tab"
                    [id]="'a-tab-' + t"
                    [attr.aria-selected]="tab() === t"
                    [attr.aria-controls]="'a-panel-' + t"
                    [attr.tabindex]="tab() === t ? 0 : -1"
                    class="relative h-12 shrink-0 px-3 text-base font-semibold transition-colors"
                    [class]="tab() === t ? 'text-ink' : 'text-muted hover:text-ink'"
                    (click)="tab.set(t)"
                  >
                    {{ 'skinA.tab.' + t | translate }}
                    <span class="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-danger transition-transform duration-300" [class]="tab() === t ? 'scale-x-100' : 'scale-x-0'" aria-hidden="true"></span>
                  </button>
                }
              </div>

              <div class="p-4 sm:p-6" role="tabpanel" [id]="'a-panel-' + tab()" [attr.aria-labelledby]="'a-tab-' + tab()" tabindex="0">
                @switch (tab()) {
                  @case ('description') {
                    @if (p.description) {
                      <p class="max-w-3xl whitespace-pre-line leading-relaxed text-ink/85">{{ p.description | localize }}</p>
                    }
                    @if (features().length > 1) {
                      <ul class="mt-5 grid max-w-3xl gap-2 sm:grid-cols-2">
                        @for (f of features(); track f) {
                          <li class="flex gap-2 text-sm text-ink"><svg lucideCheck [size]="16" class="mt-0.5 shrink-0 text-success"></svg>{{ f }}</li>
                        }
                      </ul>
                    }
                  }
                  @case ('specs') {
                    <div class="grid grid-cols-1 gap-6 md:grid-cols-2">
                      <div>
                        <h2 class="mb-2 font-heading text-lg font-bold text-ink">{{ 'skinA.detailsTable' | translate }}</h2>
                        <table class="w-full overflow-hidden rounded-card border border-line text-sm">
                          <thead><tr class="bg-primary text-left text-primary-contrast"><th class="px-3 py-2 font-semibold" colspan="2">{{ 'skinA.general' | translate }}</th></tr></thead>
                          <tbody>
                            @for (row of detailRows(); track row.label; let odd = $odd) {
                              <tr [class]="odd ? 'bg-surface' : 'bg-canvas'">
                                <th scope="row" class="w-2/5 border-t border-line px-3 py-2 text-left font-medium text-muted">{{ row.label }}</th>
                                <td class="border-t border-line px-3 py-2 text-ink">{{ row.value }}</td>
                              </tr>
                            }
                          </tbody>
                        </table>
                      </div>
                      <div>
                        <h2 class="mb-2 font-heading text-lg font-bold text-ink">{{ 'skinA.specsTable' | translate }}</h2>
                        <table class="w-full overflow-hidden rounded-card border border-line text-sm">
                          <thead>
                            <tr class="bg-muted text-left text-surface">
                              <th class="px-3 py-2 font-semibold">{{ 'skinA.option' | translate }}</th>
                              <th class="px-3 py-2 text-right font-semibold">{{ 'skinA.price' | translate }}</th>
                            </tr>
                          </thead>
                          <tbody>
                            @for (v of p.variants; track v.id; let odd = $odd) {
                              <tr [class]="odd ? 'bg-surface' : 'bg-canvas'">
                                <th scope="row" class="border-t border-line px-3 py-2 text-left font-medium text-muted">
                                  {{ variantLabel(v.options) }}
                                  <span class="block text-xs font-normal" [class]="v.stock.status === 'out_of_stock' ? 'text-danger' : 'text-muted'">{{ stockLabel(v.stock.status) | translate }}</span>
                                </th>
                                <td class="border-t border-line px-3 py-2 text-right font-semibold tabular-nums text-ink">{{ v.price | money }}</td>
                              </tr>
                            }
                          </tbody>
                        </table>
                      </div>
                    </div>
                  }
                  @case ('reviews') {
                    @if (catalog.reviews().length) {
                      <div class="flex items-center gap-4">
                        <span class="text-4xl font-extrabold tabular-nums text-ink">{{ p.rating.average.toFixed(1) }}</span>
                        <app-rating-stars [rating]="p.rating.average" [count]="p.rating.count" [size]="18" tone="text-warning" />
                      </div>
                      <ul class="mt-5 divide-y divide-line">
                        @for (r of catalog.reviews(); track r.id) {
                          <li class="py-4">
                            <div class="flex items-center gap-3">
                              <app-rating-stars [rating]="r.rating" [showCount]="false" tone="text-warning" />
                              <span class="text-xs text-muted">{{ r.createdAt | date: 'mediumDate' }}</span>
                            </div>
                            @if (r.title) {
                              <p class="mt-1.5 font-semibold text-ink">{{ r.title }}</p>
                            }
                            @if (r.body) {
                              <p class="mt-1 text-sm leading-relaxed text-muted">{{ r.body }}</p>
                            }
                          </li>
                        }
                      </ul>
                    } @else {
                      <p class="text-sm text-muted">{{ 'storefront.product.noReviews' | translate }}</p>
                    }
                    <app-review-composer class="mt-5 border-t border-line pt-5" [productId]="p.id" [productSlug]="p.slug" />
                  }
                }
              </div>
            </section>

            @if (catalog.related().length) {
              <section class="mt-10">
                <h2 class="font-heading text-xl font-bold text-ink">{{ 'storefront.product.related' | translate }}</h2>
                <ul class="mt-3 grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 lg:grid-cols-4">
                  @for (r of catalog.related(); track r.id) {
                    <li><app-a-product-card [product]="r" /></li>
                  }
                </ul>
              </section>
            }
          </div>
        } @else {
          <div class="h-28 bg-primary" aria-hidden="true"></div>
          <div class="mx-auto grid max-w-screen-2xl gap-8 px-4 py-6 sm:px-6 lg:grid-cols-2" aria-hidden="true">
            <div class="skeleton aspect-square rounded-card"></div>
            <div class="space-y-4">
              <div class="skeleton h-8 w-1/3 rounded"></div>
              <div class="skeleton h-24 w-full rounded"></div>
              <div class="skeleton h-11 w-2/3 rounded"></div>
            </div>
          </div>
        }
      }
    }
  `,
})
export class ADetailComponent {
  protected readonly cart = inject(CartStore);
  protected readonly catalog = inject(CatalogStore);
  protected readonly buy = createProductPurchase(this.catalog.product);
  private readonly tenant = inject(TenantConfigService);
  private readonly language = inject(LanguageService);
  private readonly translate = inject(TranslateService);

  // Arriving from "Review" on an order (#write-review) opens the Reviews tab.
  protected readonly tab = signal<ATab>(inject(ActivatedRoute).snapshot.fragment === 'write-review' && this.buy.reviewsOn() ? 'reviews' : 'description');
  protected readonly tabs = computed<ATab[]>(() => (this.buy.reviewsOn() ? ['description', 'specs', 'reviews'] : ['description', 'specs']));
  protected readonly features = computed(() => toFeatureList(this.language.text(this.buy.product()?.description ?? undefined)));

  protected readonly detailRows = computed(() => {
    const p = this.buy.product();
    if (!p) return [];
    this.language.current(); // re-evaluate labels on language change
    const t = (k: string): string => this.translate.instant(k);
    const rows = [
      { label: t('skinA.brand'), value: this.tenant.config()?.brand_name ?? '' },
      { label: t('skinA.category'), value: p.category ? this.language.text(p.category.name) : '—' },
      { label: t('skinA.sku'), value: this.buy.variant()?.sku ?? '—' },
      { label: t('skinA.availability'), value: this.buy.stockText() },
    ];
    for (const g of p.optionGroups) rows.push({ label: this.buy.optionLabel(g.name), value: g.values.join(', ') });
    if (this.buy.reviewsOn() && p.rating.count) rows.push({ label: t('skinA.rating'), value: `${p.rating.average.toFixed(1)} / 5 (${p.rating.count})` });
    return rows;
  });

  protected openTab(t: ATab): void {
    this.tab.set(t);
    document.getElementById('a-tab-' + t)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  protected variantLabel(options: Record<string, string>): string {
    return Object.entries(options)
      .map(([k, v]) => `${this.buy.optionLabel(k)}: ${v}`)
      .join(' · ');
  }

  protected stockLabel(status: string): string {
    return status === 'out_of_stock' ? 'storefront.product.outOfStock' : status === 'low_stock' ? 'skinA.lowStockShort' : 'storefront.product.inStock';
  }

  /** Arrow keys move between tabs (WAI-ARIA tabs pattern). */
  protected onTabKey(event: KeyboardEvent): void {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    const list = this.tabs();
    const i = list.indexOf(this.tab());
    const next = list[(i + (event.key === 'ArrowRight' ? 1 : list.length - 1)) % list.length];
    this.tab.set(next);
    document.getElementById('a-tab-' + next)?.focus();
    event.preventDefault();
  }
}
