import { Injectable, inject } from '@angular/core';
import type { LocalizedText } from '../../../core/config/shop-config.model';
import { AdminContext, type ApiResult } from './admin-context';

export type ReturnStatus = 'requested' | 'approved' | 'rejected' | 'received' | 'refunded';
export const RETURN_STATUSES: readonly ReturnStatus[] = ['requested', 'approved', 'received', 'refunded', 'rejected'];
export type ReturnFilter = ReturnStatus | 'all';

export interface AdminReturn {
  id: string;
  orderId: string;
  orderNumber: string;
  orderTotal: number;
  paymentMethod: 'razorpay' | 'cod';
  customerName: string;
  status: ReturnStatus;
  reason: string;
  customerNote: string | null;
  shopNote: string | null;
  refundAmount: number;
  restocked: boolean;
  refundMethod: 'razorpay' | 'manual' | null;
  refundedAt: string | null;
  createdAt: string;
  items: { orderItemId: string; quantity: number; name: LocalizedText | null; options: Record<string, string> }[];
}

/** What the shop can do next with a return (mirrors admin_update_return / record_return_refund). */
export function returnActions(status: ReturnStatus, refundAmount: number): { decide: boolean; receive: boolean; refund: boolean } {
  return {
    decide: status === 'requested',
    receive: status === 'approved',
    refund: (status === 'approved' || status === 'received') && refundAmount > 0,
  };
}

/** Error code → translation key for the returns screens. */
export function returnErrorKey(code: string): string {
  if (['INVALID_STATUS', 'NOT_REFUNDABLE', 'NO_ONLINE_PAYMENT', 'RAZORPAY_NOT_CONFIGURED', 'RAZORPAY_FAILED', 'INVALID_INPUT'].includes(code)) {
    return `adminPost.returns.errors.${code}`;
  }
  return ['FORBIDDEN', 'OWNER_ONLY', 'NETWORK', 'RATE_LIMITED', 'UNAUTHORIZED', 'NOT_FOUND'].includes(code) ? `admin.errors.${code}` : 'admin.errors.UNKNOWN';
}

type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const SELECT =
  'id, order_id, status, reason, customer_note, shop_note, refund_amount, restocked, refund_method, refunded_at, created_at, items, ' +
  'orders(order_number, total, payment_method, shipping_address, contact)';

/**
 * Return requests for the shop's admins (owner + staff; RLS return_requests_read). Changes go
 * through the admin-return Edge Function (approve / reject / received + restock), refunds through
 * admin-refund { returnId } (owner) — both re-check everything.
 */
@Injectable({ providedIn: 'root' })
export class AdminReturnsService {
  private readonly ctx = inject(AdminContext);

  async list(filter: ReturnFilter, page: number, pageSize: number): Promise<ApiResult<{ items: AdminReturn[]; total: number }>> {
    let q = (await this.ctx.db())
      .from('return_requests')
      .select(SELECT, { count: 'exact' })
      .eq('shop_id', this.ctx.shopId())
      .order('created_at', { ascending: false })
      .range(page * pageSize, page * pageSize + pageSize - 1);
    if (filter !== 'all') q = q.eq('status', filter);
    const { data, error, count } = await q;
    if (error) return { ok: false, error: AdminContext.errorCode(error) };
    return { ok: true, data: { items: await this.withItems(data as unknown as Row[]), total: count ?? 0 } };
  }

  async forOrder(orderId: string): Promise<ApiResult<AdminReturn[]>> {
    const { data, error } = await (await this.ctx.db())
      .from('return_requests')
      .select(SELECT)
      .eq('shop_id', this.ctx.shopId())
      .eq('order_id', orderId)
      .order('created_at', { ascending: false });
    if (error) return { ok: false, error: AdminContext.errorCode(error) };
    return { ok: true, data: await this.withItems(data as unknown as Row[]) };
  }

  update(
    returnId: string,
    change: { status: 'approved' | 'rejected' | 'received'; note: string | null; restock?: boolean; refundAmount?: number | null },
  ): Promise<ApiResult<{ returnRequest: { id: string; status: string } }>> {
    return this.ctx.invoke('admin-return', {
      returnId,
      status: change.status,
      note: change.note,
      restock: change.restock ?? false,
      ...(change.refundAmount !== undefined && change.refundAmount !== null ? { refundAmount: change.refundAmount } : {}),
    });
  }

  /** Owner only: Razorpay partial refund or "refunded by hand", depending on the plan and payment. */
  refund(returnId: string): Promise<ApiResult<{ method: 'manual' | 'razorpay'; refundId: string | null }>> {
    return this.ctx.invoke('admin-refund', { returnId });
  }

  /** Adds the item names (order_items) to the requests. */
  private async withItems(rows: Row[]): Promise<AdminReturn[]> {
    const ids = [...new Set(rows.flatMap((r) => ((r['items'] ?? []) as Row[]).map((i) => str(i['order_item_id']))).filter(Boolean))];
    const names = new Map<string, { name: LocalizedText; options: Record<string, string> }>();
    if (ids.length) {
      const { data } = await (await this.ctx.db()).from('order_items').select('id, name, options').in('id', ids);
      for (const i of (data ?? []) as Row[]) names.set(str(i['id']), { name: i['name'] as LocalizedText, options: (i['options'] ?? {}) as Record<string, string> });
    }
    return rows.map((r) => {
      const o = (Array.isArray(r['orders']) ? (r['orders'] as Row[])[0] : (r['orders'] as Row | null)) ?? {};
      const addr = (o['shipping_address'] ?? {}) as Record<string, string>;
      const contact = (o['contact'] ?? {}) as Record<string, string>;
      return {
        id: str(r['id']),
        orderId: str(r['order_id']),
        orderNumber: str(o['order_number']),
        orderTotal: Number(o['total'] ?? 0),
        paymentMethod: o['payment_method'] === 'cod' ? 'cod' : 'razorpay',
        customerName: addr['fullName'] || contact['name'] || contact['email'] || '',
        status: r['status'] as ReturnStatus,
        reason: str(r['reason']),
        customerNote: (r['customer_note'] as string | null) ?? null,
        shopNote: (r['shop_note'] as string | null) ?? null,
        refundAmount: Number(r['refund_amount'] ?? 0),
        restocked: r['restocked'] === true,
        refundMethod: (r['refund_method'] as 'razorpay' | 'manual' | null) ?? null,
        refundedAt: (r['refunded_at'] as string | null) ?? null,
        createdAt: str(r['created_at']),
        items: ((r['items'] ?? []) as Row[]).map((i) => {
          const id = str(i['order_item_id']);
          const found = names.get(id);
          return { orderItemId: id, quantity: Number(i['quantity'] ?? 0), name: found?.name ?? null, options: found?.options ?? {} };
        }),
      };
    });
  }
}
