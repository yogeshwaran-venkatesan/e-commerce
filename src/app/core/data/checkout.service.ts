import { Injectable, inject } from '@angular/core';
import { ShopConfigService } from '../config/shop-config.service';
import { SupabaseService } from '../supabase/supabase.service';
import type { Order } from '../models/commerce';
import type { CheckoutAddress } from '../stores/checkout-rules';
import type { PricingResult } from '../../../../supabase/functions/_shared/pricing';
import { toOrder, type OrderRow } from './mappers';

/** Error codes from the checkout Edge Functions (+ NETWORK when they cannot be reached). */
export type CheckoutError =
  | 'INVALID_INPUT'
  | 'SHOP_NOT_FOUND'
  | 'SIGN_IN_REQUIRED'
  | 'RATE_LIMITED'
  | 'EMPTY_CART'
  | 'PRODUCT_UNAVAILABLE'
  | 'OUT_OF_STOCK'
  | 'INVALID_ADDRESS'
  | 'INVALID_CONTACT'
  | 'INVALID_SHIPPING'
  | 'INVALID_SLOT'
  | 'COUPON_INVALID'
  | 'COUPON_MIN_ORDER'
  | 'COUPON_EXHAUSTED'
  | 'COD_UNAVAILABLE'
  | 'PAYMENT_UNAVAILABLE'
  | 'PRICE_CHANGED'
  | 'INVALID_SIGNATURE'
  | 'NOT_FOUND'
  | 'NETWORK'
  | 'UNKNOWN';

const KNOWN = new Set<CheckoutError>([
  'INVALID_INPUT',
  'SHOP_NOT_FOUND',
  'SIGN_IN_REQUIRED',
  'RATE_LIMITED',
  'EMPTY_CART',
  'PRODUCT_UNAVAILABLE',
  'OUT_OF_STOCK',
  'INVALID_ADDRESS',
  'INVALID_CONTACT',
  'INVALID_SHIPPING',
  'INVALID_SLOT',
  'COUPON_INVALID',
  'COUPON_MIN_ORDER',
  'COUPON_EXHAUSTED',
  'COD_UNAVAILABLE',
  'PAYMENT_UNAVAILABLE',
  'PRICE_CHANGED',
  'INVALID_SIGNATURE',
  'NOT_FOUND',
]);

export type FnResult<T> = { ok: true; value: T } | { ok: false; error: CheckoutError; details: Record<string, unknown> };

export interface OrderRequest {
  items: { variantId: string; quantity: number }[];
  couponCode: string | null;
  shippingOptionId: string;
  address: CheckoutAddress;
  email: string | null;
  notes: string | null;
  slotId: string | null;
  paymentMethod: 'cod' | 'razorpay';
  language: string;
  saveAddress: boolean;
  expectedTotal: number | null;
}

export interface CheckoutPreview {
  totals: PricingResult;
  coupon: { code: string; status: string } | null;
  payment: { cod: boolean; codMaxOrderValue: number | null; online: boolean };
}

export interface RazorpayCheckoutOptions {
  keyId: string;
  orderId: string;
  amount: number;
  currency: 'INR';
  name: string;
  prefill: { name: string; contact: string; email: string };
}

export interface PlacedOrder {
  orderId: string;
  orderNumber: string;
  total: number;
  paymentMethod: 'cod' | 'razorpay';
  guestToken: string | null;
  razorpay?: RazorpayCheckoutOptions;
}

/**
 * Thin client for the checkout Edge Functions (create-order, verify-payment,
 * order-lookup). supabase-js adds the signed-in user's token automatically; guests
 * call with the public key only. Every price is decided on the server.
 */
@Injectable({ providedIn: 'root' })
export class CheckoutService {
  private readonly supabase = inject(SupabaseService);
  private readonly shop = inject(ShopConfigService);

  preview(req: Omit<OrderRequest, 'expectedTotal' | 'saveAddress'>): Promise<FnResult<CheckoutPreview>> {
    return this.call<CheckoutPreview>('create-order', { ...req, shop: this.slug(), preview: true });
  }

  createOrder(req: OrderRequest): Promise<FnResult<PlacedOrder>> {
    return this.call<PlacedOrder>('create-order', { ...req, shop: this.slug() });
  }

  verifyPayment(input: { orderId: string; razorpayOrderId: string; razorpayPaymentId: string; razorpaySignature: string }): Promise<FnResult<{ status: string; refundNeeded: boolean }>> {
    return this.call('verify-payment', input);
  }

  async lookupGuestOrder(orderId: string, token: string): Promise<FnResult<Order>> {
    const r = await this.call<{ order: OrderRow }>('order-lookup', { shop: this.slug(), orderId, token });
    return r.ok ? { ok: true, value: toOrder(r.value.order) } : r;
  }

  private slug(): string {
    return this.shop.config()?.slug ?? '';
  }

  private async call<T>(fn: string, body: Record<string, unknown>): Promise<FnResult<T>> {
    try {
      const { data, error } = await (await this.supabase.db()).functions.invoke(fn, { body });
      if (!error) return { ok: true, value: data as T };
      // FunctionsHttpError carries the Response: read our { error, … } body.
      const ctx = (error as { context?: unknown }).context;
      if (ctx && typeof (ctx as Response).json === 'function') {
        const payload = (await (ctx as Response).json().catch(() => null)) as Record<string, unknown> | null;
        const code = payload?.['error'];
        if (typeof code === 'string' && KNOWN.has(code as CheckoutError)) {
          return { ok: false, error: code as CheckoutError, details: payload ?? {} };
        }
        return { ok: false, error: 'UNKNOWN', details: payload ?? {} };
      }
      return { ok: false, error: 'NETWORK', details: {} };
    } catch {
      return { ok: false, error: 'NETWORK', details: {} };
    }
  }
}
