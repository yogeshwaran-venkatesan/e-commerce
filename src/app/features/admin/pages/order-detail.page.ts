import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  LucideArrowLeft,
  LucideExternalLink,
  LucideFileText,
  LucideLoaderCircle,
  LucidePrinter,
  LucideRotateCcw,
  LucideTruck,
} from '@lucide/angular';
import { LanguageService } from '../../../core/i18n/language.service';
import { LocalizePipe } from '../../../shared/pipes/localize.pipe';
import { MoneyPipe, formatMoney } from '../../../shared/pipes/money.pipe';
import { AdminContext } from '../data/admin-context';
import { AdminOrdersService, NEXT_STATUSES, type AdminOrderDetail, type OrderStatus, type Tracking } from '../data/admin-orders';
import { AdminPageHeader, statusBadge } from '../ui/admin-ui';
import { AdminReturnsService, type AdminReturn } from '../data/admin-returns';
import { ReturnCardComponent } from '../ui/return-card.component';

const HTTPS = /^https:\/\/[^\s"'<>]+$/;

/**
 * Route "/admin/orders/:id": items and totals, customer + delivery details, the next status
 * steps (with courier tracking when shipping), refund (owner; manual or Razorpay per the plan),
 * GST invoice, and the status history. Every action is re-checked by the database / functions.
 */
@Component({
  selector: 'app-admin-order-detail-page',
  imports: [
    RouterLink,
    DatePipe,
    TranslatePipe,
    MoneyPipe,
    LocalizePipe,
    AdminPageHeader,
    ReturnCardComponent,
    LucideArrowLeft,
    LucideExternalLink,
    LucideFileText,
    LucideLoaderCircle,
    LucidePrinter,
    LucideRotateCcw,
    LucideTruck,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a routerLink="/admin/orders" class="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
      <svg lucideArrowLeft [size]="16"></svg>{{ 'admin.order.back' | translate }}
    </a>

    @if (loadError(); as e) {
      <p class="adm-alert adm-alert-danger" role="alert">
        {{ 'admin.errors.' + e | translate }}
        <button type="button" class="adm-btn adm-btn-sm ml-auto" (click)="reload()">{{ 'admin.common.retry' | translate }}</button>
      </p>
    } @else if (notFound()) {
      <p class="adm-alert">{{ 'admin.order.notFound' | translate }}</p>
    } @else if (order(); as o) {
      <adm-page-header [title]="'admin.order.title' | translate: { number: o.orderNumber }"
                       [subtitle]="'admin.order.placedOn' | translate: { date: (o.createdAt | date: 'd MMM y, h:mm a' : undefined : locale()) }">
        <span [class]="badge(o.status)">{{ 'admin.status.' + o.status | translate }}</span>
      </adm-page-header>

      @if (message(); as m) {
        <p class="adm-alert adm-alert-success mb-4" role="status">{{ m | translate }}</p>
      }
      @if (actionError(); as e) {
        <p class="adm-alert adm-alert-danger mb-4" role="alert">{{ e | translate }}</p>
      }

      <div class="grid gap-4 xl:grid-cols-3">
        <div class="grid content-start gap-4 xl:col-span-2">
          <!-- Items -->
          <section class="adm-card" aria-labelledby="od-items">
            <h2 id="od-items" class="mb-3 font-heading text-base font-bold text-ink">{{ 'admin.order.items' | translate }}</h2>
            <ul class="divide-y divide-line">
              @for (i of o.items; track $index) {
                <li class="flex items-start justify-between gap-3 py-2.5">
                  <div class="min-w-0">
                    <p class="text-sm font-semibold text-ink">{{ i.name | localize }}</p>
                    <p class="text-xs text-muted">
                      {{ i.sku }}@for (opt of optionList(i.options); track opt) { · {{ opt }} }
                    </p>
                  </div>
                  <div class="shrink-0 text-right text-sm tabular-nums">
                    <p class="text-muted">{{ i.quantity }} × {{ i.unitPrice | money }}</p>
                    <p class="font-semibold text-ink">{{ i.lineTotal | money }}</p>
                  </div>
                </li>
              }
            </ul>
            <dl class="mt-3 grid gap-1 border-t border-line pt-3 text-sm">
              <div class="flex justify-between"><dt class="text-muted">{{ 'admin.order.subtotal' | translate }}</dt><dd class="tabular-nums">{{ o.subtotal | money }}</dd></div>
              @if (o.discount > 0) {
                <div class="flex justify-between">
                  <dt class="text-muted">{{ o.couponCode ? ('admin.order.coupon' | translate: { code: o.couponCode }) : ('admin.order.discount' | translate) }}</dt>
                  <dd class="tabular-nums">−{{ o.discount | money }}</dd>
                </div>
              }
              <div class="flex justify-between"><dt class="text-muted">{{ 'admin.order.delivery' | translate }}</dt><dd class="tabular-nums">{{ o.shippingFee | money }}</dd></div>
              <div class="flex justify-between text-base font-bold"><dt>{{ 'admin.order.total' | translate }}</dt><dd class="tabular-nums">{{ o.total | money }}</dd></div>
            </dl>
          </section>

          <!-- Status -->
          <section class="adm-card" aria-labelledby="od-status">
            <h2 id="od-status" class="mb-3 font-heading text-base font-bold text-ink">{{ 'admin.order.nextStep' | translate }}</h2>
            @if (nextStatuses().length) {
              @if (nextStatuses().includes('shipped')) {
                <fieldset class="mb-3 grid gap-3 sm:grid-cols-3">
                  <legend class="adm-label flex items-center gap-2"><svg lucideTruck [size]="16"></svg>{{ 'admin.order.tracking' | translate }}</legend>
                  <div>
                    <label class="adm-label" for="od-courier">{{ 'admin.order.courier' | translate }}</label>
                    <input id="od-courier" class="adm-field" maxlength="60" [value]="courier()" (input)="courier.set($any($event.target).value)" />
                  </div>
                  <div>
                    <label class="adm-label" for="od-number">{{ 'admin.order.trackingNumber' | translate }}</label>
                    <input id="od-number" class="adm-field" maxlength="60" [value]="trackingNumber()" (input)="trackingNumber.set($any($event.target).value)" />
                  </div>
                  <div>
                    <label class="adm-label" for="od-url">{{ 'admin.order.trackingUrl' | translate }}</label>
                    <input id="od-url" class="adm-field" type="url" maxlength="500" inputmode="url" [attr.aria-invalid]="urlInvalid()"
                           [value]="trackingUrl()" (input)="trackingUrl.set($any($event.target).value)" />
                    @if (urlInvalid()) { <p class="adm-error">{{ 'admin.order.trackingUrlInvalid' | translate }}</p> }
                  </div>
                </fieldset>
              }
              <label class="adm-label" for="od-note">{{ 'admin.order.note' | translate }}</label>
              <textarea id="od-note" class="adm-field" maxlength="500" rows="2" [value]="note()" (input)="note.set($any($event.target).value)"></textarea>
              <div class="mt-3 flex flex-wrap gap-2">
                @for (s of nextStatuses(); track s) {
                  <button type="button" [class]="s === 'cancelled' ? 'adm-btn adm-btn-danger' : 'adm-btn adm-btn-primary'"
                          [disabled]="busy() !== null || (s === 'shipped' && urlInvalid())" (click)="setStatus(s)">
                    @if (busy() === s) { <svg lucideLoaderCircle [size]="16" class="animate-spin"></svg> }
                    {{ 'admin.order.markAs' | translate: { status: ('admin.status.' + s | translate) } }}
                  </button>
                }
              </div>
            } @else {
              <p class="text-sm text-muted">{{ 'admin.order.noNextStep' | translate }}</p>
            }
            @if (o.tracking; as t) {
              <div class="mt-4 rounded-btn border border-line p-3 text-sm">
                <p class="font-semibold text-ink">{{ 'admin.order.tracking' | translate }}</p>
                <p class="text-muted">{{ t.courier }} @if (t.number) { · {{ t.number }} }</p>
                @if (safeUrl(t.url); as url) {
                  <a [href]="url" target="_blank" rel="noopener noreferrer" class="mt-1 inline-flex items-center gap-1 font-semibold text-primary hover:underline">
                    {{ 'admin.order.trackOrder' | translate }}<svg lucideExternalLink [size]="14"></svg>
                  </a>
                }
              </div>
            }
          </section>

          <!-- Refund -->
          @if (showRefund()) {
            <section class="adm-card" aria-labelledby="od-refund">
              <h2 id="od-refund" class="mb-2 flex items-center gap-2 font-heading text-base font-bold text-ink">
                <svg lucideRotateCcw [size]="18"></svg>{{ 'admin.order.refund' | translate }}
              </h2>
              @if (o.status === 'refunded') {
                <p class="text-sm text-ink">
                  @if (o.payment?.refundedAt) {
                    {{ 'admin.order.refundedOn' | translate: { date: (o.payment!.refundedAt | date: 'd MMM y' : undefined : locale()), method: ('admin.order.refundMethods.' + (o.payment!.refundMethod ?? 'manual') | translate) } }}
                  } @else {
                    {{ 'admin.order.refunded' | translate }}
                  }
                </p>
              } @else if (!ctx.isOwner()) {
                <p class="text-sm text-muted">{{ 'admin.order.refundOwnerOnly' | translate }}</p>
              } @else {
                <p class="text-sm text-ink">{{ 'admin.order.refundDueText' | translate }}</p>
                <p class="mt-1 text-sm text-muted">
                  {{ (refundMode() === 'razorpay' ? 'admin.order.refundRazorpayHelp' : 'admin.order.refundManualHelp') | translate }}
                </p>
                <label class="adm-label mt-3" for="od-refund-note">{{ 'admin.order.refundNote' | translate }}</label>
                <input id="od-refund-note" class="adm-field" maxlength="500" [value]="refundNote()" (input)="refundNote.set($any($event.target).value)" />
                <button type="button" class="adm-btn adm-btn-primary mt-3" [disabled]="busy() !== null || !ctx.plan()" (click)="refund()">
                  @if (busy() === 'refund') { <svg lucideLoaderCircle [size]="16" class="animate-spin"></svg> }
                  {{ refundMode() === 'razorpay' ? ('admin.order.refundNow' | translate: { amount: (o.total | money) }) : ('admin.order.recordRefund' | translate) }}
                </button>
              }
            </section>
          }

          <!-- Returns -->
          @if (returns().length) {
            <section class="grid gap-3" aria-labelledby="od-returns">
              <h2 id="od-returns" class="font-heading text-base font-bold text-ink">{{ 'adminPost.returns.cardTitle' | translate }}</h2>
              @for (r of returns(); track r.id) {
                <adm-return-card [ret]="r" [showOrder]="false" (changed)="onReturnChanged($event)" />
              }
            </section>
          }

          <!-- History -->
          <section class="adm-card" aria-labelledby="od-history">
            <h2 id="od-history" class="mb-3 font-heading text-base font-bold text-ink">{{ 'admin.order.history' | translate }}</h2>
            <ol class="grid gap-3">
              @for (h of o.history; track $index) {
                <li class="flex gap-3 text-sm">
                  <span class="mt-1.5 size-2 shrink-0 rounded-full bg-primary"></span>
                  <div>
                    <p class="font-semibold text-ink">{{ 'admin.status.' + h.status | translate }}
                      <span class="font-normal text-muted">· {{ h.createdAt | date: 'd MMM, h:mm a' : undefined : locale() }}</span></p>
                    @if (h.note) { <p class="text-muted">{{ h.note }}</p> }
                  </div>
                </li>
              }
            </ol>
          </section>
        </div>

        <div class="grid content-start gap-4">
          <!-- Customer -->
          <section class="adm-card text-sm" aria-labelledby="od-customer">
            <h2 id="od-customer" class="mb-2 font-heading text-base font-bold text-ink">{{ 'admin.order.customer' | translate }}</h2>
            <p class="font-semibold text-ink">{{ o.address['fullName'] || o.contact.name }}</p>
            @if (o.address['phone'] || o.contact.phone; as phone) {
              <a class="block text-primary hover:underline" [href]="'tel:' + phone">{{ phone }}</a>
            }
            @if (o.contact.email; as email) {
              <a class="block break-all text-primary hover:underline" [href]="'mailto:' + email">{{ email }}</a>
            }
            <h3 class="mb-1 mt-4 font-semibold text-ink">{{ 'admin.order.deliverTo' | translate }}</h3>
            <address class="not-italic text-muted">
              {{ o.address['line1'] }}@if (o.address['line2']) {, {{ o.address['line2'] }}}<br />
              @if (o.address['landmark']) { {{ o.address['landmark'] }}<br /> }
              {{ o.address['city'] }}, {{ o.address['state'] }} {{ o.address['pincode'] }}
            </address>
            @if (o.deliverySlot; as slot) {
              <h3 class="mb-1 mt-4 font-semibold text-ink">{{ 'admin.order.deliverySlot' | translate }}</h3>
              <p class="tabular-nums text-muted">{{ slot.date }}, {{ slot.start }} – {{ slot.end }}</p>
            }
            @if (o.notes) {
              <h3 class="mb-1 mt-4 font-semibold text-ink">{{ 'admin.order.notes' | translate }}</h3>
              <p class="whitespace-pre-line text-muted">{{ o.notes }}</p>
            }
          </section>

          <!-- Payment -->
          <section class="adm-card text-sm" aria-labelledby="od-payment">
            <h2 id="od-payment" class="mb-2 font-heading text-base font-bold text-ink">{{ 'admin.order.payment' | translate }}</h2>
            <dl class="grid gap-1">
              <div class="flex justify-between gap-2">
                <dt class="text-muted">{{ 'admin.order.paymentMethod' | translate }}</dt>
                <dd>{{ (o.paymentMethod === 'cod' ? 'admin.orders.cod' : 'admin.orders.online') | translate }}</dd>
              </div>
              <div class="flex justify-between gap-2">
                <dt class="text-muted">{{ 'admin.orders.status' | translate }}</dt>
                <dd>{{ paymentLabel(o.paymentStatus) | translate }}</dd>
              </div>
              @if (o.payment?.razorpayPaymentId; as pid) {
                <div class="flex justify-between gap-2">
                  <dt class="text-muted">{{ 'admin.order.paymentId' | translate }}</dt>
                  <dd class="break-all font-mono text-xs">{{ pid }}</dd>
                </div>
              }
            </dl>
          </section>

          <!-- Invoice -->
          <section class="adm-card text-sm" aria-labelledby="od-invoice">
            <h2 id="od-invoice" class="mb-2 flex items-center gap-2 font-heading text-base font-bold text-ink">
              <svg lucideFileText [size]="18"></svg>{{ 'admin.order.invoice' | translate }}
            </h2>
            @if (o.invoiceId) {
              <a [routerLink]="['/admin/orders', o.id, 'invoice']" class="adm-btn adm-btn-sm">
                <svg lucidePrinter [size]="14"></svg>{{ 'admin.order.viewInvoice' | translate }}
              </a>
            } @else if (invoiceable()) {
              <p class="mb-2 text-muted">{{ 'admin.order.invoiceHelp' | translate }}</p>
              <button type="button" class="adm-btn adm-btn-sm" [disabled]="busy() !== null" (click)="issueInvoice()">
                @if (busy() === 'invoice') { <svg lucideLoaderCircle [size]="14" class="animate-spin"></svg> }
                {{ 'admin.order.issueInvoice' | translate }}
              </button>
            } @else {
              <p class="text-muted">{{ 'admin.order.invoiceErrors.NOT_INVOICEABLE' | translate }}</p>
            }
          </section>
        </div>
      </div>
    } @else {
      <div class="grid gap-4" role="status" [attr.aria-label]="'admin.common.loading' | translate">
        <div class="adm-skeleton h-10 w-1/2"></div>
        <div class="adm-skeleton h-64"></div>
      </div>
    }
  `,
})
export class AdminOrderDetailPage {
  protected readonly ctx = inject(AdminContext);
  private readonly orders = inject(AdminOrdersService);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);

  readonly id = input.required<string>();

  protected readonly order = signal<AdminOrderDetail | null>(null);
  protected readonly notFound = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly busy = signal<OrderStatus | 'refund' | 'invoice' | null>(null);
  protected readonly message = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);

  protected readonly note = signal('');
  protected readonly courier = signal('');
  protected readonly trackingNumber = signal('');
  protected readonly trackingUrl = signal('');
  protected readonly refundNote = signal('');
  private readonly returnsApi = inject(AdminReturnsService);
  /** The order's return requests (none = no card). */
  protected readonly returns = signal<AdminReturn[]>([]);

  protected readonly locale = computed(() => `${this.language.current()}-IN`);
  protected readonly nextStatuses = computed(() => NEXT_STATUSES[this.order()?.status ?? 'delivered'] ?? []);
  protected readonly urlInvalid = computed(() => !!this.trackingUrl().trim() && !HTTPS.test(this.trackingUrl().trim()));
  protected readonly refundMode = computed(() => this.ctx.plan()?.refundMode ?? 'manual');
  protected readonly showRefund = computed(() => {
    const o = this.order();
    return !!o && (o.status === 'refunded' || (o.status === 'cancelled' && o.paymentStatus === 'paid'));
  });
  protected readonly invoiceable = computed(() => ['new', 'packing', 'shipped', 'delivered'].includes(this.order()?.status ?? ''));
  protected badge = statusBadge;

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  protected reload(): void {
    void this.load(this.id());
  }

  private async load(id: string): Promise<void> {
    this.loadError.set(null);
    this.notFound.set(false);
    const res = await this.orders.get(id);
    if (!res.ok) {
      this.loadError.set(res.error);
      return;
    }
    if (!res.data) {
      this.notFound.set(true);
      return;
    }
    this.order.set(res.data);
    const rets = await this.returnsApi.forOrder(id);
    this.returns.set(rets.ok ? rets.data : []);
    const t = res.data.tracking;
    this.courier.set(t?.courier ?? '');
    this.trackingNumber.set(t?.number ?? '');
    this.trackingUrl.set(t?.url ?? '');
  }

  protected async onReturnChanged(key: string): Promise<void> {
    this.reset();
    await this.load(this.id());
    this.message.set(key);
  }

  protected optionList(options: Record<string, string>): string[] {
    return Object.entries(options ?? {}).map(([k, v]) => `${k}: ${v}`);
  }

  protected safeUrl(url: string | null | undefined): string | null {
    return url && HTTPS.test(url) ? url : null;
  }

  protected paymentLabel(status: string): string {
    return status === 'paid' ? 'admin.orders.paid' : status === 'refunded' ? 'admin.orders.paymentRefunded' : status === 'failed' ? 'admin.orders.paymentFailed' : 'admin.orders.unpaid';
  }

  private reset(): void {
    this.message.set(null);
    this.actionError.set(null);
  }

  protected async setStatus(status: OrderStatus): Promise<void> {
    const o = this.order();
    if (!o) return;
    this.reset();
    if (status === 'cancelled' && !globalThis.confirm?.(this.translate.instant('admin.order.confirmCancel'))) return;
    const tracking: Tracking | null =
      status === 'shipped'
        ? { courier: this.courier().trim() || null, number: this.trackingNumber().trim() || null, url: this.trackingUrl().trim() || null }
        : null;
    this.busy.set(status);
    const res = await this.orders.setStatus(o.id, status, this.note().trim() || null, tracking);
    this.busy.set(null);
    if (!res.ok) {
      this.actionError.set(res.error === 'INVALID_STATUS' ? 'admin.order.statusErrors.INVALID_STATUS' : `admin.errors.${this.known(res.error)}`);
      return;
    }
    this.note.set('');
    this.message.set('admin.order.statusUpdated');
    await this.load(o.id);
  }

  protected async refund(): Promise<void> {
    const o = this.order();
    if (!o) return;
    this.reset();
    if (!globalThis.confirm?.(this.translate.instant('admin.order.confirmRefund', { amount: formatMoney(o.total, this.language.current()) }))) return;
    this.busy.set('refund');
    const res = await this.orders.refund(o.id, this.refundNote().trim() || null);
    this.busy.set(null);
    if (!res.ok) {
      const refundCodes = ['NOT_REFUNDABLE', 'NO_ONLINE_PAYMENT', 'RAZORPAY_NOT_CONFIGURED', 'RAZORPAY_FAILED'];
      this.actionError.set(refundCodes.includes(res.error) ? `admin.order.refundErrors.${res.error}` : `admin.errors.${this.known(res.error)}`);
      return;
    }
    this.message.set('admin.order.refunded');
    await this.load(o.id);
  }

  protected async issueInvoice(): Promise<void> {
    const o = this.order();
    if (!o) return;
    this.reset();
    this.busy.set('invoice');
    const res = await this.orders.issueInvoice(o.id);
    this.busy.set(null);
    if (!res.ok) {
      this.actionError.set(res.error === 'NOT_INVOICEABLE' ? 'admin.order.invoiceErrors.NOT_INVOICEABLE' : `admin.errors.${this.known(res.error)}`);
      return;
    }
    await this.router.navigate(['/admin/orders', o.id, 'invoice']);
  }

  /** Error codes that have an admin.errors.* text; anything else shows the generic one. */
  private known(code: string): string {
    return ['FORBIDDEN', 'OWNER_ONLY', 'INVALID_INPUT', 'NETWORK', 'RATE_LIMITED', 'UNAUTHORIZED', 'NOT_FOUND'].includes(code) ? code : 'UNKNOWN';
  }
}
