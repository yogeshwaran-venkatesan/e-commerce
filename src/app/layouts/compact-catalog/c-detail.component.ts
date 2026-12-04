import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { LucideBadgeCheck, LucideCheck, LucideChevronRight, LucideDownload, LucideLoaderCircle, LucideSend, LucideShoppingCart, LucideStar, LucideTruck } from '@lucide/angular';
import { ShopConfigService } from '../../core/config/shop-config.service';
import { LanguageService } from '../../core/i18n/language.service';
import { CartStore } from '../../core/stores/cart.store';
import { CatalogStore } from '../../core/stores/catalog.store';
import { toFeatureList } from '../../core/stores/product-facts';
import { createProductPurchase } from '../../core/stores/product-purchase';
import { TenantConfigService } from '../../core/tenant/tenant-config.service';
import { ProductImageComponent } from '../../shared/components/product-image.component';
import { QuantityStepperComponent } from '../../shared/components/quantity-stepper.component';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { MoneyPipe, formatMoney } from '../../shared/pipes/money.pipe';
import { BaseErrorComponent } from '../base/base-states.component';
import { ProductNotFoundComponent } from '../shared/product-not-found.component';
import { WishlistButtonComponent } from '../shared/wishlist-button.component';
import { ShareButtonComponent } from '../shared/share-button.component';
import { ProductReviewsComponent } from '../shared/product-reviews.component';
import { CPincodeCheckComponent } from './c-pincode-check.component';
import { CProductCardComponent } from './c-product-card.component';
import { StockAlertComponent } from '../shared/stock-alert.component';

const PHONE = /^(?:\+?91)?[6-9]\d{9}$/;

/**
 * Layout C product detail (prototype C): full-width forest-green container with
 * white text, `grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-8`.
 *  Left — "Product specification": photo + buy controls, then a 2-column bulleted
 *         feature checklist built from the product's description and options.
 *  Right — "Bulk order resources": orange "Download PDF" (print-friendly product
 *         sheet via the browser's Save as PDF) and, for shops with bulk quotes on,
 *         a "Quick order" form (name, quantity, phone) that opens a pre-filled
 *         WhatsApp chat with the shop. Shops without bulk quotes get the delivery
 *         pincode check and delivery options there instead.
 */
@Component({
  selector: 'app-c-detail',
  imports: [
    StockAlertComponent,
    RouterLink,
    TranslatePipe,
    LocalizePipe,
    MoneyPipe,
    ProductImageComponent,
    QuantityStepperComponent,
    BaseErrorComponent,
    ProductNotFoundComponent,
    WishlistButtonComponent,
    ShareButtonComponent,
    ProductReviewsComponent,
    CPincodeCheckComponent,
    CProductCardComponent,
    LucideChevronRight,
    LucideShoppingCart,
    LucideCheck,
    LucideLoaderCircle,
    LucideDownload,
    LucideSend,
    LucideStar,
    LucideTruck,
    LucideBadgeCheck,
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
          <section class="bg-primary text-primary-contrast print:bg-transparent print:text-ink">
            <div class="mx-auto max-w-7xl">
              <!-- Title bar -->
              <div class="flex flex-wrap items-center justify-between gap-3 border-b border-primary-contrast/15 px-4 py-4 sm:px-6 print:border-line">
                <div class="min-w-0">
                  <nav class="flex flex-wrap items-center gap-1 text-xs text-primary-contrast/65 print:hidden" [attr.aria-label]="'storefront.product.breadcrumb' | translate">
                    <a routerLink="/" class="hover:text-primary-contrast">{{ 'storefront.nav.home' | translate }}</a>
                    <svg lucideChevronRight [size]="12"></svg>
                    @if (p.category; as c) {
                      <a routerLink="/products" [queryParams]="{ category: c.slug }" class="hover:text-primary-contrast">{{ c.name | localize }}</a>
                      <svg lucideChevronRight [size]="12"></svg>
                    }
                    <span aria-current="page">{{ 'skinC.specification' | translate }}</span>
                  </nav>
                  <h1 class="mt-1 font-heading text-2xl font-bold tracking-tight sm:text-3xl">{{ p.name | localize }}</h1>
                </div>
                @if (buy.reviewsOn() && p.rating.count > 0) {
                  <span class="inline-flex h-8 items-center gap-1.5 rounded-full bg-accent px-3 text-xs font-semibold text-accent-contrast">
                    <svg lucideStar [size]="13" class="fill-current"></svg>{{ 'skinC.rated' | translate: { rating: p.rating.average.toFixed(1), count: p.rating.count } }}
                  </span>
                }
              </div>

              <div class="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr]">
                <!-- Left: product + features -->
                <div class="px-4 py-6 sm:px-6 lg:pr-8">
                  <div class="grid gap-5 sm:grid-cols-[220px_1fr]">
                    <div>
                      <app-product-image [src]="buy.images()[buy.activeImage()]?.url" [alt]="p.name | localize" [priority]="true" sizes="220px" boxClass="rounded-card bg-primary-contrast/10" />
                      @if (buy.images().length > 1) {
                        <ul class="mt-2 grid grid-cols-4 gap-1.5 print:hidden" role="list">
                          @for (img of buy.images(); track img.url; let i = $index) {
                            <li>
                              <button type="button" class="block w-full overflow-hidden rounded-btn ring-2 transition" [class]="i === buy.activeImage() ? 'ring-accent' : 'ring-transparent opacity-70 hover:opacity-100'" [attr.aria-label]="'storefront.product.showImage' | translate: { n: i + 1 }" [attr.aria-pressed]="i === buy.activeImage()" (click)="buy.activeImage.set(i)">
                                <app-product-image [src]="img.url" alt="" sizes="56px" />
                              </button>
                            </li>
                          }
                        </ul>
                      }
                    </div>

                    <div>
                      <div class="flex flex-wrap items-baseline gap-2.5">
                        <span class="text-3xl font-bold tabular-nums">{{ buy.price() | money }}</span>
                        @if (buy.compareAt(); as c) {
                          <span class="text-base tabular-nums text-primary-contrast/60 line-through print:text-muted">{{ c | money }}</span>
                          <span class="rounded-btn bg-accent px-1.5 py-0.5 text-xs font-bold text-accent-contrast">-{{ buy.discountPercent() }}%</span>
                        }
                      </div>
                      <p class="mt-0.5 text-xs text-primary-contrast/65 print:text-muted">{{ 'storefront.product.taxIncluded' | translate }}</p>

                      @for (group of p.optionGroups; track group.name) {
                        <fieldset class="mt-4 print:hidden">
                          <legend class="text-xs font-semibold uppercase tracking-wide text-primary-contrast/75">{{ buy.optionLabel(group.name) }}</legend>
                          <div class="mt-1.5 flex flex-wrap gap-1.5">
                            @for (value of group.values; track value) {
                              <button
                                type="button"
                                class="h-8 rounded-btn border px-3 text-sm font-medium transition-colors"
                                [class]="buy.isSelected(group.name, value) ? 'border-accent bg-accent text-accent-contrast' : buy.isAvailable(group.name, value) ? 'border-primary-contrast/30 hover:border-primary-contrast' : 'border-dashed border-primary-contrast/20 text-primary-contrast/45 line-through'"
                                [attr.aria-pressed]="buy.isSelected(group.name, value)"
                                (click)="buy.choose(group.name, value)"
                              >
                                {{ value }}
                              </button>
                            }
                          </div>
                        </fieldset>
                      }

                      <p class="mt-4 text-sm font-semibold" [class]="buy.stockTone() === 'success' ? 'text-primary-contrast' : 'text-accent'">{{ buy.stockText() }}</p>

                      <div class="mt-3 flex flex-wrap items-center gap-2.5 print:hidden">
                        <div class="text-ink">
                          <app-quantity-stepper [value]="buy.quantity()" [max]="buy.maxQuantity()" [disabled]="!buy.canBuy()" (change)="buy.setQuantity($event)" />
                        </div>
                        <button
                          type="button"
                          class="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-btn bg-accent px-5 text-sm font-semibold text-accent-contrast transition-[opacity,transform] hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 sm:max-w-80 leading-tight"
                          [disabled]="!buy.canBuy() || buy.busy()"
                          (click)="buy.addToCart()"
                        >
                          @if (buy.busy()) {
                            <svg lucideLoaderCircle [size]="17" class="animate-spin"></svg>
                          } @else if (buy.justAdded()) {
                            <svg lucideCheck [size]="17"></svg>{{ 'storefront.product.added' | translate }}
                          } @else {
                            <svg lucideShoppingCart [size]="17"></svg>{{ 'storefront.product.addToCart' | translate }}
                          }
                        </button>
                        <app-wishlist-button
                          [slug]="p.slug"
                          [name]="p.name | localize"
                          [size]="18"
                          buttonClass="grid size-10 shrink-0 place-items-center rounded-btn border border-primary-contrast/30 text-primary-contrast transition-colors hover:border-primary-contrast hover:bg-primary-contrast/10"
                        />
                        <app-share-button
                          class="print:hidden"
                          [name]="p.name | localize"
                          [path]="'/products/' + p.slug"
                          buttonClass="grid size-10 shrink-0 place-items-center rounded-btn border border-primary-contrast/30 text-primary-contrast transition-colors hover:border-primary-contrast hover:bg-primary-contrast/10"
                        />
                      </div>
                      <app-stock-alert
                        class="mt-3 print:hidden"
                        tone="inverse"
                        [variant]="buy.variant()"
                        [productSlug]="p.slug"
                        [productName]="p.name | localize"
                        buttonClass="inline-flex h-10 items-center justify-center gap-2 rounded-btn bg-accent px-5 text-sm font-semibold text-accent-contrast transition-opacity hover:opacity-90 disabled:opacity-50"
                      />
                      @if (buy.inCart() > 0) {
                        <p class="mt-2 text-xs text-primary-contrast/70 print:hidden">
                          {{ 'skinC.inCart' | translate: { count: buy.inCart() } }} ·
                          <button type="button" class="font-semibold text-primary-contrast underline-offset-2 hover:underline" (click)="cart.openDrawer()">{{ 'storefront.product.viewCart' | translate }}</button>
                        </p>
                      }
                    </div>
                  </div>

                  <h2 class="mt-8 font-heading text-lg font-semibold">{{ 'skinC.features' | translate }}</h2>
                  <ul class="mt-3 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
                    @for (f of features(); track f) {
                      <li class="flex gap-2 text-primary-contrast/85 print:text-ink">
                        <span class="mt-[7px] size-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true"></span>{{ f }}
                      </li>
                    }
                  </ul>
                </div>

                <!-- Right: bulk resources + quick order / delivery -->
                <aside class="border-t border-primary-contrast/15 bg-ink/15 px-4 py-6 sm:px-6 lg:border-l lg:border-t-0 print:hidden">
                  <h2 class="font-heading text-lg font-semibold">{{ 'skinC.bulk.title' | translate }}</h2>
                  <p class="mt-1.5 text-sm text-primary-contrast/75">{{ 'skinC.bulk.body' | translate }}</p>
                  <button type="button" class="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-accent text-sm font-semibold text-accent-contrast transition-[opacity,transform] hover:opacity-90 active:scale-[0.98]" (click)="downloadSheet()">
                    <svg lucideDownload [size]="16"></svg>{{ 'skinC.bulk.download' | translate }}
                  </button>

                  <div class="my-6 h-px bg-primary-contrast/15" aria-hidden="true"></div>

                  @if (bulkOn()) {
                    <h2 class="font-heading text-lg font-semibold">{{ 'skinC.quick.title' | translate }}</h2>
                    <p class="mt-1 text-xs text-primary-contrast/70">{{ 'skinC.quick.body' | translate }}</p>
                    <form class="mt-3 space-y-2.5" novalidate (submit)="sendQuickOrder($event)">
                      <div>
                        <label for="c-q-name" class="sr-only">{{ 'skinC.quick.name' | translate }}</label>
                        <input id="c-q-name" type="text" autocomplete="name" maxlength="60" [value]="qName()" (input)="qName.set($any($event.target).value)" [placeholder]="'skinC.quick.name' | translate" [attr.aria-invalid]="submitted() && !nameOk()" class="h-10 w-full rounded-btn border border-primary-contrast/25 bg-ink/25 px-3 text-sm text-primary-contrast placeholder:text-primary-contrast/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent" />
                      </div>
                      <div>
                        <label for="c-q-qty" class="sr-only">{{ 'skinC.quick.quantity' | translate }}</label>
                        <input id="c-q-qty" type="number" inputmode="numeric" min="1" max="9999" [value]="qQty()" (input)="qQty.set($any($event.target).value)" [placeholder]="'skinC.quick.quantity' | translate" [attr.aria-invalid]="submitted() && !qtyOk()" class="h-10 w-full rounded-btn border border-primary-contrast/25 bg-ink/25 px-3 text-sm text-primary-contrast placeholder:text-primary-contrast/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent" />
                      </div>
                      <div>
                        <label for="c-q-phone" class="sr-only">{{ 'skinC.quick.phone' | translate }}</label>
                        <input id="c-q-phone" type="tel" autocomplete="tel" maxlength="16" [value]="qPhone()" (input)="qPhone.set($any($event.target).value)" [placeholder]="'skinC.quick.phone' | translate" [attr.aria-invalid]="submitted() && !phoneOk()" class="h-10 w-full rounded-btn border border-primary-contrast/25 bg-ink/25 px-3 text-sm text-primary-contrast placeholder:text-primary-contrast/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent" />
                      </div>
                      @if (submitted() && !formOk()) {
                        <p class="text-xs font-medium text-accent" role="alert">{{ 'skinC.quick.invalid' | translate }}</p>
                      }
                      <button type="submit" class="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-accent text-sm font-semibold text-accent-contrast transition-[opacity,transform] hover:opacity-90 active:scale-[0.98]">
                        <svg lucideSend [size]="15"></svg>{{ 'skinC.quick.submit' | translate }}
                      </button>
                      <p class="text-center text-[11px] text-primary-contrast/60">{{ 'skinC.quick.note' | translate }}</p>
                    </form>
                  } @else {
                    <h2 class="font-heading text-lg font-semibold">{{ 'skinC.delivery.title' | translate }}</h2>
                    @if (zoneCheck()) {
                      <div class="mt-3"><app-c-pincode-check [dark]="true" /></div>
                    }
                    <ul class="mt-3 space-y-2">
                      @for (o of shippingOptions(); track o.id) {
                        <li class="flex items-start gap-2.5 rounded-card border border-primary-contrast/15 px-3 py-2.5 text-sm">
                          <svg lucideTruck [size]="16" class="mt-0.5 shrink-0 text-accent"></svg>
                          <span class="flex-1">
                            <span class="block font-medium">{{ o.label | localize }}</span>
                            @if (o.description) {
                              <span class="block text-xs text-primary-contrast/70">{{ o.description | localize }}</span>
                            }
                          </span>
                          <span class="font-semibold tabular-nums">
                            @if (o.fee === 0) { {{ 'storefront.cart.free' | translate }} } @else { {{ o.fee | money }} }
                          </span>
                        </li>
                      }
                    </ul>
                    @if (buy.shippingNote(); as note) {
                      <p class="mt-3 flex items-center gap-2 text-xs text-primary-contrast/75"><svg lucideBadgeCheck [size]="14" class="text-accent"></svg>{{ note }}</p>
                    }
                  }
                </aside>
              </div>
            </div>
          </section>

          <div class="mx-auto max-w-7xl px-3 sm:px-5 print:hidden">
            <app-product-reviews [product]="p" sectionClass="mt-6 rounded-card border border-line bg-surface p-4 sm:p-5" headingClass="font-heading text-lg font-bold text-ink" />
          </div>

          @if (catalog.related().length) {
            <section class="mx-auto max-w-7xl px-3 py-8 sm:px-5 print:hidden">
              <h2 class="font-heading text-lg font-bold text-ink">{{ 'storefront.product.related' | translate }}</h2>
              <ul class="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
                @for (r of catalog.related(); track r.id) {
                  <li><app-c-product-card [product]="r" /></li>
                }
              </ul>
            </section>
          }
        } @else {
          <div class="bg-primary" aria-hidden="true">
            <div class="mx-auto grid max-w-7xl gap-6 px-6 py-8 lg:grid-cols-[1.4fr_1fr]">
              <div class="space-y-4">
                <div class="h-8 w-2/3 rounded bg-primary-contrast/10"></div>
                <div class="h-56 rounded-card bg-primary-contrast/10"></div>
              </div>
              <div class="h-72 rounded-card bg-primary-contrast/10"></div>
            </div>
          </div>
        }
      }
    }
  `,
})
export class CDetailComponent {
  protected readonly catalog = inject(CatalogStore);
  protected readonly cart = inject(CartStore);
  protected readonly buy = createProductPurchase(this.catalog.product);
  private readonly shop = inject(ShopConfigService);
  private readonly tenant = inject(TenantConfigService);
  private readonly language = inject(LanguageService);
  private readonly translate = inject(TranslateService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly bulkOn = computed(() => this.tenant.features()?.enable_bulk_quote ?? false);
  protected readonly zoneCheck = computed(() => this.tenant.features()?.enable_delivery_zone_check ?? false);
  protected readonly shippingOptions = computed(() => this.shop.config()?.shipping.options ?? []);

  /** Description bullets + facts from the product's own data (options, SKU, category). */
  protected readonly features = computed(() => {
    this.language.current();
    const p = this.buy.product();
    if (!p) return [];
    const facts = toFeatureList(this.language.text(p.description ?? undefined), 8);
    for (const g of p.optionGroups) facts.push(`${this.buy.optionLabel(g.name)}: ${g.values.join(', ')}`);
    if (p.category) facts.push(`${this.translate.instant('skinC.category')}: ${this.language.text(p.category.name)}`);
    const v = this.buy.variant();
    if (v) facts.push(`${this.translate.instant('skinC.sku')}: ${v.sku}`);
    return facts;
  });

  // ── quick order (WhatsApp) ────────────────────────────────────────────────
  protected readonly qName = signal('');
  protected readonly qQty = signal('');
  protected readonly qPhone = signal('');
  protected readonly submitted = signal(false);
  protected readonly nameOk = computed(() => this.qName().trim().length >= 2);
  protected readonly qtyOk = computed(() => /^\d{1,4}$/.test(this.qQty().trim()) && Number(this.qQty()) >= 1);
  protected readonly phoneOk = computed(() => PHONE.test(this.qPhone().replace(/[\s-]/g, '')));
  protected readonly formOk = computed(() => this.nameOk() && this.qtyOk() && this.phoneOk());

  protected sendQuickOrder(event: Event): void {
    event.preventDefault();
    this.submitted.set(true);
    const p = this.buy.product();
    const wa = this.shop.config()?.contact.whatsapp;
    if (!this.formOk() || !p || !wa || !this.isBrowser) return;
    const v = this.buy.variant();
    const option = v ? Object.values(v.options).join(' / ') : '';
    const text = this.translate.instant('skinC.quick.message', {
      product: this.language.text(p.name),
      option: option || '—',
      sku: v?.sku ?? '—',
      quantity: Number(this.qQty()),
      price: formatMoney(this.buy.price(), this.language.current()),
      name: this.qName().trim().slice(0, 60),
      phone: this.qPhone().replace(/[^\d+]/g, ''),
    });
    window.open(`https://wa.me/${wa.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  }

  /** The page has print styles (header, footer and forms hidden), so "Save as PDF" gives a clean product sheet. */
  protected downloadSheet(): void {
    if (this.isBrowser) window.print();
  }
}
