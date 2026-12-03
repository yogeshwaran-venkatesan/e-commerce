import { DOCUMENT, Injectable, inject } from '@angular/core';
import type { RazorpayCheckoutOptions } from '../data/checkout.service';

export interface RazorpaySuccess {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

export type RazorpayOutcome =
  | { status: 'paid'; response: RazorpaySuccess }
  | { status: 'dismissed' }
  | { status: 'unavailable' };

interface RazorpayInstance {
  open(): void;
  on(event: 'payment.failed', handler: (e: unknown) => void): void;
}
type RazorpayCtor = new (options: Record<string, unknown>) => RazorpayInstance;

const SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';

/**
 * Razorpay Checkout (standard web checkout). The script is loaded only when the
 * shopper pays online. A failed attempt stays inside Razorpay's own dialog (the
 * shopper can retry another method); we resolve when they succeed or close it.
 */
@Injectable({ providedIn: 'root' })
export class RazorpayCheckout {
  private readonly doc = inject(DOCUMENT);
  private loading: Promise<RazorpayCtor | null> | null = null;

  private load(): Promise<RazorpayCtor | null> {
    const win = this.doc.defaultView as (Window & { Razorpay?: RazorpayCtor }) | null;
    if (!win) return Promise.resolve(null);
    if (win.Razorpay) return Promise.resolve(win.Razorpay);
    this.loading ??= new Promise((resolve) => {
      const s = this.doc.createElement('script');
      s.src = SCRIPT_URL;
      s.async = true;
      s.onload = () => resolve(win.Razorpay ?? null);
      s.onerror = () => {
        this.loading = null;
        s.remove();
        resolve(null);
      };
      this.doc.head.appendChild(s);
    });
    return this.loading;
  }

  async pay(opts: RazorpayCheckoutOptions, extra: { description: string; color: string | null; language: string }): Promise<RazorpayOutcome> {
    const Razorpay = await this.load();
    if (!Razorpay) return { status: 'unavailable' };
    return new Promise<RazorpayOutcome>((resolve) => {
      let settled = false;
      const done = (o: RazorpayOutcome) => {
        if (!settled) {
          settled = true;
          resolve(o);
        }
      };
      const rzp = new Razorpay({
        key: opts.keyId,
        order_id: opts.orderId,
        amount: opts.amount,
        currency: opts.currency,
        name: opts.name,
        description: extra.description,
        prefill: opts.prefill,
        theme: extra.color ? { color: extra.color } : undefined,
        handler: (response: RazorpaySuccess) => done({ status: 'paid', response }),
        modal: { ondismiss: () => done({ status: 'dismissed' }), confirm_close: true },
      });
      rzp.open();
    });
  }
}
