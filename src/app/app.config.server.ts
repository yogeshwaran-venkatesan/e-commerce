import { mergeApplicationConfig, ApplicationConfig, CSP_NONCE, REQUEST_CONTEXT, inject } from '@angular/core';
import { provideServerRendering, withRoutes } from '@angular/ssr';
import { appConfig } from './app.config';
import { serverRoutes } from './app.routes.server';
import { RUNTIME_CONFIG } from './core/config/runtime-config';
import { SHOP_CONFIG_SOURCE } from './core/config/shop-config-source';
import { SupabaseShopConfigSource } from './core/config/supabase-rest';
import { FileShopConfigSource } from '../shops';

const serverConfig: ApplicationConfig = {
  providers: [
    provideServerRendering(withRoutes(serverRoutes)),
    // Per-request CSP nonce from server.ts (Angular adds it to the inline scripts it generates).
    {
      provide: CSP_NONCE,
      useFactory: () => (inject(REQUEST_CONTEXT, { optional: true }) as { cspNonce?: string } | null)?.cspNonce ?? null,
    },
    // Server-only: the browser receives the resolved shop via TransferState.
    {
      provide: SHOP_CONFIG_SOURCE,
      useFactory: () => {
        const rt = inject(RUNTIME_CONFIG);
        return rt.configSource === 'database'
          ? new SupabaseShopConfigSource(rt.supabaseUrl, rt.supabaseAnonKey)
          : new FileShopConfigSource();
      },
    },
  ],
};

export const config = mergeApplicationConfig(appConfig, serverConfig);
