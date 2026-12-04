import { Injectable, inject } from '@angular/core';
import { ShopConfigService } from '../config/shop-config.service';
import { SupabaseService } from '../supabase/supabase.service';

const SLUG = /^[a-z0-9][a-z0-9-]{0,98}[a-z0-9]$/;

/**
 * The signed-in customer's saved products (`wishlists` table; RLS: own rows only, and
 * only select / insert / delete are granted). Rows hold product ids; the storefront works
 * with slugs, so this service translates. Products that are no longer active drop out
 * (RLS hides them from the embed).
 */
@Injectable({ providedIn: 'root' })
export class WishlistService {
  private readonly supabase = inject(SupabaseService);
  private readonly shop = inject(ShopConfigService);

  /** Saved product slugs, newest first. */
  async list(customerId: string): Promise<string[]> {
    const { data, error } = await (await this.supabase.db())
      .from('wishlists')
      .select('created_at, products(slug)')
      .eq('shop_id', this.shop.requireShopId())
      .eq('customer_id', customerId)
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) throw error;
    return (data as unknown as Array<{ products: { slug: string } | { slug: string }[] | null }>)
      .map((r) => (Array.isArray(r.products) ? r.products[0]?.slug : r.products?.slug))
      .filter((s): s is string => typeof s === 'string');
  }

  /** Saves the given products (already-saved ones are ignored). */
  async add(customerId: string, slugs: readonly string[]): Promise<void> {
    const shopId = this.shop.requireShopId();
    const ids = await this.productIds(slugs);
    if (!ids.length) return;
    const { error } = await (await this.supabase.db())
      .from('wishlists')
      .upsert(
        ids.map((productId) => ({ shop_id: shopId, customer_id: customerId, product_id: productId })),
        { onConflict: 'customer_id,product_id', ignoreDuplicates: true },
      );
    if (error) throw error;
  }

  async remove(customerId: string, slug: string): Promise<void> {
    const ids = await this.productIds([slug]);
    if (!ids.length) return;
    const { error } = await (await this.supabase.db())
      .from('wishlists')
      .delete()
      .eq('shop_id', this.shop.requireShopId())
      .eq('customer_id', customerId)
      .in('product_id', ids);
    if (error) throw error;
  }

  private async productIds(slugs: readonly string[]): Promise<string[]> {
    const clean = [...new Set(slugs)].filter((s) => SLUG.test(s)).slice(0, 100);
    if (!clean.length) return [];
    const { data, error } = await (await this.supabase.db())
      .from('products')
      .select('id')
      .eq('shop_id', this.shop.requireShopId())
      .in('slug', clean);
    if (error) throw error;
    return (data as Array<{ id: string }>).map((r) => r.id);
  }
}
