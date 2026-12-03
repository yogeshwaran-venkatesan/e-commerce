import { Injectable, inject } from '@angular/core';
import { ShopConfigService } from '../config/shop-config.service';
import { SupabaseService } from '../supabase/supabase.service';
import type { CheckoutAddress } from '../stores/checkout-rules';

export interface SavedAddress extends CheckoutAddress {
  id: string;
  isDefault: boolean;
}

interface AddressRow {
  id: string;
  full_name: string;
  phone: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  city: string;
  state: string;
  pincode: string;
  is_default: boolean;
}

const COLUMNS = 'id, full_name, phone, line1, line2, landmark, city, state, pincode, is_default';

const toSaved = (r: AddressRow): SavedAddress => ({
  id: r.id,
  fullName: r.full_name,
  phone: r.phone,
  line1: r.line1,
  line2: r.line2 ?? '',
  landmark: r.landmark ?? '',
  city: r.city,
  state: r.state,
  pincode: r.pincode,
  isDefault: r.is_default,
});

/**
 * The signed-in customer's saved delivery addresses (RLS: own rows only).
 * New addresses are saved by create-order when the shopper ticks "Save this address".
 */
@Injectable({ providedIn: 'root' })
export class AddressService {
  private readonly supabase = inject(SupabaseService);
  private readonly shop = inject(ShopConfigService);

  async list(): Promise<SavedAddress[]> {
    const { data, error } = await (await this.supabase.db())
      .from('addresses')
      .select(COLUMNS)
      .eq('shop_id', this.shop.requireShopId())
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(20);
    if (error) throw error;
    return (data as AddressRow[]).map(toSaved);
  }

  async remove(id: string): Promise<void> {
    const { error } = await (await this.supabase.db()).from('addresses').delete().eq('id', id);
    if (error) throw error;
  }

  async makeDefault(id: string): Promise<void> {
    const db = await this.supabase.db();
    const shopId = this.shop.requireShopId();
    const { error: e1 } = await db.from('addresses').update({ is_default: false }).eq('shop_id', shopId).neq('id', id);
    if (e1) throw e1;
    const { error: e2 } = await db.from('addresses').update({ is_default: true }).eq('id', id);
    if (e2) throw e2;
  }
}
