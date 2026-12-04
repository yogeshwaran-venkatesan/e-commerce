import { Injectable, inject } from '@angular/core';
import { ShopConfigService } from '../config/shop-config.service';
import { SupabaseService } from '../supabase/supabase.service';

export type StockAlertResult = { ok: true } | { ok: false; error: 'NOT_ALLOWED' | 'FAILED' };

/**
 * "Tell me when it's back" for signed-in customers (table stock_alerts; RLS: own rows only, the
 * variant must be active, max 50 open alerts). The shop's admin panel sends due alerts (WhatsApp +
 * e-mail) through the stock-alerts Edge Function when stock comes back.
 */
@Injectable({ providedIn: 'root' })
export class StockAlertService {
  private readonly supabase = inject(SupabaseService);
  private readonly shop = inject(ShopConfigService);

  /** True when the customer has an alert for this variant that has not been sent yet. */
  async hasOpenAlert(customerId: string, variantId: string): Promise<boolean> {
    const { data, error } = await (await this.supabase.db())
      .from('stock_alerts')
      .select('id')
      .eq('shop_id', this.shop.requireShopId())
      .eq('customer_id', customerId)
      .eq('variant_id', variantId)
      .is('notified_at', null)
      .maybeSingle();
    if (error) throw error;
    return !!data;
  }

  async subscribe(customerId: string, variantId: string): Promise<StockAlertResult> {
    const db = await this.supabase.db();
    const shopId = this.shop.requireShopId();
    // One row per variant + customer: an alert that was already sent is replaced by a new one.
    await db.from('stock_alerts').delete().eq('shop_id', shopId).eq('customer_id', customerId).eq('variant_id', variantId).not('notified_at', 'is', null);
    const { error } = await db.from('stock_alerts').insert({ shop_id: shopId, customer_id: customerId, variant_id: variantId });
    if (!error || error.code === '23505') return { ok: true };
    return { ok: false, error: error.code === '42501' ? 'NOT_ALLOWED' : 'FAILED' };
  }

  async unsubscribe(customerId: string, variantId: string): Promise<StockAlertResult> {
    const { error } = await (await this.supabase.db())
      .from('stock_alerts')
      .delete()
      .eq('shop_id', this.shop.requireShopId())
      .eq('customer_id', customerId)
      .eq('variant_id', variantId);
    return error ? { ok: false, error: 'FAILED' } : { ok: true };
  }
}
