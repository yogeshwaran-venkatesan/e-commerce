import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import { provideClientHydration, withEventReplay } from '@angular/platform-browser';
import { provideHttpClient, withFetch } from '@angular/common/http';
import { provideTranslateLoader, provideTranslateService } from '@ngx-translate/core';
import { routes } from './app.routes';
import { BundledTranslateLoader } from './core/i18n/bundled-translate-loader';
import { ShopConfigService } from './core/config/shop-config.service';
import { LanguageService } from './core/i18n/language.service';
import { AuthService } from './core/auth/auth.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding(), withInMemoryScrolling({ scrollPositionRestoration: 'enabled' })),
    provideClientHydration(withEventReplay()),
    provideHttpClient(withFetch()),
    provideTranslateService({
      loader: provideTranslateLoader(BundledTranslateLoader),
      fallbackLang: 'en',
    }),
    // Boot order: resolve shop → pick language (which also applies the theme).
    // Auth restores the browser session in the background (guards await auth.ready).
    provideAppInitializer(() => {
      const shop = inject(ShopConfigService);
      const language = inject(LanguageService);
      const auth = inject(AuthService);
      return shop
        .init()
        .then(() => language.init())
        .then(() => {
          void auth.init();
        });
    }),
  ],
};
