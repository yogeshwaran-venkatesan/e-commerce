import { Injectable, inject } from '@angular/core';
import { ShopConfigService } from '../config/shop-config.service';
import { SupabaseService } from '../supabase/supabase.service';
import type { Order, OrderSummary } from '../models/commerce';
import type { Page } from '../models/catalog';
import { toOrder, toOrderSummary, type OrderRow } from './mappers';

const ORDER_SELECT =
  'id, order_number, status, payment_status, payment_method, subtotal, discount, shipping_fee, total, coupon_code, shipping_option_id, ' +
  'shipping_address, delivery_slot, tracking, created_at, ' +
  'order_items(product_id, variant_id, name, sku, options, unit_price, quantity, line_total), ' +
  'order_status_history(status, note, created_at)';

/**
 * The signed-in customer's orders (read-only — orders are created by the checkout
 * Edge Function in Batch 3, never by the browser). RLS returns only the caller's own.
 */
@Injectable({ providedIn: 'root' })
export class OrderService {
  private readonly supabase = inject(SupabaseService);
  private readonly shop = inject(ShopConfigService);

  async listMyOrders(page = 1, pageSize = 10): Promise<Page<OrderSummary>> {
    const size = Math.min(Math.max(pageSize, 1), 50);
    const p = Math.max(page, 1);
    const from = (p - 1) * size;
    const { data, error, count } = await (await this.supabase.db())
      .from('orders')
      .select('id, order_number, status, payment_status, subtotal, discount, shipping_fee, total, coupon_code, shipping_option_id, shipping_address, tracking, created_at, order_items(quantity)', {
        count: 'exact',
      })
      .eq('shop_id', this.shop.requireShopId())
      .order('created_at', { ascending: false })
      .range(from, from + size - 1);
    if (error) throw error;
    const total = count ?? 0;
    return {
      items: (data as unknown as OrderRow[]).map(toOrderSummary),
      total,
      page: p,
      pageSize: size,
      pageCount: Math.ceil(total / size),
    };
  }

  async getMyOrder(id: string): Promise<Order | null> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    const { data, error } = await (await this.supabase.db())
      .from('orders')
      .select(ORDER_SELECT)
      .eq('shop_id', this.shop.requireShopId())
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return data ? toOrder(data as unknown as OrderRow) : null;
  }
}
