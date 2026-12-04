import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, untracked, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideBadgePercent, LucideChevronDown, LucideShoppingBag, LucideTrash, LucideTruck, LucideX } from '@lucide/angular';
import { ShopConfigService } from '../../core/config/shop-config.service';
import { freeDeliveryProgress } from '../../core/stores/free-delivery';
import { OffersStore } from '../../core/stores/offers.store';
import { CouponCardComponent } from '../shared/coupon-card.component';
import { CartStore } from '../../core/stores/cart.store';
import { ProductImageComponent } from '../../shared/components/product-image.component';
import { QuantityStepperComponent } from '../../shared/components/quantity-stepper.component';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

/**
 * Slide-over mini cart for the base skin. Reads CartStore only.
 * "Checkout" goes to the shared /checkout page.
 */
@Component({
  selector: 'app-base-cart-drawer',
  imports: [RouterLink, TranslatePipe, LocalizePipe, MoneyPipe, ProductImageComponent, QuantityStepperComponent, CouponCardComponent, LucideX, LucideTrash, LucideShoppingBag, LucideTruck, LucideBadgePercent, LucideChevronDown],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'cart.closeDrawer()' },
  template: `
    @if (cart.drawerOpen()) {
      <div class="fixed inset-0 z-50" role="presentation">
        <button type="button" class="absolute inset-0 bg-ink/40 backdrop-blur-[2px]" [attr.aria-label]="'storefront.cart.close' | translate" (click)="cart.closeDrawer()"></button>
        <aside
          #panel
          tabindex="-1"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cart-title"
          class="absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-surface shadow-2xl outline-none motion-safe:animate-[angadi-slide-in_.28s_ease-out]"
        >
          <div class="flex items-center justify-between border-b border-line px-5 py-4">
            <h2 id="cart-title" class="text-lg font-semibold text-ink">{{ 'storefront.cart.title' | translate }}</h2>
            <button type="button" class="grid size-9 place-items-center rounded-btn text-muted hover:bg-canvas hover:text-ink" [attr.aria-label]="'storefront.cart.close' | translate" (click)="cart.closeDrawer()">
              <svg lucideX [size]="20"></svg>
            </button>
          </div>

          @if (cart.isEmpty()) {
            <div class="grid flex-1 place-items-center p-8 text-center">
              <div>
                <span class="mx-auto grid size-14 place-items-center rounded-full bg-canvas text-muted"><svg lucideShoppingBag [size]="26"></svg></span>
                <p class="mt-4 font-medium text-ink">{{ 'storefront.cart.empty' | translate }}</p>
                <a routerLink="/products" (click)="cart.closeDrawer()" class="mt-4 inline-flex h-10 items-center rounded-btn bg-primary px-5 text-sm font-semibold text-primary-contrast hover:opacity-90">
                  {{ 'storefront.cart.startShopping' | translate }}
                </a>
              </div>
            </div>
          } @else {
            <ul class="flex-1 divide-y divide-line overflow-y-auto px-5">
              @for (item of cart.items(); track item.variantId) {
                <li class="flex gap-4 py-4">
                  <a [routerLink]="['/products', item.productSlug]" (click)="cart.closeDrawer()" class="w-20 shrink-0">
                    <app-product-image [src]="item.imageUrl" [alt]="item.name | localize" sizes="80px" boxClass="rounded-card border border-line" />
                  </a>
                  <div class="min-w-0 flex-1">
                    <a [routerLink]="['/products', item.productSlug]" (click)="cart.closeDrawer()" class="line-clamp-2 text-sm font-medium text-ink hover:underline">{{ item.name | localize }}</a>
                    @if (optionText(item.options); as opts) {
                      <p class="mt-0.5 text-xs text-muted">{{ opts }}</p>
                    }
                    @if (cart.noteOf(item.variantId); as note) {
                      <p class="mt-0.5 line-clamp-2 text-xs italic text-muted">{{ 'storefront.cart.note' | translate: { note: note } }}</p>
                    }
                    <div class="mt-2 flex items-center justify-between gap-2">
                      <app-quantity-stepper
                        [value]="item.quantity"
                        [min]="0"
                        [max]="item.stock.quantity"
                        [dense]="true"
                        [disabled]="cart.busyVariantId() === item.variantId"
                        (change)="cart.setQuantity(item.variantId, $event)"
                      />
                      <span class="text-sm font-semibold tabular-nums text-ink">{{ item.lineTotal | money }}</span>
                    </div>
                  </div>
                  <button type="button" class="grid size-8 shrink-0 place-items-center rounded-btn text-muted hover:bg-canvas hover:text-danger" [attr.aria-label]="'storefront.cart.remove' | translate" (click)="cart.remove(item.variantId)">
                    <svg lucideTrash [size]="16"></svg>
                  </button>
                </li>
              }
            </ul>

            <div class="space-y-3 border-t border-line px-5 py-4">
              @if (freeDelivery(); as fd) {
                <div class="rounded-card bg-canvas px-3 py-2.5">
                  <p class="flex items-center gap-2 text-xs" [class]="fd.unlocked ? 'font-semibold text-success' : 'text-muted'" aria-live="polite">
                    <svg lucideTruck [size]="16" class="shrink-0" [class]="fd.unlocked ? 'text-success' : 'text-primary'"></svg>
                    @if (fd.unlocked) {
                      {{ 'engage.freeDelivery.unlocked' | translate }}
                    } @else {
                      {{ 'engage.freeDelivery.progress' | translate: { amount: (fd.remaining | money) } }}
                    }
                  </p>
                  <div
                    class="mt-2 h-1.5 overflow-hidden rounded-full bg-line"
                    role="progressbar"
                    aria-valuemin="0"
                    aria-valuemax="100"
                    [attr.aria-valuenow]="fd.percent"
                    [attr.aria-label]="'engage.freeDelivery.label' | translate"
                  >
                    <div class="h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none" [class]="fd.unlocked ? 'bg-success' : 'bg-primary'" [style.width.%]="fd.percent"></div>
                  </div>
                </div>
              }
              @if (offers.coupons().length) {
                <details class="group rounded-card border border-line">
                  <summary class="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-sm font-semibold text-ink [&::-webkit-details-marker]:hidden">
                    <span class="inline-flex items-center gap-2"><svg lucideBadgePercent [size]="16" class="text-primary"></svg>{{ 'engage.offers.available' | translate }} ({{ offers.coupons().length }})</span>
                    <svg lucideChevronDown [size]="16" class="text-muted transition-transform group-open:rotate-180"></svg>
                  </summary>
                  <ul class="max-h-48 space-y-2 overflow-y-auto px-3 pb-3">
                    @for (c of offers.coupons(); track c.code) {
                      <li><app-coupon-card [coupon]="c" [compact]="true" /></li>
                    }
                  </ul>
                  <a routerLink="/offers" class="block border-t border-line px-3 py-2 text-center text-xs font-semibold text-primary hover:underline" (click)="cart.closeDrawer()">{{ 'engage.offers.viewAll' | translate }}</a>
                </details>
              }
              <div class="flex items-center justify-between text-sm text-muted">
                <span>{{ 'storefront.cart.subtotal' | translate }}</span>
                <span class="tabular-nums text-ink">{{ cart.totals().subtotal | money }}</span>
              </div>
              <div class="flex items-center justify-between text-sm text-muted">
                <span>{{ 'storefront.cart.delivery' | translate }}</span>
                <span class="tabular-nums text-ink">
                  @if (cart.totals().shippingFee === 0) { {{ 'storefront.cart.free' | translate }} } @else { {{ cart.totals().shippingFee | money }} }
                </span>
              </div>
              <div class="flex items-center justify-between text-base font-semibold text-ink">
                <span>{{ 'storefront.cart.total' | translate }}</span>
                <span class="tabular-nums">{{ cart.totals().total | money }}</span>
              </div>
              <a routerLink="/checkout" class="inline-flex h-12 w-full items-center justify-center rounded-btn bg-primary text-sm font-semibold text-primary-contrast transition-opacity hover:opacity-90" (click)="cart.closeDrawer()">
                {{ 'storefront.cart.checkout' | translate }}
              </a>
            </div>
          }
        </aside>
      </div>
    }
  `,
})
export class BaseCartDrawerComponent {
  protected readonly cart = inject(CartStore);
  protected readonly offers = inject(OffersStore);
  private readonly shop = inject(ShopConfigService);
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  /** Progress bar towards free delivery (threshold from the shop's shipping config). */
  protected readonly freeDelivery = computed(() => {
    const t = this.cart.totals();
    return freeDeliveryProgress({
      threshold: this.shop.config()?.shipping.freeShippingThreshold,
      goods: t.subtotal - t.discount,
      optionQualifies: this.cart.shippingOption()?.freeAboveThreshold ?? false,
    });
  });

  constructor() {
    // Move focus into the dialog when it opens (keyboard + screen-reader users).
    effect(() => this.panel()?.nativeElement.focus());
    // Public coupons are fetched the first time the drawer opens (browser only).
    effect(() => {
      if (this.cart.drawerOpen()) untracked(() => void this.offers.loadCoupons());
    });
  }

  protected optionText(options: Record<string, string>): string {
    return Object.values(options).join(' · ');
  }
}
