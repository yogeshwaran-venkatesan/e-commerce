import { ChangeDetectionStrategy, Component, DOCUMENT, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideCheck, LucideCopy, LucideTicket } from '@lucide/angular';
import type { PublicCoupon } from '../../core/models/catalog';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

/**
 * One public coupon: value, conditions and the code as a "tap to copy" button with
 * spoken feedback. Theme tokens only, so it fits every skin (cart drawer + /offers page).
 */
@Component({
  selector: 'app-coupon-card',
  imports: [DatePipe, TranslatePipe, LocalizePipe, MoneyPipe, LucideTicket, LucideCopy, LucideCheck],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @let c = coupon();
    <div class="flex items-start gap-3 rounded-card border border-dashed border-primary/40 bg-primary/5" [class]="compact() ? 'p-2.5' : 'p-4'">
      <span class="grid shrink-0 place-items-center rounded-full bg-primary/10 text-primary" [class]="compact() ? 'size-8' : 'size-10'" aria-hidden="true">
        <svg lucideTicket [size]="compact() ? 16 : 20"></svg>
      </span>
      <div class="min-w-0 flex-1">
        <p class="font-semibold text-ink" [class]="compact() ? 'text-sm' : 'text-base'">
          @if (c.discountType === 'percent') {
            {{ 'engage.offers.percentOff' | translate: { value: c.discountValue } }}
          } @else {
            {{ 'engage.offers.flatOff' | translate: { amount: (c.discountValue | money) } }}
          }
          @if (c.discountType === 'percent' && c.maxDiscount) {
            <span class="font-normal text-muted"> · {{ 'engage.offers.maxDiscount' | translate: { amount: (c.maxDiscount | money) } }}</span>
          }
        </p>
        @if (c.description && !compact()) {
          <p class="mt-0.5 text-sm text-muted">{{ c.description | localize }}</p>
        }
        <p class="mt-0.5 text-xs text-muted">
          @if (c.minOrder > 0) {
            {{ 'engage.offers.minOrder' | translate: { amount: (c.minOrder | money) } }}
          }
          @if (c.endsAt) {
            @if (c.minOrder > 0) { · }
            {{ 'engage.offers.endsOn' | translate: { date: (c.endsAt | date: 'mediumDate') } }}
          }
        </p>
      </div>
      <button
        type="button"
        class="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-btn border border-primary/50 bg-surface px-3 font-mono text-xs font-bold tracking-wide text-primary transition-colors hover:bg-primary hover:text-primary-contrast"
        [attr.aria-label]="'engage.offers.copyCode' | translate: { code: c.code }"
        [attr.title]="'engage.offers.tapToCopy' | translate"
        (click)="copy()"
      >
        @if (copied()) {
          <svg lucideCheck [size]="14" aria-hidden="true"></svg>
        } @else {
          <svg lucideCopy [size]="14" aria-hidden="true"></svg>
        }
        {{ c.code }}
      </button>
    </div>
    <span class="sr-only" aria-live="polite">{{ copied() ? ('engage.offers.codeCopied' | translate: { code: c.code }) : '' }}</span>
  `,
})
export class CouponCardComponent {
  readonly coupon = input.required<PublicCoupon>();
  readonly compact = input(false);

  private readonly doc = inject(DOCUMENT);
  protected readonly copied = signal(false);
  private timer: ReturnType<typeof setTimeout> | null = null;

  protected async copy(): Promise<void> {
    const clipboard = this.doc.defaultView?.navigator?.clipboard;
    if (!clipboard) return; // the code stays visible on the button
    try {
      await clipboard.writeText(this.coupon().code);
    } catch {
      return; // clipboard blocked: the code stays visible on the button
    }
    this.copied.set(true);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.copied.set(false), 2000);
  }
}
