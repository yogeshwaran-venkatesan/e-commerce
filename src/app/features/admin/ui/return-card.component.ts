import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { LucideCheck, LucideLoaderCircle, LucidePackageCheck, LucideRotateCcw, LucideX } from '@lucide/angular';
import { LanguageService } from '../../../core/i18n/language.service';
import { LocalizePipe } from '../../../shared/pipes/localize.pipe';
import { MoneyPipe, formatMoney } from '../../../shared/pipes/money.pipe';
import { AdminContext } from '../data/admin-context';
import { AdminReturnsService, returnActions, returnErrorKey, type AdminReturn } from '../data/admin-returns';
import { paiseToRupees, rupeesToPaise } from './admin-ui';

const BADGE: Record<string, string> = {
  requested: 'adm-badge adm-badge-warning',
  approved: 'adm-badge adm-badge-primary',
  received: 'adm-badge adm-badge-primary',
  refunded: 'adm-badge adm-badge-success',
  rejected: 'adm-badge adm-badge-danger',
};

let seq = 0;

/**
 * One return request with its actions (Admin → Returns and the order detail page):
 * requested → approve (refund amount in ₹, note) / reject (note); approved → mark received
 * ("put the items back in stock", on by default); approved / received → owner-only refund
 * (Razorpay when the plan allows and the order was paid online, else "mark as refunded").
 * Emits `changed` with a message key after a successful action so the page reloads.
 */
@Component({
  selector: 'adm-return-card',
  imports: [DatePipe, RouterLink, TranslatePipe, LocalizePipe, MoneyPipe, LucideCheck, LucideX, LucidePackageCheck, LucideRotateCcw, LucideLoaderCircle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let r = ret();
    <article class="adm-card" [attr.aria-labelledby]="id + '-title'">
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div class="min-w-0">
          <h3 [id]="id + '-title'" class="font-semibold text-ink">
            @if (showOrder()) {
              <a [routerLink]="['/admin/orders', r.orderId]" class="text-primary hover:underline">{{ 'adminPost.returns.order' | translate: { number: r.orderNumber } }}</a>
            } @else {
              {{ 'adminPost.returns.requestTitle' | translate }}
            }
          </h3>
          <p class="text-xs text-muted">
            {{ 'adminPost.returns.requestedOn' | translate: { date: (r.createdAt | date: 'd MMM y, h:mm a' : undefined : locale()) } }}
            @if (showOrder() && r.customerName) { · {{ r.customerName }} }
          </p>
        </div>
        <span [class]="badge(r.status)">{{ 'adminPost.returns.statuses.' + r.status | translate }}</span>
      </div>

      <dl class="mt-3 grid gap-2 text-sm">
        <div>
          <dt class="font-semibold text-ink">{{ 'adminPost.returns.items' | translate }}</dt>
          <dd>
            <ul class="text-ink">
              @for (i of r.items; track i.orderItemId) {
                <li>
                  {{ i.quantity }} × {{ i.name ? (i.name | localize) : ('adminPost.returns.unknownItem' | translate) }}
                  @for (opt of options(i.options); track opt) { <span class="text-muted"> · {{ opt }}</span> }
                </li>
              }
            </ul>
          </dd>
        </div>
        <div class="flex flex-wrap gap-x-6 gap-y-1">
          <div><dt class="inline text-muted">{{ 'adminPost.returns.reason' | translate }}:</dt> <dd class="inline text-ink">{{ 'adminPost.returns.reasons.' + r.reason | translate }}</dd></div>
          <div><dt class="inline text-muted">{{ 'adminPost.returns.refundLabel' | translate }}:</dt> <dd class="inline font-semibold tabular-nums text-ink">{{ r.refundAmount | money }}</dd></div>
        </div>
        @if (r.customerNote) {
          <div>
            <dt class="text-muted">{{ 'adminPost.returns.customerNote' | translate }}</dt>
            <dd class="whitespace-pre-line text-ink">{{ r.customerNote }}</dd>
          </div>
        }
        @if (r.shopNote) {
          <div>
            <dt class="text-muted">{{ 'adminPost.returns.shopNote' | translate }}</dt>
            <dd class="whitespace-pre-line text-ink">{{ r.shopNote }}</dd>
          </div>
        }
        @if (r.restocked) {
          <div><dd class="text-success">{{ 'adminPost.returns.restocked' | translate }}</dd></div>
        }
        @if (r.status === 'refunded') {
          <div>
            <dd class="text-ink">
              {{ 'adminPost.returns.refundedOn' | translate: { date: (r.refundedAt | date: 'd MMM y' : undefined : locale()), method: ('adminPost.returns.refundMethods.' + (r.refundMethod ?? 'manual') | translate) } }}
            </dd>
          </div>
        }
      </dl>

      @if (actions().decide || actions().receive) {
        <div class="mt-4 grid gap-3 border-t border-line pt-4">
          <div class="grid gap-3 sm:grid-cols-2">
            <div>
              <label class="adm-label" [for]="id + '-amount'">{{ 'adminPost.returns.refundAmount' | translate }}</label>
              <input
                class="adm-field"
                [id]="id + '-amount'"
                inputmode="decimal"
                maxlength="12"
                dir="ltr"
                [attr.aria-invalid]="amountInvalid() ? true : null"
                [attr.aria-describedby]="id + '-amount-hint'"
                [value]="amount()"
                (input)="amount.set($any($event.target).value)"
              />
              <p [id]="id + '-amount-hint'" class="adm-hint">{{ 'adminPost.returns.refundAmountHint' | translate: { total: (r.orderTotal | money) } }}</p>
              @if (amountInvalid()) {
                <p class="adm-error">{{ 'adminPost.returns.refundAmountInvalid' | translate: { total: (r.orderTotal | money) } }}</p>
              }
            </div>
            <div>
              <label class="adm-label" [for]="id + '-note'">{{ 'adminPost.returns.note' | translate }}</label>
              <textarea class="adm-field" [id]="id + '-note'" rows="2" maxlength="1000" [value]="note()" (input)="note.set($any($event.target).value)"></textarea>
            </div>
          </div>
          @if (actions().receive) {
            <label class="adm-check">
              <input type="checkbox" [checked]="restock()" (change)="restock.set($any($event.target).checked)" />{{ 'adminPost.returns.restock' | translate }}
            </label>
          }
          <div class="flex flex-wrap gap-2">
            @if (actions().decide) {
              <button type="button" class="adm-btn adm-btn-primary" [disabled]="busy() !== null || amountInvalid()" (click)="change('approved')">
                @if (busy() === 'approved') { <svg lucideLoaderCircle [size]="16" class="animate-spin"></svg> } @else { <svg lucideCheck [size]="16"></svg> }
                {{ 'adminPost.returns.approve' | translate }}
              </button>
              <button type="button" class="adm-btn adm-btn-danger" [disabled]="busy() !== null" (click)="change('rejected')">
                @if (busy() === 'rejected') { <svg lucideLoaderCircle [size]="16" class="animate-spin"></svg> } @else { <svg lucideX [size]="16"></svg> }
                {{ 'adminPost.returns.reject' | translate }}
              </button>
            }
            @if (actions().receive) {
              <button type="button" class="adm-btn adm-btn-primary" [disabled]="busy() !== null || amountInvalid()" (click)="change('received')">
                @if (busy() === 'received') { <svg lucideLoaderCircle [size]="16" class="animate-spin"></svg> } @else { <svg lucidePackageCheck [size]="16"></svg> }
                {{ 'adminPost.returns.markReceived' | translate }}
              </button>
            }
          </div>
        </div>
      }

      @if (actions().refund) {
        <div class="mt-4 border-t border-line pt-4">
          @if (ctx.isOwner()) {
            <p class="text-sm text-muted">
              {{ (refundOnline() ? 'adminPost.returns.refundRazorpayHelp' : 'adminPost.returns.refundManualHelp') | translate: { amount: (r.refundAmount | money) } }}
            </p>
            <button type="button" class="adm-btn adm-btn-primary mt-2" [disabled]="busy() !== null" (click)="refund()">
              @if (busy() === 'refund') { <svg lucideLoaderCircle [size]="16" class="animate-spin"></svg> } @else { <svg lucideRotateCcw [size]="16"></svg> }
              {{ (refundOnline() ? 'adminPost.returns.refundNow' : 'adminPost.returns.recordRefund') | translate: { amount: (r.refundAmount | money) } }}
            </button>
          } @else {
            <p class="text-sm text-muted">{{ 'adminPost.returns.refundOwnerOnly' | translate }}</p>
          }
        </div>
      }

      @if (error(); as e) {
        <p class="adm-alert adm-alert-danger mt-3" role="alert">{{ e | translate }}</p>
      }
    </article>
  `,
})
export class ReturnCardComponent {
  readonly ret = input.required<AdminReturn>();
  /** Show the order number link + customer (list page); off on the order's own page. */
  readonly showOrder = input(true);
  /** After a successful change; the value is a translation key for the page's message. */
  readonly changed = output<string>();

  protected readonly ctx = inject(AdminContext);
  private readonly api = inject(AdminReturnsService);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);

  protected readonly id = `adm-ret-${++seq}`;
  protected readonly locale = computed(() => `${this.language.current()}-IN`);
  protected readonly actions = computed(() => returnActions(this.ret().status, this.ret().refundAmount));
  /** Razorpay refund when the plan allows it and the order was paid online; otherwise by hand. */
  protected readonly refundOnline = computed(() => this.ctx.plan()?.refundMode === 'razorpay' && this.ret().paymentMethod === 'razorpay');

  protected readonly amount = signal('');
  protected readonly note = signal('');
  protected readonly restock = signal(true);
  protected readonly busy = signal<'approved' | 'rejected' | 'received' | 'refund' | null>(null);
  protected readonly error = signal<string | null>(null);

  protected readonly amountPaise = computed(() => rupeesToPaise(this.amount()));
  protected readonly amountInvalid = computed(() => {
    const p = this.amountPaise();
    return p === null || p > this.ret().orderTotal;
  });

  constructor() {
    effect(() => {
      const r = this.ret();
      untracked(() => {
        this.amount.set(paiseToRupees(r.refundAmount));
        this.note.set('');
        this.restock.set(true);
        this.error.set(null);
      });
    });
    if (!this.ctx.plan()) void this.ctx.refreshPlan();
  }

  protected badge(status: string): string {
    return BADGE[status] ?? 'adm-badge';
  }

  protected options(o: Record<string, string>): string[] {
    return Object.entries(o ?? {}).map(([k, v]) => `${k}: ${v}`);
  }

  protected async change(status: 'approved' | 'rejected' | 'received'): Promise<void> {
    const r = this.ret();
    this.error.set(null);
    if (status === 'rejected' && !globalThis.confirm?.(this.translate.instant('adminPost.returns.confirmReject'))) return;
    const amount = status === 'rejected' ? null : this.amountPaise();
    if (status !== 'rejected' && (amount === null || amount > r.orderTotal)) return;
    this.busy.set(status);
    const res = await this.api.update(r.id, {
      status,
      note: this.note().trim() || null,
      restock: status === 'received' ? this.restock() : false,
      refundAmount: amount !== r.refundAmount ? amount : null,
    });
    this.busy.set(null);
    if (!res.ok) {
      this.error.set(returnErrorKey(res.error));
      return;
    }
    this.changed.emit('adminPost.returns.updated');
  }

  protected async refund(): Promise<void> {
    const r = this.ret();
    this.error.set(null);
    if (!globalThis.confirm?.(this.translate.instant('adminPost.returns.confirmRefund', { amount: formatMoney(r.refundAmount, this.language.current()) }))) return;
    this.busy.set('refund');
    const res = await this.api.refund(r.id);
    this.busy.set(null);
    if (!res.ok) {
      this.error.set(returnErrorKey(res.error));
      return;
    }
    this.changed.emit('adminPost.returns.refunded');
  }
}
