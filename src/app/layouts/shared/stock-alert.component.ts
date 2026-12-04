import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideBell, LucideBellOff, LucideLoaderCircle } from '@lucide/angular';
import { AuthService } from '../../core/auth/auth.service';
import { StockAlertService } from '../../core/data/stock-alert.service';
import type { ProductVariant } from '../../core/models/catalog';

/** Colour classes per surface: `light` (normal page) or `inverse` (dark / brand-coloured band). */
const TONES = {
  light: {
    text: 'text-ink',
    muted: 'text-muted',
    button: 'bg-primary text-primary-contrast',
    secondary: 'border-line text-ink hover:bg-canvas',
    link: 'text-primary',
    ok: 'text-success',
    error: 'text-danger',
  },
  inverse: {
    text: 'text-primary-contrast',
    muted: 'text-primary-contrast/70',
    button: 'bg-primary-contrast text-primary',
    secondary: 'border-primary-contrast/30 text-primary-contrast hover:bg-primary-contrast/10',
    link: 'text-primary-contrast underline',
    ok: 'text-primary-contrast',
    error: 'text-primary-contrast',
  },
} as const;

/**
 * "Notify me when it's back" for the product page (every skin), shown only while the selected
 * variant is out of stock. Signed-in customers subscribe / cancel (table stock_alerts, RLS: own
 * rows); guests get a sign-in link that comes back to the product. The alert is sent by WhatsApp /
 * e-mail when the shop restocks (admin panel → stock-alerts function). Renders nothing during SSR
 * (the session lives in the browser). Skins pass `tone` and, optionally, their own `buttonClass`.
 */
@Component({
  selector: 'app-stock-alert',
  imports: [RouterLink, TranslatePipe, LucideBell, LucideBellOff, LucideLoaderCircle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (show()) {
      @let t = classes();
      @if (!auth.customer()) {
        <p class="text-sm" [class]="t.muted">
          {{ 'postPurchase.stockAlert.guest' | translate }}
          <a routerLink="/account/login" [queryParams]="{ returnUrl: returnUrl() }" class="font-semibold hover:underline" [class]="t.link">{{ 'postPurchase.stockAlert.signIn' | translate }}</a>
        </p>
      } @else if (subscribed()) {
        <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p class="flex items-center gap-2 text-sm font-medium" [class]="t.ok" role="status">
            <svg lucideBell [size]="16" aria-hidden="true"></svg>{{ 'postPurchase.stockAlert.set' | translate }}
          </p>
          <button type="button" class="inline-flex h-9 items-center gap-1.5 rounded-btn border px-3 text-xs font-semibold disabled:opacity-60" [class]="t.secondary" [disabled]="busy()" (click)="cancel()">
            <svg lucideBellOff [size]="14" aria-hidden="true"></svg>{{ 'postPurchase.stockAlert.cancelAlert' | translate }}
          </button>
        </div>
      } @else {
        <button
          type="button"
          [class]="buttonClass() || 'inline-flex h-11 items-center justify-center gap-2 rounded-btn px-5 text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-60 ' + t.button"
          [disabled]="busy() || !checked()"
          [attr.aria-label]="productName() ? ('postPurchase.stockAlert.notifyMeLabel' | translate: { name: productName() }) : null"
          (click)="subscribe()"
        >
          @if (busy()) {
            <svg lucideLoaderCircle [size]="16" class="animate-spin" aria-hidden="true"></svg>
          } @else {
            <svg lucideBell [size]="16" aria-hidden="true"></svg>
          }
          {{ 'postPurchase.stockAlert.notifyMe' | translate }}
        </button>
      }
      <p class="text-sm" [class.mt-2]="!!message()" [class]="message()?.error ? t.error : t.muted" aria-live="polite">{{ message() ? (message()!.key | translate) : '' }}</p>
    }
  `,
})
export class StockAlertComponent {
  /** The selected variant (from ProductPurchase.variant()); nothing shows unless it is out of stock. */
  readonly variant = input<ProductVariant | null>(null);
  readonly productSlug = input.required<string>();
  readonly productName = input('');
  readonly tone = input<keyof typeof TONES>('light');
  /** The skin's own button style for "Notify me" (replaces the default). */
  readonly buttonClass = input('');

  protected readonly auth = inject(AuthService);
  private readonly api = inject(StockAlertService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly classes = computed(() => TONES[this.tone()]);
  protected readonly returnUrl = computed(() => `/products/${this.productSlug()}`);
  private readonly authReady = signal(false);
  protected readonly show = computed(() => this.isBrowser && this.authReady() && this.variant()?.stock.status === 'out_of_stock');

  protected readonly subscribed = signal(false);
  /** The open-alert check for the current customer + variant has finished. */
  protected readonly checked = signal(false);
  protected readonly busy = signal(false);
  protected readonly message = signal<{ key: string; error: boolean } | null>(null);

  constructor() {
    if (!this.isBrowser) return;
    void this.auth.ready.then(() => this.authReady.set(true));
    effect(() => {
      const customerId = this.auth.customer()?.id ?? null;
      const v = this.variant();
      const out = v?.stock.status === 'out_of_stock';
      untracked(() => void this.check(customerId, out ? v!.id : null));
    });
  }

  private async check(customerId: string | null, variantId: string | null): Promise<void> {
    this.checked.set(false);
    this.subscribed.set(false);
    this.message.set(null);
    if (!customerId || !variantId) return;
    try {
      const open = await this.api.hasOpenAlert(customerId, variantId);
      if (this.variant()?.id !== variantId) return;
      this.subscribed.set(open);
    } catch {
      // Unknown: offer the button; subscribing again is harmless.
    }
    this.checked.set(true);
  }

  protected async subscribe(): Promise<void> {
    const customer = this.auth.customer();
    const v = this.variant();
    if (!customer || !v || this.busy()) return;
    this.busy.set(true);
    this.message.set(null);
    const r = await this.api.subscribe(customer.id, v.id);
    this.busy.set(false);
    if (!r.ok) {
      this.message.set({ key: r.error === 'NOT_ALLOWED' ? 'postPurchase.stockAlert.notAllowed' : 'postPurchase.stockAlert.failed', error: true });
      return;
    }
    this.subscribed.set(true);
  }

  protected async cancel(): Promise<void> {
    const customer = this.auth.customer();
    const v = this.variant();
    if (!customer || !v || this.busy()) return;
    this.busy.set(true);
    const r = await this.api.unsubscribe(customer.id, v.id);
    this.busy.set(false);
    if (!r.ok) {
      this.message.set({ key: 'postPurchase.stockAlert.failed', error: true });
      return;
    }
    this.subscribed.set(false);
    this.message.set({ key: 'postPurchase.stockAlert.cancelled', error: false });
  }
}
