import { InjectionToken, PLATFORM_ID, REQUEST_CONTEXT, TransferState, inject, makeStateKey } from '@angular/core';
import { isPlatformServer } from '@angular/common';
import type { TenancyMode } from './shop-resolver';

/**
 * Per-request runtime config. Built by server.ts from env vars + the resolved
 * shop, handed to Angular via REQUEST_CONTEXT, and transferred to the browser
 * through TransferState. Contains ONLY values that are safe to expose publicly
 * (the Supabase anon key is public by design; RLS protects the data).
 */
export interface RuntimeConfig {
  /** Resolved shop slug, or null when no shop matched this request. */
  shopSlug: string | null;
  tenancyMode: TenancyMode;
  /** Where shop configs are loaded from on the server: bundled JSON files or the `shops` table. */
  configSource: 'file' | 'database';
  supabaseUrl: string;
  supabaseAnonKey: string;
  /** Show the floating Demo Layout Switcher (showcase deployments only — ANGADI_DEMO_SWITCHER=true). */
  demoSwitcher: boolean;
  /**
   * The platform operator's contact, shown in the admin panel when a shop reaches its plan
   * limits ("contact us to upgrade"). From ANGADI_PLATFORM_WHATSAPP / ANGADI_PLATFORM_EMAIL; empty = hidden.
   */
  platformContact: { whatsapp: string; email: string };
  /**
   * Public origin of this request's shop host (https://shop.example.com), for canonical URLs,
   * og:url and JSON-LD. '' when unknown (the SEO tags that need it are then left out).
   */
  publicOrigin?: string;
  /** Demo override only: the ?shop= slug that keeps links on this shop (null for real shops). */
  shopParam?: string | null;
}

const RUNTIME_CONFIG_KEY = makeStateKey<RuntimeConfig>('angadi.runtime');

const EMPTY: RuntimeConfig = { shopSlug: null, tenancyMode: 'separate', configSource: 'file', supabaseUrl: '', supabaseAnonKey: '', demoSwitcher: false, platformContact: { whatsapp: '', email: '' } };

export const RUNTIME_CONFIG = new InjectionToken<RuntimeConfig>('RUNTIME_CONFIG', {
  providedIn: 'root',
  factory: () => {
    const state = inject(TransferState);
    if (isPlatformServer(inject(PLATFORM_ID))) {
      const ctx = inject(REQUEST_CONTEXT, { optional: true }) as { runtimeConfig?: RuntimeConfig } | null;
      const cfg = ctx?.runtimeConfig ?? EMPTY;
      state.set(RUNTIME_CONFIG_KEY, cfg);
      return cfg;
    }
    return state.get(RUNTIME_CONFIG_KEY, EMPTY);
  },
});
