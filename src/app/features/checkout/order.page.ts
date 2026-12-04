import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, computed, effect, inject, input, signal } from '@angular/core';
import { DatePipe, isPlatformBrowser } from '@angular/common';
import { Meta, Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { LucideCircleCheck, LucideCircleX, LucideClock, LucideHouse, LucidePackage, LucideRefreshCw, LucideTruck, LucideFileText, LucideExternalLink, LucideStar } from '@lucide/angular';
import { AuthService } from '../../core/auth/auth.service';
import { ShopConfigService } from '../../core/config/shop-config.service';
import { CatalogService } from '../../core/data/catalog.service';
import { CheckoutService } from '../../core/data/checkout.service';
import { OrderService } from '../../core/data/order.service';
import { LanguageService } from '../../core/i18n/language.service';
import type { Order, OrderStatus } from '../../core/models/commerce';
import { CatalogStore } from '../../core/stores/catalog.store';
import { CheckoutStore } from '../../core/stores/checkout.store';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { BuyAgainComponent } from '../../layouts/shared/buy-again.component';
import { canCancel } from '../../core/data/post-purchase';
import { OrderCancelComponent } from './order-cancel.component';
import { OrderReturnsComponent } from './order-returns.component';

const STEPS: readonly OrderStatus[] = ['new', 'packing', 'shipped', 'delivered'];

/**
 * Routes "/checkout/order/:id" (confirmation right after ordering) and
 * "/account/orders/:id" (from the order list). Signed-in customers read their order
 * through RLS; guests use the one-time token saved on this device at checkout.
 */
@Component({
  selector: 'app-order-page',
  imports: [RouterLink, DatePipe, TranslatePipe, LocalizePipe, MoneyPipe, LucideCircleCheck, LucideCircleX, LucideClock, LucideHouse, LucidePackage, LucideRefreshCw, LucideTruck, LucideFileText, LucideExternalLink, LucideStar, BuyAgainComponent, OrderCancelComponent, OrderReturnsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      @switch (state()) {
        @case ('loading') {
          <div class="space-y-4" aria-hidden="true">
            <div class="skeleton h-24 rounded-card"></div>
            <div class="skeleton h-40 rounded-card"></div>
            <div class="skeleton h-56 rounded-card"></div>
          </div>
        }
        @case ('not_found') {
          <div class="grid place-items-center rounded-card border border-dashed border-line bg-surface px-6 py-16 text-center">
            <h1 class="font-heading text-xl font-semibold text-ink">{{ 'storefront.orders.notFound' | translate }}</h1>
            <p class="mt-2 max-w-sm text-sm text-muted">{{ 'storefront.orders.notFoundBody' | translate }}</p>
            <div class="mt-6 flex flex-wrap justify-center gap-3">
              <a routerLink="/account/login" class="inline-flex h-11 items-center rounded-btn bg-primary px-5 text-sm font-semibold text-primary-contrast hover:opacity-90">{{ 'storefront.account.login' | translate }}</a>
              <a routerLink="/products" class="inline-flex h-11 items-center rounded-btn border border-line px-5 text-sm font-semibold text-ink hover:bg-canvas">{{ 'storefront.cart.startShopping' | translate }}</a>
            </div>
          </div>
        }
        @case ('error') {
          <div class="rounded-card border border-line bg-surface p-6 text-center">
            <p class="text-sm text-ink">{{ 'storefront.orders.loadError' | translate }}</p>
            <button type="button" class="mt-4 inline-flex h-10 items-center rounded-btn border border-line px-5 text-sm font-semibold text-ink hover:bg-canvas" (click)="load()">
              {{ 'storefront.wishlist.retry' | translate }}
            </button>
          </div>
        }
        @default {
          @if (order(); as o) {
            <!-- Header -->
            <header class="rounded-card border border-line bg-surface p-5 sm:p-6">
              @if (confirmation() && o.status !== 'cancelled') {
                <div class="flex items-start gap-3">
                  <span class="grid size-11 shrink-0 place-items-center rounded-full bg-success/15 text-success"><svg lucideCircleCheck [size]="24"></svg></span>
                  <div>
                    <h1 class="font-heading text-xl font-bold text-ink sm:text-2xl">{{ 'storefront.orders.thanks' | translate }}</h1>
                    <p class="mt-1 text-sm text-muted">{{ 'storefront.orders.placed' | translate: { number: o.orderNumber } }}</p>
                  </div>
                </div>
              } @else {
                <h1 class="font-heading text-xl font-bold text-ink sm:text-2xl">{{ 'storefront.orders.orderNumber' | translate: { number: o.orderNumber } }}</h1>
              }
              <p class="mt-3 text-xs text-muted">{{ 'storefront.orders.date' | translate }}: {{ o.createdAt | date: 'medium' }}</p>
            </header>

            <div aria-live="polite">
              @if (notice(); as n) {
                <p class="mt-4 flex items-start gap-2 rounded-btn bg-success/10 p-3 text-sm font-medium text-ink">
                  <svg lucideCircleCheck [size]="18" class="shrink-0 text-success" aria-hidden="true"></svg>{{ n | translate }}
                </p>
              }
            </div>

            <!-- Status -->
            <section class="mt-4 rounded-card border border-line bg-surface p-5 sm:p-6" aria-labelledby="ord-status">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h2 id="ord-status" class="font-heading text-lg font-semibold text-ink">{{ 'storefront.orders.status' | translate }}</h2>
                <button type="button" class="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline" (click)="load()">
                  <svg lucideRefreshCw [size]="13"></svg>{{ 'storefront.orders.refresh' | translate }}
                </button>
              </div>
              @if (o.status === 'cancelled' || o.status === 'refunded') {
                <p class="mt-4 flex items-center gap-2 rounded-btn bg-danger/10 p-3 text-sm font-medium text-danger">
                  <svg lucideCircleX [size]="18"></svg>{{ 'storefront.orders.statuses.' + o.status | translate }}
                </p>
              } @else if (o.status === 'pending_payment') {
                <p class="mt-4 flex items-start gap-2 rounded-btn bg-warning/10 p-3 text-sm text-ink">
                  <svg lucideClock [size]="18" class="shrink-0 text-warning"></svg>{{ 'storefront.orders.awaitingPayment' | translate }}
                </p>
              } @else {
                <ol class="mt-5 grid grid-cols-4 gap-1">
                  @for (s of steps; track s; let i = $index) {
                    @let done = stepIndex() >= i;
                    <li class="flex flex-col items-center text-center">
                      <span class="flex w-full items-center">
                        <span class="h-0.5 flex-1" [class]="i === 0 ? 'bg-transparent' : done ? 'bg-primary' : 'bg-line'"></span>
                        <span class="grid size-9 shrink-0 place-items-center rounded-full border-2" [class]="done ? 'border-primary bg-primary text-primary-contrast' : 'border-line bg-surface text-muted'">
                          @switch (s) {
                            @case ('new') {
                              <svg lucideCircleCheck [size]="17"></svg>
                            }
                            @case ('packing') {
                              <svg lucidePackage [size]="17"></svg>
                            }
                            @case ('shipped') {
                              <svg lucideTruck [size]="17"></svg>
                            }
                            @default {
                              <svg lucideHouse [size]="17"></svg>
                            }
                          }
                        </span>
                        <span class="h-0.5 flex-1" [class]="i === steps.length - 1 ? 'bg-transparent' : stepIndex() > i ? 'bg-primary' : 'bg-line'"></span>
                      </span>
                      <span class="mt-2 text-xs" [class]="done ? 'font-semibold text-ink' : 'text-muted'" [attr.aria-current]="stepIndex() === i ? 'step' : null">
                        {{ 'storefront.orders.statuses.' + s | translate }}
                      </span>
                    </li>
                  }
                </ol>
              }
              <dl class="mt-5 grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt class="text-muted">{{ 'storefront.orders.payment' | translate }}</dt>
                  <dd class="font-medium text-ink">
                    {{ (o.paymentMethod === 'cod' ? 'storefront.checkout.cod' : 'storefront.checkout.payOnline') | translate }} ·
                    {{ 'storefront.orders.paymentStatuses.' + o.paymentStatus | translate }}
                  </dd>
                </div>
                @if (o.deliverySlot; as slot) {
                  <div>
                    <dt class="text-muted">{{ 'storefront.checkout.slot' | translate }}</dt>
                    <dd class="font-medium tabular-nums text-ink">{{ slot.date }}, {{ slot.start }} – {{ slot.end }}</dd>
                  </div>
                }
                @if (trackingInfo(); as t) {
                  <div class="sm:col-span-2">
                    <dt class="text-muted">{{ 'storefront.orders.tracking' | translate }}</dt>
                    <dd class="font-medium text-ink">
                      {{ t.courier }}@if (t.courier && t.number) { · }{{ t.number }}
                      @if (t.url) {
                        <a [href]="t.url" target="_blank" rel="noopener noreferrer" class="ml-2 inline-flex items-center gap-1 text-primary hover:underline">
                          {{ 'storefront.orders.trackParcel' | translate }}<svg lucideExternalLink [size]="13"></svg>
                        </a>
                      }
                    </dd>
                  </div>
                }
              </dl>
            </section>

            <div class="mt-4 grid gap-4 md:grid-cols-[1fr_18rem]">
              <!-- Items -->
              <section class="rounded-card border border-line bg-surface p-5 sm:p-6" aria-labelledby="ord-items">
                <h2 id="ord-items" class="font-heading text-lg font-semibold text-ink">{{ 'storefront.orders.items' | translate }}</h2>
                <ul class="mt-3 divide-y divide-line">
                  @for (item of o.items; track $index) {
                    <li class="flex justify-between gap-3 py-3 text-sm">
                      <span class="min-w-0">
                        <span class="block font-medium text-ink">{{ item.name | localize }}</span>
                        <span class="block text-xs text-muted">
                          {{ item.quantity }} × {{ item.unitPrice | money }}
                          @if (optionText(item.options); as opt) {
                            · {{ opt }}
                          }
                        </span>
                      </span>
                      <span class="flex shrink-0 flex-col items-end gap-1">
                        <span class="font-semibold tabular-nums text-ink">{{ item.lineTotal | money }}</span>
                        @if (item.productId && reviewSlugs()[item.productId]; as slug) {
                          <a
                            [routerLink]="['/products', slug]"
                            fragment="write-review"
                            class="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                            [attr.aria-label]="'engage.reviews.reviewNamed' | translate: { name: (item.name | localize) }"
                          >
                            <svg lucideStar [size]="13" aria-hidden="true"></svg>{{ 'engage.reviews.review' | translate }}
                          </a>
                        }
                      </span>
                    </li>
                  }
                </ul>
                <dl class="mt-2 space-y-1.5 border-t border-line pt-3 text-sm">
                  <div class="flex justify-between"><dt class="text-muted">{{ 'storefront.cart.subtotal' | translate }}</dt><dd class="tabular-nums">{{ o.subtotal | money }}</dd></div>
                  @if (o.discount > 0) {
                    <div class="flex justify-between text-success">
                      <dt>{{ 'storefront.checkout.discount' | translate }}{{ o.couponCode ? ' (' + o.couponCode + ')' : '' }}</dt>
                      <dd class="tabular-nums">−{{ o.discount | money }}</dd>
                    </div>
                  }
                  <div class="flex justify-between">
                    <dt class="text-muted">{{ 'storefront.cart.delivery' | translate }}</dt>
                    <dd class="tabular-nums">
                      @if (o.shippingFee === 0) {
                        {{ 'storefront.cart.free' | translate }}
                      } @else {
                        {{ o.shippingFee | money }}
                      }
                    </dd>
                  </div>
                  <div class="flex justify-between border-t border-line pt-2 text-base font-bold text-ink">
                    <dt>{{ 'storefront.cart.total' | translate }}</dt>
                    <dd class="tabular-nums">{{ o.total | money }}</dd>
                  </div>
                </dl>
              </section>

              <!-- Address -->
              <section class="rounded-card border border-line bg-surface p-5 sm:p-6" aria-labelledby="ord-address">
                <h2 id="ord-address" class="font-heading text-lg font-semibold text-ink">{{ 'storefront.orders.deliverTo' | translate }}</h2>
                @let a = o.shippingAddress;
                <address class="mt-3 text-sm not-italic leading-relaxed text-ink">
                  <span class="font-semibold">{{ a['fullName'] }}</span><br />
                  {{ a['line1'] }}
                  @if (a['line2']) {
                    <br />{{ a['line2'] }}
                  }
                  @if (a['landmark']) {
                    <br />{{ a['landmark'] }}
                  }
                  <br />{{ a['city'] }}, {{ a['state'] }} {{ a['pincode'] }}
                  <br /><span class="text-muted">{{ a['phone'] }}</span>
                </address>
              </section>
            </div>

            @if (auth.customer(); as c) {
              @if (mine()) {
                @if (cancellable()) {
                  <div class="mt-4"><app-order-cancel [orderId]="o.id" [orderNumber]="o.orderNumber" (cancelled)="onCancelled($event)" /></div>
                }
                <div class="mt-4"><app-order-returns [order]="o" [customerId]="c.id" /></div>
              }
            }

            <div class="mt-6 flex flex-wrap gap-3">
              <a routerLink="/products" class="inline-flex h-11 items-center rounded-btn bg-primary px-5 text-sm font-semibold text-primary-contrast hover:opacity-90">{{ 'storefront.wishlist.continue' | translate }}</a>
              @if (auth.customer()) {
                <a routerLink="/account" class="inline-flex h-11 items-center rounded-btn border border-line px-5 text-sm font-semibold text-ink hover:bg-canvas">{{ 'storefront.orders.myOrders' | translate }}</a>
              }
              @if (o.status !== 'pending_payment') {
                <app-buy-again [orderId]="o.id" [items]="o.items" />
              }
              @if (hasInvoice()) {
                <a [routerLink]="['/account/orders', o.id, 'invoice']" class="inline-flex h-11 items-center gap-2 rounded-btn border border-line px-5 text-sm font-semibold text-ink hover:bg-canvas">
                  <svg lucideFileText [size]="16"></svg>{{ 'storefront.invoice.view' | translate }}
                </a>
              }
            </div>
          }
        }
      }
    </div>
  `,
})
export class OrderPage {
  /** Route param (component input binding). */
  readonly id = input.required<string>();
  /** Set by the route data: true on /checkout/order/:id. */
  readonly confirmation = input(false);

  protected readonly auth = inject(AuthService);
  private readonly orders = inject(OrderService);
  private readonly checkoutApi = inject(CheckoutService);
  private readonly checkout = inject(CheckoutStore);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly order = signal<Order | null>(null);
  protected readonly state = signal<'loading' | 'ready' | 'not_found' | 'error'>('loading');
  protected readonly steps = STEPS;
  /** A signed-in customer can open the invoice once the shop has issued one (RLS: own orders only). */
  protected readonly hasInvoice = signal(false);
  /** Courier details the shop added when shipping (links only if https). */
  protected readonly trackingInfo = computed(() => {
    const t = this.order()?.tracking as { courier?: unknown; number?: unknown; url?: unknown } | null | undefined;
    if (!t) return null;
    const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : '');
    const url = text(t.url);
    const info = { courier: text(t.courier), number: text(t.number), url: /^https:\/\/[^\s"'<>]+$/.test(url) ? url : '' };
    return info.courier || info.number || info.url ? info : null;
  });
  /** product id → slug for "Review" links (delivered orders, signed-in customer, reviews on). */
  protected readonly reviewSlugs = signal<Record<string, string>>({});
  private readonly catalogApi = inject(CatalogService);
  private readonly shopConfig = inject(ShopConfigService);
  /** The order was read as the signed-in customer's own (not a guest token): cancel / returns allowed. */
  protected readonly mine = signal(false);
  protected readonly cancellable = computed(() => canCancel(this.order()?.status));
  /** Result message after cancelling (translation key). */
  protected readonly notice = signal<string | null>(null);
  protected readonly stepIndex = computed(() => STEPS.indexOf(this.order()?.status ?? 'new'));

  constructor() {
    const title = inject(Title);
    const meta = inject(Meta);
    const translate = inject(TranslateService);
    const shop = inject(ShopConfigService);
    const language = inject(LanguageService);
    void inject(CatalogStore).ensureCategories();
    meta.updateTag({ name: 'robots', content: 'noindex' });
    inject(DestroyRef).onDestroy(() => meta.removeTag("name='robots'"));
    effect(() => {
      const cfg = shop.config();
      language.current();
      const o = this.order();
      if (cfg) title.setTitle(`${translate.instant('storefront.orders.orderNumber', { number: o?.orderNumber ?? '' })} | ${language.text(cfg.name)}`);
    });
    if (this.isBrowser) {
      effect(() => {
        this.id();
        void this.load();
      });
    }
  }

  async load(): Promise<void> {
    if (!this.isBrowser) return;
    const id = this.id();
    if (!this.order()) this.state.set('loading');
    try {
      await this.auth.ready;
      let found: Order | null = null;
      const customer = this.auth.customer();
      if (customer) found = await this.orders.getMyOrder(customer.id, id);
      const byCustomer = !!found;
      if (!found) {
        const token = this.checkout.guestToken(id);
        if (token) {
          const r = await this.checkoutApi.lookupGuestOrder(id, token);
          if (r.ok) found = r.value;
          else if (r.error === 'NETWORK') throw new Error('network');
        }
      }
      this.mine.set(!!found && !!customer && byCustomer);
      this.order.set(found);
      this.state.set(found ? 'ready' : 'not_found');
      if (found && customer) this.hasInvoice.set(await this.orders.hasInvoice(found.id).catch(() => false));
      if (found && customer && found.status === 'delivered' && this.shopConfig.config()?.features.reviews) {
        const ids = found.items.map((i) => i.productId).filter((id): id is string => !!id);
        this.reviewSlugs.set(await this.catalogApi.getProductSlugs(ids).catch(() => ({})));
      }
    } catch {
      this.state.set('error');
    }
  }

  protected async onCancelled(result: { refundDue: boolean }): Promise<void> {
    await this.load();
    this.notice.set(result.refundDue ? 'postPurchase.cancel.doneRefund' : 'postPurchase.cancel.done');
  }

  protected optionText(options: Record<string, string>): string {
    return Object.values(options ?? {}).join(' · ');
  }
}
