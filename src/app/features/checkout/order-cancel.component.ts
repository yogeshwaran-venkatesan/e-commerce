import { ChangeDetectionStrategy, Component, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideCircleX, LucideLoaderCircle } from '@lucide/angular';
import { CANCEL_REASON_MAX } from '../../core/data/post-purchase';
import { PostPurchaseService } from '../../core/data/post-purchase.service';

/**
 * "Cancel order" on /account/orders/:id (signed-in customer, order not shipped yet — the page
 * decides when to show it; the database checks again). Inline confirm with an optional reason.
 * Emits `cancelled` with the result so the page reloads the order and shows the message.
 */
@Component({
  selector: 'app-order-cancel',
  imports: [TranslatePipe, LucideCircleX, LucideLoaderCircle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="rounded-card border border-line bg-surface p-5 sm:p-6" aria-labelledby="ord-cancel">
      <h2 id="ord-cancel" class="font-heading text-lg font-semibold text-ink">{{ 'postPurchase.cancel.title' | translate }}</h2>
      <p class="mt-1 text-sm text-muted">{{ 'postPurchase.cancel.help' | translate }}</p>
      @if (confirming()) {
        <form class="mt-4 space-y-3" (submit)="$event.preventDefault(); confirm()" novalidate>
          <p class="text-sm font-semibold text-ink">{{ 'postPurchase.cancel.confirmTitle' | translate: { number: orderNumber() } }}</p>
          <label class="block">
            <span class="text-sm font-medium text-ink">{{ 'postPurchase.cancel.reason' | translate }}</span>
            <textarea
              #reasonField
              rows="2"
              class="mt-1 block w-full rounded-btn border border-line bg-surface px-3 py-2 text-sm text-ink"
              [attr.maxlength]="reasonMax"
              aria-describedby="ord-cancel-hint"
              [value]="reason()"
              (input)="reason.set($any($event.target).value)"
            ></textarea>
            <span id="ord-cancel-hint" class="mt-1 block text-xs text-muted">{{ 'postPurchase.cancel.reasonHint' | translate }}</span>
          </label>
          <div class="flex flex-wrap gap-2">
            <button type="submit" class="inline-flex h-11 items-center gap-2 rounded-btn border border-danger bg-danger/10 px-5 text-sm font-semibold text-danger hover:bg-danger/15 disabled:opacity-60" [disabled]="busy()">
              @if (busy()) {
                <svg lucideLoaderCircle [size]="16" class="animate-spin" aria-hidden="true"></svg>{{ 'postPurchase.cancel.cancelling' | translate }}
              } @else {
                {{ 'postPurchase.cancel.confirm' | translate }}
              }
            </button>
            <button type="button" class="inline-flex h-11 items-center rounded-btn border border-line px-5 text-sm font-semibold text-ink hover:bg-canvas" [disabled]="busy()" (click)="keep()">
              {{ 'postPurchase.cancel.keep' | translate }}
            </button>
          </div>
        </form>
      } @else {
        <button
          #openButton
          type="button"
          class="mt-4 inline-flex h-11 items-center gap-2 rounded-btn border border-danger px-5 text-sm font-semibold text-danger hover:bg-danger/10"
          (click)="open()"
        >
          <svg lucideCircleX [size]="16" aria-hidden="true"></svg>{{ 'postPurchase.cancel.button' | translate }}
        </button>
      }
      <p class="text-sm text-danger" [class.mt-3]="!!error()" role="alert">{{ error() ? ('postPurchase.errors.' + error() | translate) : '' }}</p>
    </section>
  `,
})
export class OrderCancelComponent {
  readonly orderId = input.required<string>();
  readonly orderNumber = input.required<string>();
  /** Fired after a successful cancel; `refundDue` = a paid online order the shop must refund. */
  readonly cancelled = output<{ refundDue: boolean }>();

  private readonly api = inject(PostPurchaseService);
  private readonly reasonField = viewChild<ElementRef<HTMLTextAreaElement>>('reasonField');
  private readonly openButton = viewChild<ElementRef<HTMLButtonElement>>('openButton');

  protected readonly reasonMax = CANCEL_REASON_MAX;
  protected readonly confirming = signal(false);
  protected readonly reason = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected open(): void {
    this.error.set(null);
    this.confirming.set(true);
    setTimeout(() => this.reasonField()?.nativeElement.focus());
  }

  protected keep(): void {
    this.confirming.set(false);
    this.reason.set('');
    setTimeout(() => this.openButton()?.nativeElement.focus());
  }

  protected async confirm(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    const reason = this.reason().trim().slice(0, CANCEL_REASON_MAX) || null;
    const r = await this.api.cancelOrder(this.orderId(), reason);
    this.busy.set(false);
    if (!r.ok) {
      this.error.set(r.error);
      return;
    }
    this.confirming.set(false);
    this.cancelled.emit({ refundDue: r.value.refundDue });
  }
}
