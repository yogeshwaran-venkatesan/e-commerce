import { Injectable, inject } from '@angular/core';
import type { LocalizedText } from '../../../core/config/shop-config.model';
import { loadInvoice, type Invoice } from '../../../core/data/invoice';
import { AdminContext, type ApiResult } from './admin-context';

export type { Invoice } from '../../../core/data/invoice';

export type OrderStatus = 'pending_payment' | 'new' | 'packing' | 'shipped' | 'delivered' | 'cancelled' | 'refunded';
export const ORDER_STATUSES: OrderStatus[] = ['pending_payment', 'new', 'packing', 'shipped', 'delivered', 'cancelled', 'refunded'];

/** Next statuses an admin may set (mirrors admin_update_order_status in the database). */
export const NEXT_STATUSES: Record<OrderStatus, OrderStatus[]> = {
  pending_payment: ['cancelled'],
  new: ['packing', 'cancelled'],
  packing: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
  refunded: [],
};

export interface AdminOrderRow {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  paymentStatus: string;
  paymentMethod: 'razorpay' | 'cod';
  total: number;
  createdAt: string;
  customerName: string;
  refundDue: boolean;
}

export interface Tracking {
  courier?: string | null;
  number?: string | null;
  url?: string | null;
}

export interface AdminOrderDetail extends AdminOrderRow {
  subtotal: number;
  discount: number;
  shippingFee: number;
  couponCode: string | null;
  shippingOptionId: string;
  deliverySlot: { date?: string; start?: string; end?: string } | null;
  notes: string | null;
  address: Record<string, string>;
  contact: { email?: string | null; phone?: string | null; name?: string | null };
  tracking: Tracking | null;
  items: { name: LocalizedText; sku: string; options: Record<string, string>; unitPrice: number; quantity: number; lineTotal: number }[];
  history: { status: string; note: string | null; createdAt: string }[];
  /** Owner only (RLS: staff get none). */
  payment: { status: string; method: string | null; razorpayPaymentId: string | null; refundMethod: string | null; refundedAt: string | null } | null;
  invoiceId: string | null;
}

export interface DashboardData {
  isOwner: boolean;
  today: { orders: number; sales: number | null };
  last7: { date: string; orders: number; sales: number | null }[];
  statusCounts: Partial<Record<OrderStatus, number>>;
  refundsDue: number | null;
  lowStock: { variantId: string; productId: string; name: LocalizedText; sku: string; options: Record<string, string>; quantity: number; threshold: number }[];
}

/** Keeps only characters that are safe inside a PostgREST ilike filter. */
const searchTerm = (q: string) => q.replace(/[^A-Za-z0-9-]/g, '').slice(0, 30);

type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v : '');

function toRow(r: Row): AdminOrderRow {
  const addr = (r['shipping_address'] ?? {}) as Record<string, string>;
  const contact = (r['contact'] ?? {}) as Record<string, string>;
  return {
    id: str(r['id']),
    orderNumber: str(r['order_number']),
    status: r['status'] as OrderStatus,
    paymentStatus: str(r['payment_status']),
    paymentMethod: r['payment_method'] === 'cod' ? 'cod' : 'razorpay',
    total: Number(r['total'] ?? 0),
    createdAt: str(r['created_at']),
    customerName: addr['fullName'] || contact['name'] || contact['email'] || '',
    refundDue: r['refund_due'] === true,
  };
}

@Injectable({ providedIn: 'root' })
export class AdminOrdersService {
  private readonly ctx = inject(AdminContext);

  async dashboard(): Promise<ApiResult<DashboardData>> {
    const { data, error } = await (await this.ctx.db()).rpc('admin_dashboard', { p_shop_id: this.ctx.shopId() });
    return error ? { ok: false, error: AdminContext.errorCode(error) } : { ok: true, data: data as DashboardData };
  }

  async list(opts: { status: OrderStatus | 'all' | 'refund_due'; search: string; page: number; pageSize: number }): Promise<ApiResult<{ rows: AdminOrderRow[]; total: number }>> {
    let q = (await this.ctx.db())
      .from('orders')
      .select('id, order_number, status, payment_status, payment_method, total, created_at, shipping_address, contact, refund_due', { count: 'exact' })
      .eq('shop_id', this.ctx.shopId())
      .order('created_at', { ascending: false })
      .range(opts.page * opts.pageSize, opts.page * opts.pageSize + opts.pageSize - 1);
    if (opts.status === 'refund_due') q = q.eq('refund_due', true);
    else if (opts.status !== 'all') q = q.eq('status', opts.status);
    const term = searchTerm(opts.search);
    if (term) q = q.ilike('order_number', `%${term}%`);
    const { data, error, count } = await q;
    if (error) return { ok: false, error: AdminContext.errorCode(error) };
    return { ok: true, data: { rows: (data as Row[]).map(toRow), total: count ?? 0 } };
  }

  async get(id: string): Promise<ApiResult<AdminOrderDetail | null>> {
    const db = await this.ctx.db();
    const { data, error } = await db
      .from('orders')
      .select(
        'id, order_number, status, payment_status, payment_method, subtotal, discount, shipping_fee, total, coupon_code, shipping_option_id, delivery_slot, notes, shipping_address, contact, tracking, refund_due, created_at, order_items(name, sku, options, unit_price, quantity, line_total), order_status_history(status, note, created_at), payments(status, method, razorpay_payment_id, refund_method, refunded_at, created_at), invoices(id)',
      )
      .eq('shop_id', this.ctx.shopId())
      .eq('id', id)
      .maybeSingle();
    if (error) return { ok: false, error: AdminContext.errorCode(error) };
    if (!data) return { ok: true, data: null };
    const r = data as Row;
    const pays = ((r['payments'] ?? []) as Row[]).sort((a, b) => str(b['created_at']).localeCompare(str(a['created_at'])));
    const pay = pays.find((p) => p['status'] === 'captured' || p['status'] === 'refunded') ?? pays[0];
    const inv = r['invoices'] as Row | Row[] | null;
    const invoice = Array.isArray(inv) ? inv[0] : inv;
    return {
      ok: true,
      data: {
        ...toRow(r),
        subtotal: Number(r['subtotal']),
        discount: Number(r['discount']),
        shippingFee: Number(r['shipping_fee']),
        couponCode: (r['coupon_code'] as string | null) ?? null,
        shippingOptionId: str(r['shipping_option_id']),
        deliverySlot: (r['delivery_slot'] as AdminOrderDetail['deliverySlot']) ?? null,
        notes: (r['notes'] as string | null) ?? null,
        address: (r['shipping_address'] ?? {}) as Record<string, string>,
        contact: (r['contact'] ?? {}) as AdminOrderDetail['contact'],
        tracking: (r['tracking'] as Tracking | null) ?? null,
        items: ((r['order_items'] ?? []) as Row[]).map((i) => ({
          name: i['name'] as LocalizedText,
          sku: str(i['sku']),
          options: (i['options'] ?? {}) as Record<string, string>,
          unitPrice: Number(i['unit_price']),
          quantity: Number(i['quantity']),
          lineTotal: Number(i['line_total']),
        })),
        history: ((r['order_status_history'] ?? []) as Row[])
          .map((h) => ({ status: str(h['status']), note: (h['note'] as string | null) ?? null, createdAt: str(h['created_at']) }))
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
        payment: pay
          ? {
              status: str(pay['status']),
              method: (pay['method'] as string | null) ?? null,
              razorpayPaymentId: (pay['razorpay_payment_id'] as string | null) ?? null,
              refundMethod: (pay['refund_method'] as string | null) ?? null,
              refundedAt: (pay['refunded_at'] as string | null) ?? null,
            }
          : null,
        invoiceId: invoice ? str(invoice['id']) : null,
      },
    };
  }

  /** Status change (+ tracking when shipping) through the admin-order-status function, which notifies the customer. */
  setStatus(orderId: string, status: OrderStatus, note: string | null, tracking: Tracking | null): Promise<ApiResult<{ order: { id: string; status: string } }>> {
    return this.ctx.invoke('admin-order-status', { orderId, status, note, tracking: status === 'shipped' ? tracking : null });
  }

  /** Owner only. Manual or Razorpay refund, depending on the shop's plan. */
  refund(orderId: string, note: string | null): Promise<ApiResult<{ method: 'manual' | 'razorpay'; refundId: string | null }>> {
    return this.ctx.invoke('admin-refund', { orderId, note });
  }

  /** Issues (or returns the existing) invoice for an order. */
  async issueInvoice(orderId: string): Promise<ApiResult<string>> {
    const { data, error } = await (await this.ctx.db()).rpc('issue_invoice', { p_order_id: orderId });
    if (error) return { ok: false, error: AdminContext.errorCode(error) };
    return { ok: true, data: (data as { id: string }).id };
  }

  async invoiceForOrder(orderId: string): Promise<ApiResult<Invoice | null>> {
    try {
      return { ok: true, data: await loadInvoice(await this.ctx.db(), orderId) };
    } catch (e) {
      return { ok: false, error: AdminContext.errorCode(e as { message?: string; code?: string }) };
    }
  }
}
