import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { LucideCheck, LucideChevronRight, LucideLoaderCircle, LucideShoppingBag, LucideTruck } from '@lucide/angular';
import { CartStore } from '../../core/stores/cart.store';
import { CatalogStore } from '../../core/stores/catalog.store';
import { findVariant, initialSelection, isOptionAvailable, selectOption, type OptionSelection } from '../../core/stores/variant-selection';
import { TenantConfigService } from '../../core/tenant/tenant-config.service';
import { ShopConfigService } from '../../core/config/shop-config.service';
import { LanguageService } from '../../core/i18n/language.service';
import { ProductImageComponent } from '../../shared/components/product-image.component';
import { QuantityStepperComponent } from '../../shared/components/quantity-stepper.component';
import { RatingStarsComponent } from '../../shared/components/rating-stars.component';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { MoneyPipe, formatMoney } from '../../shared/pipes/money.pipe';
import { BaseProductCardComponent } from './base-product-card.component';
import { BaseErrorComponent } from './base-states.component';

/** Option names we have translations for; anything else is shown as stored. */
const KNOWN_OPTIONS = new Set(['colour', 'size', 'weight', 'storage', 'connectivity', 'strap', 'memory', 'pack', 'grind', 'bundle', 'frequency']);

/** Neutral product page: gallery, options, stock, quantity, add to cart, description, reviews, related. */
@Component({
  selector: 'app-base-detail',
  imports: [
    RouterLink,
    DatePipe,
    TranslatePipe,
    LocalizePipe,
    MoneyPipe,
    ProductImageComponent,
    QuantityStepperComponent,
    RatingStarsComponent,
    BaseProductCardComponent,
    BaseErrorComponent,
    LucideChevronRight,
    LucideShoppingBag,
    LucideCheck,
    LucideLoaderCircle,
    LucideTruck,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      @switch (catalog.productState()) {
        @case ('not_found') {
          <div class="mx-auto max-w-md py-20 text-center">
            <h1 class="text-2xl font-semibold text-ink">{{ 'storefront.product.notFoundTitle' | translate }}</h1>
            <p class="mt-2 text-muted">{{ 'storefront.product.notFoundBody' | translate }}</p>
            <a routerLink="/products" class="mt-6 inline-flex h-11 items-center rounded-btn bg-primary px-5 text-sm font-semibold text-primary-contrast">{{ 'storefront.product.backToProducts' | translate }}</a>
          </div>
        }
        @case ('error') {
          <div class="py-16"><app-base-error (retry)="retry()" /></div>
        }
        @default {
          @if (catalog.product(); as p) {
            <nav class="flex flex-wrap items-center gap-1 text-sm text-muted" [attr.aria-label]="'storefront.product.breadcrumb' | translate">
              <a routerLink="/" class="hover:text-ink">{{ 'storefront.nav.home' | translate }}</a>
              <svg lucideChevronRight [size]="14"></svg>
              @if (p.category; as c) {
                <a routerLink="/products" [queryParams]="{ category: c.slug }" class="hover:text-ink">{{ c.name | localize }}</a>
                <svg lucideChevronRight [size]="14"></svg>
              }
              <span class="line-clamp-1 text-ink" aria-current="page">{{ p.name | localize }}</span>
            </nav>

            <div class="mt-6 grid gap-8 lg:grid-cols-2 lg:gap-12">
              <!-- Gallery -->
              <div>
                <app-product-image [src]="images()[activeImage()]?.url" [alt]="p.name | localize" [priority]="true" sizes="(min-width: 1024px) 600px, 100vw" boxClass="rounded-card border border-line" />
                @if (images().length > 1) {
                  <ul class="mt-3 grid grid-cols-5 gap-2" role="list">
                    @for (img of images(); track img.url; let i = $index) {
                      <li>
                        <button type="button" class="block w-full overflow-hidden rounded-card border-2 transition-colors" [class]="i === activeImage() ? 'border-primary' : 'border-transparent hover:border-line'" [attr.aria-label]="'storefront.product.showImage' | translate: { n: i + 1 }" [attr.aria-pressed]="i === activeImage()" (click)="activeImage.set(i)">
                          <app-product-image [src]="img.url" alt="" sizes="120px" />
                        </button>
                      </li>
                    }
                  </ul>
                }
              </div>

              <!-- Buy box -->
              <div>
                <h1 class="text-2xl font-semibold leading-tight text-ink sm:text-3xl">{{ p.name | localize }}</h1>
                @if (reviewsOn() && p.rating.count > 0) {
                  <div class="mt-2"><app-rating-stars [rating]="p.rating.average" [count]="p.rating.count" [size]="16" /></div>
                }
                <div class="mt-4 flex flex-wrap items-baseline gap-3">
                  <span class="text-3xl font-bold tabular-nums text-ink">{{ (variant()?.price ?? p.price) | money }}</span>
                  @if (p.compareAtPrice && p.compareAtPrice > (variant()?.price ?? p.price)) {
                    <span class="text-lg tabular-nums text-muted line-through">{{ p.compareAtPrice | money }}</span>
                    @if (p.discountPercent) {
                      <span class="rounded-btn bg-danger px-2 py-0.5 text-xs font-bold text-surface">{{ 'storefront.product.percentOff' | translate: { percent: p.discountPercent } }}</span>
                    }
                  }
                </div>
                <p class="mt-1 text-xs text-muted">{{ 'storefront.product.taxIncluded' | translate }}</p>

                @for (group of p.optionGroups; track group.name) {
                  <fieldset class="mt-6">
                    <legend class="text-sm font-medium text-ink">
                      {{ optionLabel(group.name) }}: <span class="text-muted">{{ selection()[group.name] }}</span>
                    </legend>
                    <div class="mt-2 flex flex-wrap gap-2">
                      @for (value of group.values; track value) {
                        @let selected = selection()[group.name] === value;
                        @let available = optionAvailable(group.name, value);
                        <button
                          type="button"
                          class="min-h-10 min-w-12 rounded-btn border px-4 text-sm font-medium transition-colors"
                          [class]="selected ? 'border-primary bg-primary text-primary-contrast' : available ? 'border-line bg-surface text-ink hover:border-primary' : 'border-dashed border-line bg-surface text-muted line-through'"
                          [attr.aria-pressed]="selected"
                          (click)="choose(group.name, value)"
                        >
                          {{ value }}
                        </button>
                      }
                    </div>
                  </fieldset>
                }

                <p class="mt-6 text-sm font-medium" [class]="stockClass()">{{ stockText() }}</p>

                <div class="mt-4 flex flex-wrap items-center gap-3">
                  <app-quantity-stepper [value]="quantity()" [max]="maxQuantity()" [disabled]="!canBuy()" (change)="quantity.set($event)" />
                  <button
                    type="button"
                    class="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-btn bg-primary px-6 text-sm font-semibold text-primary-contrast transition-[transform,opacity] hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none sm:min-w-56"
                    [disabled]="!canBuy() || busy()"
                    (click)="addToCart()"
                  >
                    @if (busy()) {
                      <svg lucideLoaderCircle [size]="18" class="animate-spin"></svg>
                    } @else if (justAdded()) {
                      <svg lucideCheck [size]="18"></svg>{{ 'storefront.product.added' | translate }}
                    } @else {
                      <svg lucideShoppingBag [size]="18"></svg>{{ 'storefront.product.addToCart' | translate }}
                    }
                  </button>
                </div>

                @if (shippingNote(); as note) {
                  <p class="mt-5 flex items-center gap-2 text-sm text-muted"><svg lucideTruck [size]="18" class="text-primary"></svg>{{ note }}</p>
                }

                @if (p.description) {
                  <div class="mt-8 border-t border-line pt-6">
                    <h2 class="text-base font-semibold text-ink">{{ 'storefront.product.description' | translate }}</h2>
                    <p class="mt-2 whitespace-pre-line leading-relaxed text-muted">{{ p.description | localize }}</p>
                  </div>
                }
              </div>
            </div>

            @if (reviewsOn()) {
              <section class="mt-14 border-t border-line pt-8">
                <h2 class="text-xl font-semibold text-ink">{{ 'storefront.product.reviews' | translate }}</h2>
                @if (catalog.reviews().length) {
                  <ul class="mt-4 grid gap-4 md:grid-cols-2">
                    @for (r of catalog.reviews(); track r.id) {
                      <li class="rounded-card border border-line bg-surface p-4">
                        <app-rating-stars [rating]="r.rating" [showCount]="false" />
                        @if (r.title) {
                          <p class="mt-2 font-medium text-ink">{{ r.title }}</p>
                        }
                        @if (r.body) {
                          <p class="mt-1 text-sm text-muted">{{ r.body }}</p>
                        }
                        <p class="mt-2 text-xs text-muted">{{ r.createdAt | date: 'mediumDate' }}</p>
                      </li>
                    }
                  </ul>
                } @else {
                  <p class="mt-3 text-sm text-muted">{{ 'storefront.product.noReviews' | translate }}</p>
                }
              </section>
            }

            @if (catalog.related().length) {
              <section class="mt-14">
                <h2 class="text-xl font-semibold text-ink">{{ 'storefront.product.related' | translate }}</h2>
                <ul class="mt-5 grid grid-cols-2 gap-4 md:grid-cols-4">
                  @for (r of catalog.related(); track r.id) {
                    <li><app-base-product-card [product]="r" /></li>
                  }
                </ul>
              </section>
            }
          } @else {
            <div class="grid gap-8 lg:grid-cols-2" aria-hidden="true">
              <div class="skeleton aspect-square rounded-card"></div>
              <div class="space-y-4">
                <div class="skeleton h-9 w-3/4 rounded"></div>
                <div class="skeleton h-8 w-1/3 rounded"></div>
                <div class="skeleton h-24 w-full rounded"></div>
                <div class="skeleton h-12 w-2/3 rounded"></div>
              </div>
            </div>
          }
        }
      }
    </div>
  `,
})
export class BaseDetailComponent {
  protected readonly catalog = inject(CatalogStore);
  private readonly cart = inject(CartStore);
  private readonly tenant = inject(TenantConfigService);
  private readonly shop = inject(ShopConfigService);
  private readonly language = inject(LanguageService);
  private readonly translate = inject(TranslateService);

  protected readonly selection = signal<OptionSelection>({});
  protected readonly quantity = signal(1);
  protected readonly activeImage = signal(0);

  protected readonly reviewsOn = computed(() => this.tenant.features()?.enable_reviews ?? false);
  protected readonly variant = computed(() => {
    const p = this.catalog.product();
    return p ? findVariant(p.variants, this.selection()) : null;
  });
  protected readonly images = computed(() => {
    const p = this.catalog.product();
    if (!p) return [];
    const v = this.variant();
    // Variant-specific photos first (e.g. the chosen colour), then the rest.
    return v ? [...p.images.filter((i) => i.variantId === v.id), ...p.images.filter((i) => i.variantId !== v.id)] : p.images;
  });
  protected readonly canBuy = computed(() => !!this.variant() && this.variant()!.stock.status !== 'out_of_stock');
  protected readonly maxQuantity = computed(() => Math.min(this.variant()?.stock.quantity ?? 1, 99));
  protected readonly busy = computed(() => !!this.variant() && this.cart.busyVariantId() === this.variant()!.id);
  protected readonly justAdded = computed(() => !!this.variant() && this.cart.lastAdded()?.variantId === this.variant()!.id);

  protected readonly stockClass = computed(() => {
    const s = this.variant()?.stock.status;
    return s === 'in_stock' ? 'text-success' : s === 'low_stock' ? 'text-warning' : 'text-danger';
  });
  protected readonly stockText = computed(() => {
    this.language.current(); // re-evaluate on language change
    const v = this.variant();
    if (!v) return this.t('storefront.product.unavailable');
    if (v.stock.status === 'out_of_stock') return this.t('storefront.product.outOfStock');
    if (v.stock.status === 'low_stock') return this.t('storefront.product.lowStock', { count: v.stock.quantity });
    return this.t('storefront.product.inStock');
  });
  protected readonly shippingNote = computed(() => {
    this.language.current();
    const threshold = this.shop.config()?.shipping.freeShippingThreshold;
    return threshold ? this.t('storefront.product.freeShippingAbove', { amount: formatMoney(threshold, this.language.current()) }) : null;
  });

  constructor() {
    // New product → reset option choice, quantity and gallery.
    effect(() => {
      const p = this.catalog.product();
      untracked(() => {
        this.selection.set(p ? initialSelection(p) : {});
        this.quantity.set(1);
        this.activeImage.set(0);
      });
    });
    // Different variant → keep quantity within its stock and show its photo.
    effect(() => {
      const max = this.maxQuantity();
      this.variant();
      untracked(() => {
        if (this.quantity() > max) this.quantity.set(Math.max(1, max));
        this.activeImage.set(0);
      });
    });
  }

  protected optionLabel(name: string): string {
    return KNOWN_OPTIONS.has(name) ? this.t(`storefront.option.${name}`) : name.charAt(0).toUpperCase() + name.slice(1);
  }

  protected optionAvailable(name: string, value: string): boolean {
    const p = this.catalog.product();
    return p ? isOptionAvailable(p.variants, this.selection(), name, value) : false;
  }

  protected choose(name: string, value: string): void {
    const p = this.catalog.product();
    if (p) this.selection.set(selectOption(p.variants, this.selection(), name, value));
  }

  protected async addToCart(): Promise<void> {
    const v = this.variant();
    const p = this.catalog.product();
    if (v && p) await this.cart.add(v.id, this.quantity(), p.name);
  }

  protected retry(): void {
    void this.catalog.retryProduct();
  }

  private t(key: string, params?: Record<string, unknown>): string {
    return this.translate.instant(key, params);
  }
}
