import { Injectable, inject } from '@angular/core';
import { ShopConfigService } from '../config/shop-config.service';
import { SupabaseService } from '../supabase/supabase.service';
import type { ReturnReason, ReturnStatus } from './post-purchase';

/** Error codes from the customer-order Edge Function (+ NETWORK / UNKNOWN). */
export type PostPurchaseError =
  | 'INVALID_INPUT'
  | 'UNAUTHORIZED'
  | 'NOT_FOUND'
  | 'NOT_CANCELLABLE'
  | 'RETURNS_NOT_ACCEPTED'
  | 'NOT_DELIVERED'
  | 'RETURN_WINDOW_CLOSED'
  | 'RETURN_ALREADY_OPEN'
  | 'RATE_LIMITED'
  | 'NETWORK'
  | 'UNKNOWN';

const KNOWN = new Set<PostPurchaseError>([
  'INVALID_INPUT',
  'UNAUTHORIZED',
  'NOT_FOUND',
  'NOT_CANCELLABLE',
  'RETURNS_NOT_ACCEPTED',
  'NOT_DELIVERED',
  'RETURN_WINDOW_CLOSED',
  'RETURN_ALREADY_OPEN',
  'RATE_LIMITED',
]);

export type PostPurchaseResult<T> = { ok: true; value: T } | { ok: false; error: PostPurchaseError };

/** One of the customer's return requests for an order (RLS: own requests only). */
export interface MyReturnRequest {
  id: string;
  status: ReturnStatus;
  reason: ReturnReason;
  customerNote: string | null;
  shopNote: string | null;
  refundAmount: number;
  items: { orderItemId: string; quantity: number }[];
  createdAt: string;
  refundedAt: string | null;
}

type ReturnRow = {
  id: string;
  status: ReturnStatus;
  reason: ReturnReason;
  customer_note: string | null;
  shop_note: string | null;
  refund_amount: number;
  items: { order_item_id: string; quantity: number }[] | null;
  created_at: string;
  refunded_at: string | null;
};

/**
 * Cancel and return requests by the signed-in customer (Edge Function customer-order, which runs
 * the database functions as the caller: ownership, status and the return window are checked there),
 * and the customer's own return requests (read through RLS).
 */
@Injectable({ providedIn: 'root' })
export class PostPurchaseService {
  private readonly supabase = inject(SupabaseService);
  private readonly shop = inject(ShopConfigService);

  cancelOrder(orderId: string, reason: string | null): Promise<PostPurchaseResult<{ status: string; refundDue: boolean }>> {
    return this.call<{ order: { status: string; refundDue: boolean } }>('customer-order', { action: 'cancel', orderId, reason }).then((r) =>
      r.ok ? { ok: true, value: { status: r.value.order.status, refundDue: !!r.value.order.refundDue } } : r,
    );
  }

  requestReturn(input: {
    orderId: string;
    reason: ReturnReason;
    note: string | null;
    items: { orderItemId: string; quantity: number }[];
  }): Promise<PostPurchaseResult<{ id: string; status: string; refundAmount: number }>> {
    return this.call<{ returnRequest: { id: string; status: string; refundAmount: number } }>('customer-order', { action: 'requestReturn', ...input }).then((r) =>
      r.ok ? { ok: true, value: r.value.returnRequest } : r,
    );
  }

  async myReturns(customerId: string, orderId: string): Promise<MyReturnRequest[]> {
    const { data, error } = await (await this.supabase.db())
      .from('return_requests')
      .select('id, status, reason, customer_note, shop_note, refund_amount, items, created_at, refunded_at')
      .eq('shop_id', this.shop.requireShopId())
      .eq('customer_id', customerId)
      .eq('order_id', orderId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data as ReturnRow[]).map((r) => ({
      id: r.id,
      status: r.status,
      reason: r.reason,
      customerNote: r.customer_note,
      shopNote: r.shop_note,
      refundAmount: r.refund_amount,
      items: (r.items ?? []).map((i) => ({ orderItemId: i.order_item_id, quantity: Number(i.quantity) })),
      createdAt: r.created_at,
      refundedAt: r.refunded_at,
    }));
  }

  private async call<T>(fn: string, body: Record<string, unknown>): Promise<PostPurchaseResult<T>> {
    try {
      const { data, error } = await (await this.supabase.db()).functions.invoke(fn, { body });
      if (!error) return { ok: true, value: data as T };
      const ctx = (error as { context?: unknown }).context;
      if (ctx && typeof (ctx as Response).json === 'function') {
        const payload = (await (ctx as Response).json().catch(() => null)) as Record<string, unknown> | null;
        const code = payload?.['error'];
        return { ok: false, error: typeof code === 'string' && KNOWN.has(code as PostPurchaseError) ? (code as PostPurchaseError) : 'UNKNOWN' };
      }
      return { ok: false, error: 'NETWORK' };
    } catch {
      return { ok: false, error: 'NETWORK' };
    }
  }
}
