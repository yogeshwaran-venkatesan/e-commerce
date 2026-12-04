import { ChangeDetectionStrategy, Component, ElementRef, PLATFORM_ID, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { DatePipe, isPlatformBrowser } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideLoaderCircle, LucidePackageOpen } from '@lucide/angular';
import { ShopConfigService } from '../../core/config/shop-config.service';
import {
  RETURN_NOTE_MAX,
  RETURN_REASONS,
  hasOpenReturn,
  returnWindow,
  returnWindowDays,
  returnableQuantities,
  type ReturnReason,
} from '../../core/data/post-purchase';
import { PostPurchaseService, type MyReturnRequest } from '../../core/data/post-purchase.service';
import type { LocalizedText } from '../../core/config/shop-config.model';
import type { Order } from '../../core/models/commerce';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

const STATUS_TONE: Record<string, string> = {
  requested: 'bg-warning/15 text-ink',
  approved: 'bg-primary/10 text-primary',
  received: 'bg-primary/10 text-primary',
  refunded: 'bg-success/15 text-success',
  rejected: 'bg-danger/10 text-danger',
};

/**
 * Returns on /account/orders/:id (signed-in customer's own delivered order). Shown only when the
 * shop accepts returns (config returns.windowDays > 0) or the order already has requests.
 * "Return items" → pick items + quantities (≤ bought − already returned), reason and note →
 * customer-order { action: 'requestReturn' }. The database checks the window, ownership and
 * quantities again; its errors are shown as text. Lists the order's requests (status, refund,
 * the shop's note) read through RLS.
 */
@Component({
  selector: 'app-order-returns',
  imports: [DatePipe, TranslatePipe, LocalizePipe, MoneyPipe, LucidePackageOpen, LucideLoaderCircle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (visible()) {
      <section class="rounded-card border border-line bg-surface p-5 sm:p-6" aria-labelledby="ord-returns">
        <h2 id="ord-returns" class="font-heading text-lg font-semibold text-ink">{{ 'postPurchase.returns.title' | translate }}</h2>

        @if (days() > 0) {
          @let w = window();
          <p class="mt-1 text-sm text-muted">
            {{ 'postPurchase.returns.help' | translate: { days: days() } }}
            @if (w.state === 'open') {
              {{ 'postPurchase.returns.until' | translate: { date: (w.deadline | date: 'mediumDate') } }}
            } @else if (w.state === 'closed') {
              {{ 'postPurchase.returns.closed' | translate: { date: (w.deadline | date: 'mediumDate') } }}
            }
          </p>
        }

        @if (formOpen()) {
          <form class="mt-4 space-y-4" (submit)="$event.preventDefault(); submit()" novalidate>
            <fieldset>
              <legend class="text-sm font-semibold text-ink">{{ 'postPurchase.returns.formTitle' | translate }}</legend>
              <ul class="mt-2 divide-y divide-line">
                @for (item of order().items; track $index) {
                  @if (item.id; as id) {
                    @let max = remaining()[id] ?? 0;
                    <li class="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <span class="min-w-0">
                        <span class="block font-medium text-ink">{{ item.name | localize }}</span>
                        <span class="block text-xs text-muted">
                          {{ max > 0 ? ('postPurchase.returns.bought' | translate: { count: item.quantity }) : ('postPurchase.returns.noneLeft' | translate) }}
                        </span>
                      </span>
                      <select
                        class="h-10 rounded-btn border border-line bg-surface px-2 text-sm text-ink disabled:opacity-50"
                        [attr.aria-label]="'postPurchase.returns.quantityFor' | translate: { name: (item.name | localize) }"
                        [disabled]="max === 0"
                        [value]="'' + (quantities()[id] ?? 0)"
                        (change)="setQuantity(id, $any($event.target).value)"
                      >
                        @for (n of range(max); track n) {
                          <option [value]="'' + n">{{ n }}</option>
                        }
                      </select>
                    </li>
                  }
                }
              </ul>
            </fieldset>
            <label class="block">
              <span class="text-sm font-semibold text-ink">{{ 'postPurchase.returns.reason' | translate }}</span>
              <select class="mt-1 block h-11 w-full rounded-btn border border-line bg-surface px-3 text-sm text-ink" [value]="reason()" (change)="reason.set($any($event.target).value)">
                @for (r of reasons; track r) {
                  <option [value]="r">{{ 'postPurchase.returns.reasons.' + r | translate }}</option>
                }
              </select>
            </label>
            <label class="block">
              <span class="text-sm font-semibold text-ink">{{ 'postPurchase.returns.note' | translate }}</span>
              <textarea
                rows="3"
                class="mt-1 block w-full rounded-btn border border-line bg-surface px-3 py-2 text-sm text-ink"
                [attr.maxlength]="noteMax"
                aria-describedby="ord-return-note-hint"
                [value]="note()"
                (input)="note.set($any($event.target).value)"
              ></textarea>
              <span id="ord-return-note-hint" class="mt-1 block text-xs text-muted">{{ 'postPurchase.returns.noteHint' | translate }}</span>
            </label>
            <div class="flex flex-wrap gap-2">
              <button type="submit" class="inline-flex h-11 items-center gap-2 rounded-btn bg-primary px-5 text-sm font-semibold text-primary-contrast hover:opacity-90 disabled:opacity-60" [disabled]="busy()">
                @if (busy()) {
                  <svg lucideLoaderCircle [size]="16" class="animate-spin" aria-hidden="true"></svg>{{ 'postPurchase.returns.sending' | translate }}
                } @else {
                  {{ 'postPurchase.returns.submit' | translate }}
                }
              </button>
              <button type="button" class="inline-flex h-11 items-center rounded-btn border border-line px-5 text-sm font-semibold text-ink hover:bg-canvas" [disabled]="busy()" (click)="closeForm()">
                {{ 'postPurchase.returns.cancel' | translate }}
              </button>
            </div>
          </form>
        } @else if (canStart()) {
          <button
            #startButton
            type="button"
            class="mt-4 inline-flex h-11 items-center gap-2 rounded-btn border border-line px-5 text-sm font-semibold text-ink hover:bg-canvas"
            (click)="openForm()"
          >
            <svg lucidePackageOpen [size]="16" aria-hidden="true"></svg>{{ 'postPurchase.returns.start' | translate }}
          </button>
        }

        <div aria-live="polite">
          @if (notice(); as n) {
            <p class="mt-3 text-sm font-medium text-success">{{ n | translate }}</p>
          }
        </div>
        <p class="text-sm text-danger" [class.mt-3]="!!error()" role="alert">{{ error() ? (error()! | translate) : '' }}</p>

        @if (requests().length) {
          <h3 class="mt-5 text-sm font-semibold text-ink">{{ 'postPurchase.returns.yourRequests' | translate }}</h3>
          <ul class="mt-2 space-y-3">
            @for (r of requests(); track r.id) {
              <li class="rounded-btn border border-line p-3 text-sm">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span class="text-xs text-muted">{{ 'postPurchase.returns.requestedOn' | translate: { date: (r.createdAt | date: 'mediumDate') } }}</span>
                  <span class="rounded-full px-2.5 py-0.5 text-xs font-semibold" [class]="tone(r.status)">{{ 'postPurchase.returns.statuses.' + r.status | translate }}</span>
                </div>
                <ul class="mt-2 text-ink">
                  @for (i of r.items; track i.orderItemId) {
                    <li>{{ i.quantity }} × {{ itemName(i.orderItemId) | localize }}</li>
                  }
                </ul>
                <p class="mt-1 text-xs text-muted">{{ 'postPurchase.returns.reasons.' + r.reason | translate }}</p>
                @if (r.refundAmount > 0 && r.status !== 'rejected') {
                  <p class="mt-1 font-semibold tabular-nums text-ink">{{ 'postPurchase.returns.refund' | translate: { amount: (r.refundAmount | money) } }}</p>
                }
                @if (r.customerNote) {
                  <p class="mt-2 text-xs text-muted"><span class="font-semibold">{{ 'postPurchase.returns.yourNote' | translate }}:</span> {{ r.customerNote }}</p>
                }
                @if (r.shopNote) {
                  <p class="mt-2 whitespace-pre-line rounded-btn bg-canvas p-2 text-ink"><span class="font-semibold">{{ 'postPurchase.returns.shopNote' | translate }}:</span> {{ r.shopNote }}</p>
                }
              </li>
            }
          </ul>
        } @else if (loadFailed()) {
          <p class="mt-3 text-sm text-muted">{{ 'postPurchase.returns.loadError' | translate }}</p>
        }
      </section>
    }
  `,
})
export class OrderReturnsComponent {
  readonly order = input.required<Order>();
  readonly customerId = input.required<string>();

  private readonly api = inject(PostPurchaseService);
  private readonly shop = inject(ShopConfigService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly startButton = viewChild<ElementRef<HTMLButtonElement>>('startButton');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly reasons = RETURN_REASONS;
  protected readonly noteMax = RETURN_NOTE_MAX;
  protected readonly days = computed(() => returnWindowDays(this.shop.config()));
  protected readonly window = computed(() => {
    const o = this.order();
    return returnWindow({ status: o.status, windowDays: this.days(), history: o.history, now: new Date() });
  });

  protected readonly requests = signal<MyReturnRequest[]>([]);
  protected readonly loadFailed = signal(false);
  protected readonly remaining = computed(() => returnableQuantities(this.order().items, this.requests()));
  protected readonly visible = computed(() => this.days() > 0 || this.requests().length > 0);
  protected readonly canStart = computed(() => {
    const state = this.window().state;
    return (
      this.days() > 0 &&
      (state === 'open' || state === 'unknown') &&
      !hasOpenReturn(this.requests()) &&
      Object.values(this.remaining()).some((n) => n > 0)
    );
  });

  protected readonly formOpen = signal(false);
  protected readonly quantities = signal<Record<string, number>>({});
  protected readonly reason = signal<ReturnReason>('damaged');
  protected readonly note = signal('');
  protected readonly busy = signal(false);
  protected readonly notice = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);

  constructor() {
    if (!this.isBrowser) return;
    effect(() => {
      const id = this.order().id;
      const customerId = this.customerId();
      untracked(() => void this.load(customerId, id));
    });
  }

  private async load(customerId: string, orderId: string): Promise<void> {
    this.loadFailed.set(false);
    try {
      this.requests.set(await this.api.myReturns(customerId, orderId));
    } catch {
      this.loadFailed.set(true);
    }
  }

  protected range(max: number): number[] {
    return Array.from({ length: max + 1 }, (_, i) => i);
  }

  protected tone(status: string): string {
    return STATUS_TONE[status] ?? 'bg-canvas text-ink';
  }

  protected itemName(orderItemId: string): LocalizedText | undefined {
    return this.order().items.find((i) => i.id === orderItemId)?.name;
  }

  protected setQuantity(id: string, value: string): void {
    const n = Math.max(0, Math.min(Number(value) || 0, this.remaining()[id] ?? 0));
    this.quantities.update((q) => ({ ...q, [id]: n }));
  }

  protected openForm(): void {
    this.notice.set(null);
    this.error.set(null);
    this.quantities.set({});
    this.reason.set('damaged');
    this.note.set('');
    this.formOpen.set(true);
    setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>('select:not([disabled])')?.focus());
  }

  protected closeForm(): void {
    this.formOpen.set(false);
    this.error.set(null);
    setTimeout(() => this.startButton()?.nativeElement.focus());
  }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    this.error.set(null);
    const items = Object.entries(this.quantities())
      .filter(([, q]) => q > 0)
      .map(([orderItemId, quantity]) => ({ orderItemId, quantity }));
    if (!items.length) {
      this.error.set('postPurchase.returns.pickItems');
      return;
    }
    this.busy.set(true);
    const r = await this.api.requestReturn({
      orderId: this.order().id,
      reason: this.reason(),
      note: this.note().trim().slice(0, RETURN_NOTE_MAX) || null,
      items,
    });
    this.busy.set(false);
    if (!r.ok) {
      this.error.set(`postPurchase.errors.${r.error}`);
      return;
    }
    this.formOpen.set(false);
    this.notice.set('postPurchase.returns.sent');
    await this.load(this.customerId(), this.order().id);
  }
}
