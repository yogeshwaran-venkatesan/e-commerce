import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, effect, inject, signal } from '@angular/core';
import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Meta, Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  LucideBanknote,
  LucideCheck,
  LucideCreditCard,
  LucideLoaderCircle,
  LucideLock,
  LucideMapPin,
  LucideShoppingBag,
  LucideTag,
  LucideTriangleAlert,
  LucideRefreshCw,
  LucideX,
} from '@lucide/angular';
import { AuthService } from '../../core/auth/auth.service';
import { ShopConfigService } from '../../core/config/shop-config.service';
import { LanguageService } from '../../core/i18n/language.service';
import { CartStore } from '../../core/stores/cart.store';
import { CatalogStore } from '../../core/stores/catalog.store';
import { CheckoutStore } from '../../core/stores/checkout.store';
import { ShopPagesStore } from '../../core/stores/shop-pages.store';
import type { CheckoutAddress } from '../../core/stores/checkout-rules';
import { ProductImageComponent } from '../../shared/components/product-image.component';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { MoneyPipe, formatMoney } from '../../shared/pipes/money.pipe';

type Field = keyof CheckoutAddress;

/**
 * Route "/checkout" — one checkout for every skin (theme tokens only). Server-rendered
 * shell (the shop is resolved per request); the form fills in the browser once the
 * session is known. Sections: 1 Delivery address (saved addresses for customers),
 * 2 Delivery option (+ time slot), 3 Payment (online / COD); sticky order summary with
 * coupon and the server's exact totals.
 */
@Component({
  selector: 'app-checkout-page',
  imports: [
    RouterLink,
    TranslatePipe,
    LocalizePipe,
    MoneyPipe,
    ProductImageComponent,
    LucideBanknote,
    LucideCheck,
    LucideCreditCard,
    LucideLoaderCircle,
    LucideLock,
    LucideMapPin,
    LucideShoppingBag,
    LucideTag,
    LucideTriangleAlert,
    LucideRefreshCw,
    LucideX,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .field {
      display: block;
      width: 100%;
      height: 2.75rem;
      border-radius: var(--radius-button);
      border: 1px solid var(--border);
      background: var(--surface);
      padding: 0 0.75rem;
      font-size: 0.875rem;
      color: var(--text);
    }
    .field:focus {
      outline: 2px solid var(--primary);
      outline-offset: -1px;
    }
    .field[aria-invalid='true'] {
      border-color: var(--danger);
    }
    textarea.field {
      height: auto;
      padding: 0.6rem 0.75rem;
    }
  `,
  template: `
    <div class="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <h1 class="font-heading text-2xl font-bold text-ink sm:text-3xl">{{ 'storefront.checkout.title' | translate }}</h1>
        <p class="inline-flex items-center gap-1.5 text-xs text-muted"><svg lucideLock [size]="13"></svg>{{ 'storefront.checkout.secure' | translate }}</p>
      </div>

      @if (!ready()) {
        <div class="mt-6 grid gap-6 lg:grid-cols-[1fr_22rem]" aria-hidden="true">
          <div class="space-y-4">
            <div class="skeleton h-64 rounded-card"></div>
            <div class="skeleton h-32 rounded-card"></div>
          </div>
          <div class="skeleton h-80 rounded-card"></div>
        </div>
      } @else if (cart.isEmpty()) {
        <div class="mt-10 grid place-items-center rounded-card border border-dashed border-line bg-surface px-6 py-16 text-center">
          <span class="grid size-14 place-items-center rounded-full bg-canvas text-muted"><svg lucideShoppingBag [size]="26"></svg></span>
          <h2 class="mt-4 font-heading text-lg font-semibold text-ink">{{ 'storefront.checkout.emptyTitle' | translate }}</h2>
          <p class="mt-1 max-w-sm text-sm text-muted">{{ 'storefront.checkout.emptyBody' | translate }}</p>
          <a routerLink="/products" class="mt-6 inline-flex h-11 items-center rounded-btn bg-primary px-6 text-sm font-semibold text-primary-contrast hover:opacity-90">
            {{ 'storefront.cart.startShopping' | translate }}
          </a>
        </div>
      } @else {
        @if (!auth.isSignedIn()) {
          <p class="mt-4 rounded-card border border-line bg-surface px-4 py-3 text-sm text-muted">
            {{ 'storefront.checkout.guestNote' | translate }}
            <a routerLink="/account/login" [queryParams]="{ returnUrl: '/checkout' }" class="font-semibold text-primary hover:underline">{{ 'storefront.checkout.signInLink' | translate }}</a>
          </p>
        }

        <form class="mt-6 grid items-start gap-6 lg:grid-cols-[1fr_22rem]" novalidate (submit)="submit($event)">
          <div class="space-y-6">
            <!-- 1. Address -->
            <section class="rounded-card border border-line bg-surface p-5 sm:p-6" aria-labelledby="co-address">
              <h2 id="co-address" class="flex items-center gap-2 font-heading text-lg font-semibold text-ink">
                <span class="grid size-7 place-items-center rounded-full bg-primary text-xs font-bold text-primary-contrast">1</span>
                {{ 'storefront.checkout.address' | translate }}
              </h2>

              @if (checkout.savedAddresses().length) {
                <fieldset class="mt-4">
                  <legend class="text-sm font-medium text-ink">{{ 'storefront.checkout.savedAddresses' | translate }}</legend>
                  <div class="mt-2 grid gap-2 sm:grid-cols-2">
                    @for (a of checkout.savedAddresses(); track a.id) {
                      @let on = checkout.selectedAddressId() === a.id;
                      <button
                        type="button"
                        role="radio"
                        [attr.aria-checked]="on"
                        class="flex gap-2.5 rounded-card border p-3 text-left text-sm transition-colors"
                        [class]="on ? 'border-primary bg-primary/5' : 'border-line hover:border-primary/50'"
                        (click)="checkout.useSavedAddress(a.id)"
                      >
                        <svg lucideMapPin [size]="16" class="mt-0.5 shrink-0 text-primary"></svg>
                        <span class="min-w-0">
                          <span class="block font-semibold text-ink">{{ a.fullName }}</span>
                          <span class="block text-muted">{{ a.line1 }}{{ a.line2 ? ', ' + a.line2 : '' }}, {{ a.city }} {{ a.pincode }}</span>
                          <span class="block text-muted">{{ a.phone }}</span>
                        </span>
                      </button>
                    }
                  </div>
                  <p class="mt-3 text-xs text-muted">{{ 'storefront.checkout.orNewAddress' | translate }}</p>
                </fieldset>
              }

              <div class="mt-4 grid gap-4 sm:grid-cols-2">
                @for (f of fields; track f.key) {
                  <div [class.sm:col-span-2]="f.wide">
                    <label [for]="'co-' + f.key" class="text-sm font-medium text-ink">
                      {{ 'storefront.checkout.fields.' + f.key | translate }}
                      @if (!f.required) {
                        <span class="font-normal text-muted">({{ 'storefront.checkout.optional' | translate }})</span>
                      }
                    </label>
                    <input
                      [id]="'co-' + f.key"
                      class="field mt-1.5"
                      [type]="f.type"
                      [attr.inputmode]="f.inputmode"
                      [attr.autocomplete]="f.autocomplete"
                      [attr.maxlength]="f.max"
                      [value]="checkout.address()[f.key]"
                      [attr.aria-invalid]="showError(f.key) ? 'true' : null"
                      [attr.aria-describedby]="showError(f.key) ? 'co-' + f.key + '-err' : null"
                      (input)="setField(f.key, $any($event.target).value)"
                      (blur)="touch(f.key)"
                    />
                    @if (showError(f.key); as code) {
                      <p [id]="'co-' + f.key + '-err'" class="mt-1 text-xs text-danger">{{ 'storefront.checkout.fieldErrors.' + code | translate }}</p>
                    }
                  </div>
                }
                <div class="sm:col-span-2">
                  <label for="co-email" class="text-sm font-medium text-ink">
                    {{ 'storefront.checkout.fields.email' | translate }}
                    <span class="font-normal text-muted">({{ 'storefront.checkout.emailHint' | translate }})</span>
                  </label>
                  <input
                    id="co-email"
                    class="field mt-1.5"
                    type="email"
                    autocomplete="email"
                    maxlength="254"
                    [value]="checkout.email()"
                    [attr.aria-invalid]="!checkout.emailValid() && submitted() ? 'true' : null"
                    (input)="checkout.email.set($any($event.target).value)"
                  />
                  @if (!checkout.emailValid() && submitted()) {
                    <p class="mt-1 text-xs text-danger">{{ 'storefront.checkout.fieldErrors.invalid' | translate }}</p>
                  }
                </div>
              </div>

              @if (auth.customer() && !checkout.selectedAddressId()) {
                <label class="mt-4 inline-flex items-center gap-2 text-sm text-ink">
                  <input type="checkbox" class="size-4 accent-[var(--primary)]" [checked]="checkout.saveAddress()" (change)="checkout.saveAddress.set($any($event.target).checked)" />
                  {{ 'storefront.checkout.saveAddress' | translate }}
                </label>
              }
            </section>

            <!-- 2. Delivery -->
            <section class="rounded-card border border-line bg-surface p-5 sm:p-6" aria-labelledby="co-delivery">
              <h2 id="co-delivery" class="flex items-center gap-2 font-heading text-lg font-semibold text-ink">
                <span class="grid size-7 place-items-center rounded-full bg-primary text-xs font-bold text-primary-contrast">2</span>
                {{ 'storefront.checkout.delivery' | translate }}
              </h2>
              <div class="mt-4 grid gap-2" role="radiogroup" [attr.aria-label]="'storefront.checkout.delivery' | translate">
                @for (o of checkout.shippingOptions(); track o.id) {
                  @let on = checkout.shippingOption()?.id === o.id;
                  <button
                    type="button"
                    role="radio"
                    [attr.aria-checked]="on"
                    class="flex items-center justify-between gap-3 rounded-card border p-3 text-left text-sm transition-colors"
                    [class]="on ? 'border-primary bg-primary/5' : 'border-line hover:border-primary/50'"
                    (click)="checkout.selectShippingOption(o.id)"
                  >
                    <span class="flex items-start gap-2.5">
                      <span class="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border-2" [class]="on ? 'border-primary' : 'border-line'" aria-hidden="true">
                        @if (on) {
                          <span class="size-2 rounded-full bg-primary"></span>
                        }
                      </span>
                      <span>
                        <span class="block font-semibold text-ink">{{ o.label | localize }}</span>
                        <span class="block text-xs text-muted">
                          @if (o.description) {
                            {{ o.description | localize }} ·
                          }
                          @if (o.etaDays.max === 0) {
                            {{ 'storefront.checkout.etaToday' | translate }}
                          } @else if (o.etaDays.min === 0 && o.etaDays.max === 1) {
                            {{ 'storefront.checkout.etaTomorrow' | translate }}
                          } @else if (o.etaDays.min === 0) {
                            {{ 'storefront.checkout.etaUpTo' | translate: { days: o.etaDays.max } }}
                          } @else if (o.etaDays.min === o.etaDays.max) {
                            {{ 'storefront.checkout.etaDays' | translate: { days: o.etaDays.max } }}
                          } @else {
                            {{ 'storefront.checkout.etaRange' | translate: { min: o.etaDays.min, max: o.etaDays.max } }}
                          }
                        </span>
                      </span>
                    </span>
                    <span class="shrink-0 font-semibold tabular-nums text-ink">
                      @if (o.fee === 0) {
                        {{ 'storefront.cart.free' | translate }}
                      } @else {
                        {{ o.fee | money }}
                      }
                    </span>
                  </button>
                }
              </div>

              @if (checkout.needsSlot()) {
                <fieldset class="mt-5">
                  <legend class="text-sm font-medium text-ink">{{ 'storefront.checkout.slot' | translate }}</legend>
                  @if (checkout.slots().length) {
                    <div class="mt-2 flex flex-wrap gap-2">
                      @for (s of checkout.slots(); track s.id) {
                        @let on = checkout.selectedSlotId() === s.id;
                        <button
                          type="button"
                          [attr.aria-pressed]="on"
                          class="rounded-btn border px-3 py-2 text-left text-xs transition-colors"
                          [class]="on ? 'border-primary bg-primary text-primary-contrast' : 'border-line text-ink hover:border-primary/60'"
                          (click)="checkout.selectSlot(s.id)"
                        >
                          <span class="block font-semibold">
                            @if (s.dayOffset === 0) {
                              {{ 'storefront.checkout.today' | translate }}
                            } @else if (s.dayOffset === 1) {
                              {{ 'storefront.checkout.tomorrow' | translate }}
                            } @else {
                              {{ s.date }}
                            }
                          </span>
                          <span class="block tabular-nums">{{ s.window.start }} – {{ s.window.end }}</span>
                        </button>
                      }
                    </div>
                  } @else {
                    <p class="mt-2 text-sm text-muted">{{ 'storefront.checkout.noSlots' | translate }}</p>
                  }
                  @if (submitted() && !checkout.selectedSlot()) {
                    <p class="mt-2 text-xs text-danger">{{ 'storefront.checkout.slotRequired' | translate }}</p>
                  }
                </fieldset>
              }

              <div class="mt-5">
                <label for="co-note" class="text-sm font-medium text-ink">
                  {{ 'storefront.checkout.note' | translate }} <span class="font-normal text-muted">({{ 'storefront.checkout.optional' | translate }})</span>
                </label>
                <textarea id="co-note" rows="2" maxlength="200" class="field mt-1.5" [value]="checkout.orderNote()" (input)="checkout.orderNote.set($any($event.target).value)"></textarea>
              </div>
            </section>

            <!-- 3. Payment -->
            <section class="rounded-card border border-line bg-surface p-5 sm:p-6" aria-labelledby="co-payment">
              <h2 id="co-payment" class="flex items-center gap-2 font-heading text-lg font-semibold text-ink">
                <span class="grid size-7 place-items-center rounded-full bg-primary text-xs font-bold text-primary-contrast">3</span>
                {{ 'storefront.checkout.payment' | translate }}
              </h2>
              @let pay = checkout.payment();
              @if (!pay.online && !pay.cod) {
                <p class="mt-4 text-sm text-danger">{{ 'storefront.checkout.noPayment' | translate }}</p>
              } @else {
                <div class="mt-4 grid gap-2" role="radiogroup" [attr.aria-label]="'storefront.checkout.payment' | translate">
                  @if (pay.online) {
                    @let on = checkout.paymentMethod() === 'razorpay';
                    <button
                      type="button"
                      role="radio"
                      [attr.aria-checked]="on"
                      class="flex items-center gap-3 rounded-card border p-3 text-left text-sm transition-colors"
                      [class]="on ? 'border-primary bg-primary/5' : 'border-line hover:border-primary/50'"
                      (click)="checkout.selectPayment('razorpay')"
                    >
                      <svg lucideCreditCard [size]="20" class="shrink-0 text-primary"></svg>
                      <span>
                        <span class="block font-semibold text-ink">{{ 'storefront.checkout.payOnline' | translate }}</span>
                        <span class="block text-xs text-muted">{{ 'storefront.checkout.payOnlineHint' | translate }}</span>
                      </span>
                      @if (pay.mode === 'test') {
                        <span class="ml-auto rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-semibold text-warning">{{ 'storefront.checkout.testMode' | translate }}</span>
                      }
                    </button>
                  }
                  @if (pay.cod) {
                    @let on = checkout.paymentMethod() === 'cod';
                    <button
                      type="button"
                      role="radio"
                      [attr.aria-checked]="on"
                      [disabled]="!checkout.codAllowed()"
                      class="flex items-center gap-3 rounded-card border p-3 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-60"
                      [class]="on ? 'border-primary bg-primary/5' : 'border-line hover:border-primary/50'"
                      (click)="checkout.selectPayment('cod')"
                    >
                      <svg lucideBanknote [size]="20" class="shrink-0 text-primary"></svg>
                      <span>
                        <span class="block font-semibold text-ink">{{ 'storefront.checkout.cod' | translate }}</span>
                        <span class="block text-xs text-muted">
                          @if (checkout.codAllowed()) {
                            {{ 'storefront.checkout.codHint' | translate }}
                          } @else {
                            {{ 'storefront.checkout.codLimit' | translate: { amount: (pay.codMaxOrderValue ?? 0 | money) } }}
                          }
                        </span>
                      </span>
                    </button>
                  }
                </div>
              }
            </section>
          </div>

          <!-- Summary -->
          <aside class="rounded-card border border-line bg-surface p-5 lg:sticky lg:top-24" aria-labelledby="co-summary">
            <h2 id="co-summary" class="font-heading text-lg font-semibold text-ink">{{ 'storefront.checkout.summary' | translate }}</h2>
            <ul class="mt-4 max-h-72 space-y-3 overflow-y-auto pr-1">
              @for (item of cart.items(); track item.variantId) {
                <li class="flex gap-3 text-sm">
                  <span class="relative w-14 shrink-0">
                    <app-product-image [src]="item.imageUrl" [alt]="item.name | localize" sizes="56px" boxClass="rounded-btn bg-canvas" />
                    <span class="absolute -right-1.5 -top-1.5 grid min-w-5 place-items-center rounded-full bg-ink px-1 text-[10px] font-bold leading-5 text-surface tabular-nums">{{ item.quantity }}</span>
                  </span>
                  <span class="min-w-0 flex-1">
                    <span class="line-clamp-2 font-medium text-ink">{{ item.name | localize }}</span>
                    @if (optionText(item.options); as o) {
                      <span class="block text-xs text-muted">{{ o }}</span>
                    }
                  </span>
                  <span class="shrink-0 font-semibold tabular-nums text-ink">{{ item.lineTotal | money }}</span>
                </li>
              }
            </ul>

            <!-- Coupon -->
            <div class="mt-5 border-t border-line pt-4">
              @if (checkout.couponCode(); as code) {
                <div class="flex items-center justify-between gap-2 rounded-btn bg-success/10 px-3 py-2 text-sm">
                  <span class="inline-flex items-center gap-2 font-semibold text-success"><svg lucideTag [size]="15"></svg>{{ code }}</span>
                  <button type="button" class="grid size-7 place-items-center rounded-btn text-muted hover:text-ink" [attr.aria-label]="'storefront.checkout.removeCoupon' | translate" (click)="checkout.removeCoupon()">
                    <svg lucideX [size]="15"></svg>
                  </button>
                </div>
              } @else {
                <label for="co-coupon" class="text-sm font-medium text-ink">{{ 'storefront.checkout.coupon' | translate }}</label>
                <div class="mt-1.5 flex gap-2">
                  <input
                    #coupon
                    id="co-coupon"
                    class="field uppercase"
                    maxlength="30"
                    autocomplete="off"
                    [attr.aria-invalid]="checkout.couponError() ? 'true' : null"
                    aria-describedby="co-coupon-err"
                    (keydown.enter)="$event.preventDefault(); applyCoupon(coupon.value)"
                  />
                  <button type="button" class="h-11 shrink-0 rounded-btn border border-ink px-4 text-sm font-semibold text-ink hover:bg-ink hover:text-surface disabled:opacity-50" [disabled]="applying()" (click)="applyCoupon(coupon.value)">
                    {{ 'storefront.checkout.apply' | translate }}
                  </button>
                </div>
                <p id="co-coupon-err" class="mt-1 text-xs text-danger" aria-live="polite">
                  @if (checkout.couponError(); as e) {
                    @if (e === 'COUPON_MIN_ORDER' && checkout.couponMinOrder() !== null) {
                      {{ 'storefront.checkout.errors.COUPON_MIN_ORDER' | translate: { amount: (checkout.couponMinOrder() ?? 0 | money) } }}
                    } @else {
                      {{ 'storefront.checkout.errors.' + e | translate }}
                    }
                  }
                </p>
              }
            </div>

            <!-- Totals -->
            @let p = checkout.preview();
            @let t = p?.totals ?? cart.totals();
            <dl class="mt-4 space-y-2 border-t border-line pt-4 text-sm" [attr.aria-busy]="checkout.previewState() === 'loading'">
              <div class="flex justify-between"><dt class="text-muted">{{ 'storefront.cart.subtotal' | translate }}</dt><dd class="tabular-nums text-ink">{{ t.subtotal | money }}</dd></div>
              @if (t.discount > 0) {
                <div class="flex justify-between text-success"><dt>{{ 'storefront.checkout.discount' | translate }}</dt><dd class="tabular-nums">−{{ t.discount | money }}</dd></div>
              }
              <div class="flex justify-between">
                <dt class="text-muted">{{ 'storefront.cart.delivery' | translate }}</dt>
                <dd class="tabular-nums text-ink">
                  @if (t.shippingFee === 0) {
                    {{ 'storefront.cart.free' | translate }}
                  } @else {
                    {{ t.shippingFee | money }}
                  }
                </dd>
              </div>
              @if (t.amountToFreeShipping > 0) {
                <p class="text-xs text-muted">{{ 'storefront.cart.freeShippingHint' | translate: { amount: (t.amountToFreeShipping | money) } }}</p>
              }
              <div class="flex items-baseline justify-between border-t border-line pt-3 text-base font-bold text-ink">
                <dt>{{ 'storefront.cart.total' | translate }}</dt>
                <dd class="tabular-nums">{{ t.total | money }}</dd>
              </div>
              <p class="text-xs text-muted">{{ 'storefront.product.taxIncluded' | translate }}</p>
            </dl>

            @if (checkout.previewError(); as e) {
              @if (!e.startsWith('COUPON')) {
                <div class="mt-3 rounded-btn bg-danger/10 p-2.5 text-xs text-danger" role="alert">
                  <p class="flex gap-2"><svg lucideTriangleAlert [size]="15" class="shrink-0"></svg>{{ 'storefront.checkout.errors.' + e | translate }}</p>
                  <button type="button" class="mt-2 inline-flex items-center gap-1.5 font-semibold underline underline-offset-2 hover:no-underline" (click)="checkout.refreshPreview()">
                    <svg lucideRefreshCw [size]="13"></svg>{{ 'storefront.checkout.retry' | translate }}
                  </button>
                </div>
              }
            }

            @if (checkout.placeError(); as err) {
              <p class="mt-3 flex gap-2 rounded-btn bg-danger/10 p-2.5 text-xs text-danger" role="alert">
                <svg lucideTriangleAlert [size]="15" class="shrink-0"></svg>{{ errorText(err.code, err.details) }}
              </p>
            }

            <button
              type="submit"
              class="mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-btn bg-primary px-5 text-sm font-semibold text-primary-contrast transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
              [disabled]="checkout.placing()"
            >
              @if (checkout.placing()) {
                <svg lucideLoaderCircle [size]="18" class="animate-spin"></svg>{{ 'storefront.checkout.placing' | translate }}
              } @else if (checkout.paymentMethod() === 'razorpay') {
                <svg lucideLock [size]="16"></svg>{{ 'storefront.checkout.payNow' | translate: { amount: (t.total | money) } }}
              } @else {
                <svg lucideCheck [size]="17"></svg>{{ 'storefront.checkout.placeOrder' | translate }}
              }
            </button>
            @if (policyLinks().length) {
              <p class="mt-3 text-center text-[11px] leading-relaxed text-muted">
                {{ 'postPurchase.pages.agree' | translate }}
                @for (l of policyLinks(); track l.slug; let last = $last) {
                  <a [routerLink]="['/pages', l.slug]" target="_blank" rel="noopener" class="font-semibold text-primary hover:underline">{{ l.title | localize }}</a>@if (!last) {<span aria-hidden="true"> · </span>}
                }
              </p>
            } @else {
              <p class="mt-3 text-center text-[11px] leading-relaxed text-muted">{{ 'storefront.checkout.terms' | translate }}</p>
            }
          </aside>
        </form>
      }
    </div>
  `,
})
export class CheckoutPage {
  protected readonly checkout = inject(CheckoutStore);
  protected readonly cart = inject(CartStore);
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);
  private readonly doc = inject(DOCUMENT);

  protected readonly ready = signal(false);
  protected readonly submitted = signal(false);
  protected readonly applying = signal(false);
  private readonly touched = signal<ReadonlySet<Field>>(new Set());

  protected readonly fields: { key: Field; type: string; required: boolean; wide?: boolean; inputmode?: string; autocomplete: string; max: number }[] = [
    { key: 'fullName', type: 'text', required: true, autocomplete: 'name', max: 100 },
    { key: 'phone', type: 'tel', required: true, inputmode: 'tel', autocomplete: 'tel', max: 20 },
    { key: 'line1', type: 'text', required: true, wide: true, autocomplete: 'address-line1', max: 200 },
    { key: 'line2', type: 'text', required: false, wide: true, autocomplete: 'address-line2', max: 200 },
    { key: 'landmark', type: 'text', required: false, autocomplete: 'off', max: 120 },
    { key: 'city', type: 'text', required: true, autocomplete: 'address-level2', max: 80 },
    { key: 'state', type: 'text', required: true, autocomplete: 'address-level1', max: 80 },
    { key: 'pincode', type: 'text', required: true, inputmode: 'numeric', autocomplete: 'postal-code', max: 6 },
  ];

  private readonly shopPages = inject(ShopPagesStore);
  /** Published policy pages linked from the "you agree to…" line (opens in a new tab). */
  protected readonly policyLinks = this.shopPages.links;

  constructor() {
    void this.shopPages.loadLinks();
    const title = inject(Title);
    const meta = inject(Meta);
    const shop = inject(ShopConfigService);
    const language = inject(LanguageService);
    void inject(CatalogStore).ensureCategories(); // header/footer menus
    meta.updateTag({ name: 'robots', content: 'noindex' });
    inject(DestroyRef).onDestroy(() => meta.removeTag("name='robots'"));
    effect(() => {
      const cfg = shop.config();
      language.current();
      if (cfg) title.setTitle(`${this.translate.instant('storefront.checkout.title')} | ${language.text(cfg.name)}`);
    });

    if (isPlatformBrowser(inject(PLATFORM_ID))) {
      void this.auth.ready.then(async () => {
        await this.checkout.start();
        this.ready.set(true);
      });
      // Totals follow the cart (quantity changed in the drawer, item removed).
      let first = true;
      effect(() => {
        this.cart.lines();
        if (first) {
          first = false;
          return;
        }
        void this.checkout.refreshPreview();
      });
    }
  }

  protected setField(key: Field, value: string): void {
    this.checkout.updateAddress({ [key]: key === 'pincode' ? value.replace(/\D/g, '').slice(0, 6) : value });
  }

  protected touch(key: Field): void {
    this.touched.update((s) => new Set(s).add(key));
  }

  protected showError(key: Field): string | null {
    const err = this.checkout.addressErrors()[key];
    if (!err) return null;
    return this.submitted() || this.touched().has(key) ? err : null;
  }

  protected optionText(options: Record<string, string>): string {
    return Object.values(options ?? {}).join(' · ');
  }

  protected async applyCoupon(code: string): Promise<void> {
    if (!code.trim()) return;
    this.applying.set(true);
    try {
      await this.checkout.applyCoupon(code);
    } finally {
      this.applying.set(false);
    }
  }

  protected errorText(code: string, details?: Record<string, unknown>): string {
    if (code === 'COD_UNAVAILABLE' && typeof details?.['maxOrderValue'] === 'number') {
      return this.translate.instant('storefront.checkout.codLimit', { amount: formatMoney(details['maxOrderValue'], this.language.current()) });
    }
    const key = `storefront.checkout.errors.${code}`;
    const text = this.translate.instant(key);
    return text === key ? this.translate.instant('storefront.checkout.errors.UNKNOWN') : text;
  }

  protected async submit(event: Event): Promise<void> {
    event.preventDefault();
    this.submitted.set(true);
    if (!this.checkout.canPlaceOrder()) {
      // Move focus to the first problem so keyboard and screen-reader users find it.
      const firstBad = this.fields.find((f) => this.checkout.addressErrors()[f.key]);
      if (firstBad) this.doc.getElementById(`co-${firstBad.key}`)?.focus();
      else if (!this.checkout.emailValid()) this.doc.getElementById('co-email')?.focus();
      else if (this.checkout.paymentMethod() === null) this.doc.getElementById('co-payment')?.scrollIntoView({ block: 'center' });
      return;
    }
    const r = await this.checkout.placeOrder();
    if (r.ok) {
      await this.router.navigate(['/checkout/order', r.orderId], { replaceUrl: true });
    } else if (r.code === 'SIGN_IN_REQUIRED') {
      await this.router.navigate(['/account/login'], { queryParams: { returnUrl: '/checkout' } });
    }
  }
}
