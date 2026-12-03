import { mergeApplicationConfig, ApplicationConfig } from '@angular/core';
import { provideServerRendering, withRoutes } from '@angular/ssr';
import { appConfig } from './app.config';
import { serverRoutes } from './app.routes.server';
import { SHOP_CONFIG_SOURCE } from './core/config/shop-config-source';
import { FileShopConfigSource } from '../shops';

const serverConfig: ApplicationConfig = {
  providers: [
    provideServerRendering(withRoutes(serverRoutes)),
    // Server-only: the browser receives the resolved config via TransferState.
    { provide: SHOP_CONFIG_SOURCE, useClass: FileShopConfigSource },
  ],
};

export const config = mergeApplicationConfig(appConfig, serverConfig);
