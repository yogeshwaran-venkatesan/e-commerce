import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { LucideLoaderCircle, LucideRotateCcw } from '@lucide/angular';
import { AuthService } from '../../core/auth/auth.service';
import type { LocalizedText } from '../../core/config/shop-config.model';
import { OrderService } from '../../core/data/order.service';
import { LanguageService } from '../../core/i18n/language.service';
import type { OrderItem } from '../../core/models/commerce';
import { CartStore } from '../../core/stores/cart.store';

/**
 * "Buy again" for a past order (order page + account order list). Adds the order's
 * still-available variants to the cart at today's price (stock-capped, max 99 per line,
 * inactive products skipped), opens the cart drawer, and says which items could not be
 * added (aria-live). Pass `items` when the order is loaded; otherwise it loads the
 * signed-in customer's order by `orderId` on click.
 */
@Component({
  selector: 'app-buy-again',
  imports: [TranslatePipe, LucideRotateCcw, LucideLoaderCircle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col items-start gap-1.5' },
  template: `
    <button
      type="button"
      [class]="buttonClass()"
      [disabled]="busy()"
      [attr.aria-label]="label() ? (label()! | translate: labelParams()) : null"
      (click)="run()"
    >
      @if (busy()) {
        <svg lucideLoaderCircle [size]="16" class="animate-spin" aria-hidden="true"></svg>{{ 'engage.reorder.adding' | translate }}
      } @else {
        <svg lucideRotateCcw [size]="16" aria-hidden="true"></svg>{{ 'engage.reorder.buyAgain' | translate }}
      }
    </button>
    <div class="max-w-md text-xs" aria-live="polite">
      @for (m of messages(); track $index) {
        <p [class]="m.tone">{{ m.text }}</p>
      }
    </div>
  `,
})
export class BuyAgainComponent {
  readonly orderId = input.required<string>();
  /** The order's items, when already loaded. */
  readonly items = input<readonly OrderItem[] | null>(null);
  /** Optional accessible label key + params (e.g. order number in lists). */
  readonly label = input<string | null>(null);
  readonly labelParams = input<Record<string, unknown>>({});
  readonly buttonClass = input('inline-flex h-11 items-center gap-2 rounded-btn border border-line px-5 text-sm font-semibold text-ink hover:bg-canvas disabled:opacity-60');

  private readonly cart = inject(CartStore);
  private readonly orders = inject(OrderService);
  private readonly auth = inject(AuthService);
  private readonly language = inject(LanguageService);
  private readonly translate = inject(TranslateService);

  protected readonly busy = signal(false);
  protected readonly messages = signal<Array<{ text: string; tone: string }>>([]);

  protected async run(): Promise<void> {
    this.busy.set(true);
    this.messages.set([]);
    try {
      let items = this.items();
      if (!items) {
        const customer = this.auth.customer();
        const order = customer ? await this.orders.getMyOrder(customer.id, this.orderId()) : null;
        items = order?.items ?? null;
      }
      const plan = items ? await this.cart.reorder(items) : null;
      if (!plan) {
        this.say([{ key: 'engage.reorder.error', tone: 'text-danger' }]);
        return;
      }
      const added = plan.add.reduce((n, l) => n + l.quantity, 0);
      const out: Array<{ key: string; params?: Record<string, unknown>; tone: string }> = [];
      out.push(added ? { key: 'engage.reorder.added', params: { count: added }, tone: 'text-success' } : { key: 'engage.reorder.none', tone: 'text-danger' });
      if (plan.reduced.length) out.push({ key: 'engage.reorder.reduced', params: { names: this.names(plan.reduced) }, tone: 'text-muted' });
      if (plan.skipped.length && added) out.push({ key: 'engage.reorder.skipped', params: { names: this.names(plan.skipped) }, tone: 'text-muted' });
      this.say(out);
    } catch {
      this.say([{ key: 'engage.reorder.error', tone: 'text-danger' }]);
    } finally {
      this.busy.set(false);
    }
  }

  private names(list: LocalizedText[]): string {
    return [...new Set(list.map((n) => this.language.text(n)))].join(', ');
  }

  private say(list: Array<{ key: string; params?: Record<string, unknown>; tone: string }>): void {
    this.messages.set(list.map((m) => ({ text: this.translate.instant(m.key, m.params), tone: m.tone })));
  }
}
