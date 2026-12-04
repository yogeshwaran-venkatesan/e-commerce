import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { DatePipe, isPlatformBrowser } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideCheck, LucideChevronDown, LucideLoaderCircle } from '@lucide/angular';
import { ShopConfigService } from '../../core/config/shop-config.service';
import { LanguageService } from '../../core/i18n/language.service';
import { CartStore } from '../../core/stores/cart.store';
import { CatalogStore } from '../../core/stores/catalog.store';
import { createProductPurchase } from '../../core/stores/product-purchase';
import { firstSentence, restAfterFirstSentence, toFeatureList } from '../../core/stores/product-facts';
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
import { BProductCardComponent } from './b-product-card.component';
import { BQuickViewComponent } from './b-quick-view.component';
import { BUiStore } from './b-ui.store';
import { StockAlertComponent } from '../shared/stock-alert.component';

type BSection = 'description' | 'details' | 'reviews' | 'delivery';
type BAccordion = 'details' | 'options' | 'reviews' | 'delivery';

/**
 * Layout B product detail (prototype B): a dark charcoal editorial page. A bar of
 * centred section links (scroll-spy) under the dark header; a split hero — large
 * serif headline + long-form copy + buy controls on the left, a three-panel photo
 * strip on the right; below, a photo collage beside accordion rows with 1px
 * dividers (details, options, reviews, delivery). No dense tables.
 */
@Component({
  selector: 'app-b-detail',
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
    BaseErrorComponent,
    ProductNotFoundComponent,
    WishlistButtonComponent,
    ShareButtonComponent,
    ReviewComposerComponent,
    BProductCardComponent,
    BQuickViewComponent,
    LucideChevronDown,
    LucideCheck,
    LucideLoaderCircle,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:scroll)': 'onScroll()' },
  template: `
    @switch (catalog.productState()) {
      @case ('not_found') {
        <app-product-not-found />
      }
      @case ('error') {
        <div class="px-4 py-16"><app-base-error (retry)="catalog.retryProduct()" /></div>
      }
      @default {
        <div class="bg-primary text-primary-contrast">
          <!-- Editorial section bar -->
          <nav class="sticky top-16 z-30 border-y border-primary-contrast/10 bg-primary/95 backdrop-blur" [attr.aria-label]="'skinB.sections' | translate">
            <div class="mx-auto flex h-12 max-w-7xl items-center gap-4 px-5 sm:px-8">
              <ul class="no-scrollbar mx-auto flex items-center gap-6 overflow-x-auto sm:gap-9">
                @for (s of sections(); track s) {
                  <li>
                    <button
                      type="button"
                      class="relative h-12 whitespace-nowrap text-sm transition-colors"
                      [class]="active() === s ? 'text-primary-contrast' : 'text-primary-contrast/60 hover:text-primary-contrast'"
                      [attr.aria-current]="active() === s ? 'true' : null"
                      (click)="goTo(s)"
                    >
                      {{ 'skinB.section.' + s | translate }}
                      <span class="absolute inset-x-0 bottom-2.5 h-px origin-left bg-accent transition-transform duration-300" [class]="active() === s ? 'scale-x-100' : 'scale-x-0'" aria-hidden="true"></span>
                    </button>
                  </li>
                }
              </ul>
            </div>
          </nav>

          @if (buy.product(); as p) {
            <!-- Split hero -->
            <section id="b-description" class="mx-auto grid max-w-7xl scroll-mt-32 gap-10 px-5 py-12 sm:px-8 lg:grid-cols-2 lg:gap-14 lg:py-16">
              <div class="flex flex-col">
                <nav class="text-xs uppercase tracking-[0.2em] text-primary-contrast/55" [attr.aria-label]="'storefront.product.breadcrumb' | translate">
                  <a routerLink="/products" class="hover:text-primary-contrast">{{ 'storefront.nav.allProducts' | translate }}</a>
                  @if (p.category; as c) {
                    <span aria-hidden="true"> / </span>
                    <a routerLink="/products" [queryParams]="{ category: c.slug }" class="hover:text-primary-contrast">{{ c.name | localize }}</a>
                  }
                </nav>
                <h1 class="mt-4 font-heading text-4xl leading-[1.1] sm:text-5xl">{{ p.name | localize }}</h1>
                @if (lead()) {
                  <p class="mt-6 max-w-xl text-lg leading-relaxed text-primary-contrast/85">{{ lead() }}</p>
                }
                @if (body()) {
                  <p class="mt-4 max-w-xl leading-relaxed text-primary-contrast/65">{{ body() }}</p>
                }

                <p class="mt-8 flex items-baseline gap-3 text-2xl tabular-nums">
                  {{ buy.price() | money }}
                  @if (buy.compareAt(); as c) {
                    <span class="text-base text-primary-contrast/50 line-through">{{ c | money }}</span>
                    <span class="bg-accent px-2 py-0.5 text-xs font-semibold text-accent-contrast">{{ 'storefront.product.percentOff' | translate: { percent: buy.discountPercent() } }}</span>
                  }
                </p>
                <p class="mt-1 text-xs text-primary-contrast/50">{{ 'storefront.product.taxIncluded' | translate }}</p>

                @for (group of p.optionGroups; track group.name) {
                  <fieldset class="mt-7">
                    <legend class="text-xs font-semibold uppercase tracking-[0.18em] text-primary-contrast/70">
                      {{ buy.optionLabel(group.name) }} <span class="ml-2 font-normal normal-case tracking-normal text-primary-contrast">{{ buy.selection()[group.name] }}</span>
                    </legend>
                    <div class="mt-3 flex flex-wrap gap-2">
                      @for (value of group.values; track value) {
                        <button
                          type="button"
                          class="min-h-11 min-w-12 rounded-btn border px-4 text-sm transition-colors"
                          [class]="buy.isSelected(group.name, value) ? 'border-primary-contrast bg-primary-contrast text-primary' : buy.isAvailable(group.name, value) ? 'border-primary-contrast/30 hover:border-primary-contrast' : 'border-dashed border-primary-contrast/20 text-primary-contrast/40 line-through'"
                          [attr.aria-pressed]="buy.isSelected(group.name, value)"
                          (click)="buy.choose(group.name, value)"
                        >
                          {{ value }}
                        </button>
                      }
                    </div>
                  </fieldset>
                }

                <p class="mt-6 text-sm text-primary-contrast/75">{{ buy.stockText() }}</p>
                <div class="mt-4 flex flex-wrap items-center gap-3">
                  <app-quantity-stepper [value]="buy.quantity()" [max]="buy.maxQuantity()" [disabled]="!buy.canBuy()" (change)="buy.setQuantity($event)" />
                  <button
                    type="button"
                    class="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-btn bg-primary-contrast px-8 text-sm font-semibold uppercase tracking-[0.15em] text-primary transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-40 sm:max-w-xs"
                    [disabled]="!buy.canBuy() || buy.busy()"
                    (click)="buy.addToCart()"
                  >
                    @if (buy.busy()) {
                      <svg lucideLoaderCircle [size]="16" class="animate-spin"></svg>
                    } @else if (buy.justAdded()) {
                      <svg lucideCheck [size]="16"></svg>{{ 'storefront.product.added' | translate }}
                    } @else {
                      {{ 'storefront.product.addToCart' | translate }}
                    }
                  </button>
                  <app-wishlist-button
                    [slug]="p.slug"
                    [name]="p.name | localize"
                    [size]="20"
                    buttonClass="grid size-12 place-items-center rounded-btn border border-primary-contrast/30 text-primary-contrast transition-colors hover:border-primary-contrast"
                  />
                  <app-share-button
                    [name]="p.name | localize"
                    [path]="'/products/' + p.slug"
                    [size]="20"
                    buttonClass="grid size-12 place-items-center rounded-btn border border-primary-contrast/30 text-primary-contrast transition-colors hover:border-primary-contrast"
                  />
                </div>
                <app-stock-alert
                  class="mt-4"
                  tone="inverse"
                  [variant]="buy.variant()"
                  [productSlug]="p.slug"
                  [productName]="p.name | localize"
                  buttonClass="inline-flex h-12 items-center justify-center gap-2 rounded-btn border border-primary-contrast/60 px-8 text-sm font-semibold uppercase tracking-[0.15em] text-primary-contrast transition-colors hover:bg-primary-contrast hover:text-primary disabled:opacity-40"
                />
                @if (buy.inCart() > 0) {
                  <p class="mt-3 text-xs text-primary-contrast/70" aria-live="polite">
                    {{ 'storefront.product.inCartCount' | translate: { count: buy.inCart() } }} ·
                    <button type="button" class="font-semibold text-primary-contrast underline-offset-4 hover:underline" (click)="cart.openDrawer()">{{ 'storefront.product.viewCart' | translate }}</button>
                  </p>
                }
                @if (buy.shippingNote(); as note) {
                  <p class="mt-5 text-xs text-primary-contrast/55">{{ note }}</p>
                }
              </div>

              <!-- Three-panel photo strip -->
              <div class="grid grid-cols-3 gap-3 self-start" [attr.aria-label]="'skinB.photos' | translate" role="group">
                @for (img of strip(); track $index; let i = $index) {
                  <button type="button" class="overflow-hidden rounded-card text-left" [attr.aria-label]="'storefront.product.showImage' | translate: { n: i + 1 }" (click)="buy.activeImage.set(i < buy.images().length ? i : 0)">
                    <app-product-image [src]="img" [alt]="i === 0 ? (p.name | localize) : ''" ratio="portrait" [priority]="i === 0" sizes="(min-width: 1024px) 200px, 33vw" boxClass="bg-primary-contrast/5" imgClass="transition-transform duration-700 hover:scale-105" />
                  </button>
                }
              </div>
            </section>

            <!-- Collage + accordions -->
            <section class="mx-auto grid max-w-7xl gap-10 px-5 pb-16 sm:px-8 lg:grid-cols-2 lg:gap-14">
              <div class="grid grid-cols-[1.6fr_1fr] gap-3 self-start" role="group" [attr.aria-label]="'skinB.collage' | translate">
                @if (collage()[0]; as big) {
                  <div class="relative row-span-2 min-h-72 overflow-hidden rounded-card">
                    <app-product-image [src]="big" alt="" ratio="fill" sizes="(min-width: 1024px) 340px, 60vw" boxClass="absolute inset-0 bg-primary-contrast/5" />
                  </div>
                }
                @for (img of collage().slice(1, 3); track $index) {
                  <div class="overflow-hidden rounded-card">
                    <app-product-image [src]="img" alt="" ratio="square" sizes="(min-width: 1024px) 200px, 40vw" boxClass="bg-primary-contrast/5" />
                  </div>
                }
              </div>

              <div id="b-details" class="scroll-mt-32 border-t border-primary-contrast/15">
                @for (row of accordions(); track row) {
                  <div class="border-b border-primary-contrast/15" [id]="'b-acc-' + row">
                    <h2>
                      <button type="button" class="flex w-full items-center justify-between gap-4 py-5 text-left text-lg" [attr.aria-expanded]="isOpen(row)" [attr.aria-controls]="'b-acc-panel-' + row" (click)="toggle(row)">
                        {{ 'skinB.accordion.' + row | translate }}
                        <svg lucideChevronDown [size]="18" [strokeWidth]="1.5" class="shrink-0 transition-transform duration-300" [class.rotate-180]="isOpen(row)"></svg>
                      </button>
                    </h2>
                    <div [id]="'b-acc-panel-' + row" class="grid transition-[grid-template-rows] duration-300 ease-out" [class]="isOpen(row) ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'">
                      <div class="overflow-hidden" [attr.inert]="isOpen(row) ? null : ''">
                        <div class="pb-6 text-sm leading-relaxed text-primary-contrast/75">
                          @switch (row) {
                            @case ('details') {
                              <ul class="space-y-2">
                                @for (f of features(); track f) {
                                  <li class="flex gap-2.5"><svg lucideCheck [size]="15" class="mt-0.5 shrink-0 text-primary-contrast/50"></svg>{{ f }}</li>
                                }
                              </ul>
                              @if (buy.variant(); as v) {
                                <p class="mt-4 text-xs text-primary-contrast/50">{{ 'skinB.reference' | translate }} {{ v.sku }}</p>
                              }
                            }
                            @case ('options') {
                              @for (group of p.optionGroups; track group.name) {
                                <p class="mb-3">
                                  <span class="text-primary-contrast">{{ buy.optionLabel(group.name) }}</span> —
                                  @for (value of group.values; track value; let last = $last) {
                                    <span [class]="buy.isAvailable(group.name, value) ? '' : 'line-through opacity-50'">{{ value }}</span>{{ last ? '' : ', ' }}
                                  }
                                </p>
                              }
                              <p class="text-primary-contrast/55">{{ 'skinB.optionsHint' | translate }}</p>
                            }
                            @case ('reviews') {
                              <div id="b-reviews" class="scroll-mt-32">
                                @if (catalog.reviews().length) {
                                  <app-rating-stars [rating]="p.rating.average" [count]="p.rating.count" [size]="15" tone="text-primary-contrast" />
                                  <ul class="mt-4 space-y-5">
                                    @for (r of catalog.reviews(); track r.id) {
                                      <li>
                                        <app-rating-stars [rating]="r.rating" [showCount]="false" [size]="12" tone="text-primary-contrast" />
                                        @if (r.title) {
                                          <p class="mt-1 font-heading text-base text-primary-contrast">{{ r.title }}</p>
                                        }
                                        @if (r.body) {
                                          <p class="mt-1">{{ r.body }}</p>
                                        }
                                        <p class="mt-1 text-xs text-primary-contrast/45">{{ r.createdAt | date: 'mediumDate' }}</p>
                                      </li>
                                    }
                                  </ul>
                                } @else {
                                  <p>{{ 'storefront.product.noReviews' | translate }}</p>
                                }
                                <app-review-composer class="mt-6" tone="inverse" [productId]="p.id" [productSlug]="p.slug" />
                              </div>
                            }
                            @case ('delivery') {
                              <ul class="space-y-3">
                                @for (o of shippingOptions(); track o.id) {
                                  <li class="flex justify-between gap-4">
                                    <span>
                                      <span class="text-primary-contrast">{{ o.label | localize }}</span>
                                      <span class="block text-xs text-primary-contrast/55">{{ 'skinB.eta' | translate: { min: o.etaDays.min, max: o.etaDays.max } }}</span>
                                    </span>
                                    <span class="tabular-nums">
                                      @if (o.fee === 0) { {{ 'storefront.cart.free' | translate }} } @else { {{ o.fee | money }} }
                                    </span>
                                  </li>
                                }
                              </ul>
                              @if (buy.shippingNote(); as note) {
                                <p class="mt-4 text-primary-contrast/55">{{ note }}</p>
                              }
                            }
                          }
                        </div>
                      </div>
                    </div>
                  </div>
                }
                <div id="b-delivery" class="scroll-mt-32"></div>
              </div>
            </section>
          } @else {
            <div class="mx-auto grid max-w-7xl gap-10 px-5 py-14 sm:px-8 lg:grid-cols-2" aria-hidden="true">
              <div class="space-y-5">
                <div class="h-12 w-3/4 animate-pulse bg-primary-contrast/10"></div>
                <div class="h-32 w-full animate-pulse bg-primary-contrast/10"></div>
                <div class="h-12 w-1/2 animate-pulse bg-primary-contrast/10"></div>
              </div>
              <div class="grid grid-cols-3 gap-3">
                @for (i of [0, 1, 2]; track i) {
                  <div class="aspect-[3/4] animate-pulse bg-primary-contrast/10"></div>
                }
              </div>
            </div>
          }
        </div>

        @if (catalog.related().length) {
          <section class="mx-auto max-w-7xl px-5 py-16 sm:px-8">
            <h2 class="font-heading text-3xl text-ink">{{ 'storefront.product.related' | translate }}</h2>
            <ul class="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
              @for (r of catalog.related().slice(0, 3); track r.id) {
                <li><app-b-product-card [product]="r" [quickViewEnabled]="true" (quickView)="quickSlug.set($event.slug)" /></li>
              }
            </ul>
          </section>
          <app-b-quick-view [slug]="quickSlug()" (close)="quickSlug.set(null)" />
        }
      }
    }
  `,
})
export class BDetailComponent {
  protected readonly cart = inject(CartStore);
  protected readonly catalog = inject(CatalogStore);
  protected readonly buy = createProductPurchase(this.catalog.product);
  private readonly ui = inject(BUiStore);
  private readonly shop = inject(ShopConfigService);
  private readonly language = inject(LanguageService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly quickSlug = signal<string | null>(null);
  protected readonly active = signal<BSection>('description');
  // Arriving from "Review" on an order (#write-review) opens the reviews row too.
  private readonly openRows = signal<ReadonlySet<BAccordion>>(
    new Set<BAccordion>(inject(ActivatedRoute).snapshot.fragment === 'write-review' && this.buy.reviewsOn() ? ['details', 'reviews'] : ['details']),
  );

  private readonly description = computed(() => this.language.text(this.buy.product()?.description ?? undefined));
  protected readonly lead = computed(() => firstSentence(this.description()));
  protected readonly body = computed(() => restAfterFirstSentence(this.description()));
  protected readonly features = computed(() => toFeatureList(this.description()));
  protected readonly shippingOptions = computed(() => this.shop.config()?.shipping.options ?? []);

  protected readonly sections = computed<BSection[]>(() => (this.buy.reviewsOn() ? ['description', 'details', 'reviews', 'delivery'] : ['description', 'details', 'delivery']));
  protected readonly accordions = computed<BAccordion[]>(() => {
    const rows: BAccordion[] = ['details'];
    if (this.buy.product()?.optionGroups.length) rows.push('options');
    if (this.buy.reviewsOn()) rows.push('reviews');
    rows.push('delivery');
    return rows;
  });

  /** Every distinct photo we can show: this product's, then related products' (editorial fill). */
  private readonly photoPool = computed(() => {
    const urls = [
      ...this.buy.images().map((i) => i.url),
      ...this.catalog.related().flatMap((r) => [r.image?.url, r.secondaryImage?.url]),
    ].filter((u): u is string => !!u);
    return [...new Set(urls)];
  });
  protected readonly strip = computed(() => this.fill(this.photoPool(), 0, 3));
  protected readonly collage = computed(() => this.fill(this.photoPool(), 3, 3));

  private scrollFrame = 0;

  constructor() {
    this.ui.darkHeader.set(true);
    inject(DestroyRef).onDestroy(() => {
      this.ui.darkHeader.set(false);
      if (this.isBrowser) cancelAnimationFrame(this.scrollFrame);
    });
  }

  protected isOpen(row: BAccordion): boolean {
    return this.openRows().has(row);
  }

  protected toggle(row: BAccordion): void {
    this.openRows.update((s) => {
      const next = new Set(s);
      if (next.has(row)) next.delete(row);
      else next.add(row);
      return next;
    });
  }

  /** Section links: open the matching accordion row, then scroll to it. */
  protected goTo(section: BSection): void {
    if (section !== 'description') this.openRows.update((s) => new Set(s).add(section === 'details' ? 'details' : section));
    this.active.set(section);
    const id = section === 'description' ? 'b-description' : section === 'details' ? 'b-details' : `b-acc-${section}`;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Wait one frame so a just-opened accordion has its height before scrolling.
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }));
  }

  /** Scroll-spy for the section bar (throttled to one check per frame). */
  protected onScroll(): void {
    if (!this.isBrowser || this.scrollFrame) return;
    this.scrollFrame = requestAnimationFrame(() => {
      this.scrollFrame = 0;
      const marker = 160;
      let current: BSection = 'description';
      for (const s of this.sections()) {
        const id = s === 'description' ? 'b-description' : s === 'details' ? 'b-details' : `b-acc-${s}`;
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= marker) current = s;
      }
      if (current !== this.active()) this.active.set(current);
    });
  }

  /** `count` photos starting at `offset`, cycling through the pool when it is short. */
  private fill(pool: string[], offset: number, count: number): string[] {
    if (!pool.length) return [];
    return Array.from({ length: count }, (_, i) => pool[(offset + i) % pool.length]);
  }
}
