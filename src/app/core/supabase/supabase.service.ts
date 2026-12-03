import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import type { SupabaseClient } from '@supabase/supabase-js';
import { RUNTIME_CONFIG } from '../config/runtime-config';

/**
 * The ONLY place a Supabase client is created. All data access goes through
 * feature services (products, cart, orders, …) that use this client — never
 * directly from components — so the future Ionic app can reuse the services.
 *
 * Uses the public anon key only. Row Level Security in the database is what
 * actually protects data; the service-role key never reaches this code.
 *
 * In SSR every request gets its own injector, so the server-side client is
 * per-request and never persists or shares a user session.
 */
@Injectable({ providedIn: 'root' })
export class SupabaseService {
  private readonly runtime = inject(RUNTIME_CONFIG);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private loading: Promise<SupabaseClient> | null = null;

  get isConfigured(): boolean {
    return Boolean(this.runtime.supabaseUrl && this.runtime.supabaseAnonKey);
  }

  /**
   * The Supabase client, created on first use. `@supabase/supabase-js` is loaded with a
   * dynamic import so it is NOT part of the initial bundle: the first page renders from
   * SSR data (TransferState) and the library downloads in parallel, off the critical path.
   */
  db(): Promise<SupabaseClient> {
    if (!this.isConfigured) {
      return Promise.reject(new Error('Supabase is not configured: set SUPABASE_URL and SUPABASE_ANON_KEY (see .env.example)'));
    }
    this.loading ??= import('@supabase/supabase-js').then(({ createClient }) =>
      createClient(this.runtime.supabaseUrl, this.runtime.supabaseAnonKey, {
        auth: {
          persistSession: this.isBrowser,
          autoRefreshToken: this.isBrowser,
          detectSessionInUrl: this.isBrowser,
          // Separate session per shop, so shared-mode demos on one domain never mix logins.
          storageKey: `angadi-auth-${this.runtime.shopSlug ?? 'none'}`,
        },
      }),
    );
    return this.loading;
  }

  /** The current shop slug; every shop-scoped query must filter by the shop (see PROJECT_GUIDE.md §7). */
  get shopSlug(): string | null {
    return this.runtime.shopSlug;
  }
}
