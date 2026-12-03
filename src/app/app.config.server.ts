import { mergeApplicationConfig, ApplicationConfig, inject } from '@angular/core';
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
