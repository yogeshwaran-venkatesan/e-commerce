import { Injectable, computed, inject, signal } from '@angular/core';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AuthService } from '../../../core/auth/auth.service';
import { RUNTIME_CONFIG } from '../../../core/config/runtime-config';
import { ShopConfigService } from '../../../core/config/shop-config.service';
import { SupabaseService } from '../../../core/supabase/supabase.service';

/** The shop's plan and what it uses (admin_plan_usage). Limits are set by the platform only. */
export interface PlanUsage {
  maxProducts: number;
  maxPhotos: number;
  refundMode: 'manual' | 'razorpay';
  products: number;
  photos: number;
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string; issues?: string[] };

/**
 * Shared state for every admin page: the shop, the caller's role, the plan usage, and
 * helpers to call the database and the admin Edge Functions with stable error codes.
 * Security note: role checks here only shape the UI — RLS and the Edge Functions enforce them.
 */
@Injectable({ providedIn: 'root' })
export class AdminContext {
  private readonly supabase = inject(SupabaseService);
  private readonly auth = inject(AuthService);
  private readonly shop = inject(ShopConfigService);
  private readonly runtime = inject(RUNTIME_CONFIG);

  readonly shopId = computed(() => this.shop.shopId());
  readonly role = this.auth.adminRole;
  readonly isOwner = this.auth.isOwner;
  readonly platformContact = this.runtime.platformContact ?? { whatsapp: '', email: '' };

  private readonly _plan = signal<PlanUsage | null>(null);
  readonly plan = this._plan.asReadonly();
  readonly productsLeft = computed(() => {
    const p = this._plan();
    return p ? Math.max(0, p.maxProducts - p.products) : null;
  });
  readonly photosLeft = computed(() => {
    const p = this._plan();
    return p ? Math.max(0, p.maxPhotos - p.photos) : null;
  });

  db(): Promise<SupabaseClient> {
    return this.supabase.db();
  }

  /** Reloads the plan usage (call after adding/removing products or photos). */
  async refreshPlan(): Promise<void> {
    const shopId = this.shopId();
    if (!shopId) return;
    const { data, error } = await (await this.db()).rpc('admin_plan_usage', { p_shop_id: shopId });
    if (!error && data) this._plan.set(data as PlanUsage);
  }

  /** Calls an admin Edge Function; errors come back as their stable code (e.g. OWNER_ONLY). */
  async invoke<T>(fn: string, body: Record<string, unknown>): Promise<ApiResult<T>> {
    try {
      const { data, error } = await (await this.db()).functions.invoke(fn, { body });
      if (error) {
        const ctx = (error as { context?: Response }).context;
        let parsed: { error?: string; issues?: string[] } | null = null;
        if (ctx && typeof ctx.json === 'function') parsed = await ctx.clone().json().catch(() => null);
        return { ok: false, error: parsed?.error ?? 'NETWORK', issues: parsed?.issues };
      }
      return { ok: true, data: data as T };
    } catch {
      return { ok: false, error: 'NETWORK' };
    }
  }

  /** Maps a PostgREST/RPC error to a stable code the pages translate (admin.errors.<CODE>). */
  static errorCode(error: { message?: string; code?: string } | null | undefined): string {
    const m = error?.message ?? '';
    const known = /(PLAN_LIMIT_PRODUCTS|PLAN_LIMIT_PHOTOS|SLUG_TAKEN|BARCODE_TAKEN|BILLING_CODE_TAKEN|PACK_SIZE_REQUIRED|SKU_TAKEN|NO_VARIANTS|INVALID_INPUT|NOT_INVOICEABLE|NOT_REFUNDABLE)/.exec(m);
    if (known) return known[1];
    if (error?.code === '42501' || /permission|row-level|not allowed/i.test(m)) return 'FORBIDDEN';
    if (error?.code === '23505') return 'DUPLICATE';
    if (/fetch|network/i.test(m)) return 'NETWORK';
    return 'UNKNOWN';
  }
}
