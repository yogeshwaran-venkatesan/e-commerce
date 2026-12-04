import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import { provideClientHydration, withEventReplay } from '@angular/platform-browser';
import { provideHttpClient, withFetch } from '@angular/common/http';
import { IMAGE_LOADER } from '@angular/common';
import { provideTranslateLoader, provideTranslateService } from '@ngx-translate/core';
import { routes } from './app.routes';
import { BundledTranslateLoader } from './core/i18n/bundled-translate-loader';
import { ShopConfigService } from './core/config/shop-config.service';
import { LanguageService } from './core/i18n/language.service';
import { AuthService } from './core/auth/auth.service';
import { angadiImageLoader } from './core/images/image-loader';
import { LayoutService } from './layouts/layout.service';
import { SeoService } from './core/seo/seo.service';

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
    { provide: IMAGE_LOADER, useValue: angadiImageLoader },
    // Boot order: resolve shop → pick language (which also applies the theme) and load the
    // shop's layout skin (lazy chunk, loaded before first render on server AND browser).
    // Auth restores the browser session in the background (guards await auth.ready).
    provideAppInitializer(() => {
      const shop = inject(ShopConfigService);
      const language = inject(LanguageService);
      const layout = inject(LayoutService);
      const auth = inject(AuthService);
      const seo = inject(SeoService);
      return shop
        .init()
        .then(() => Promise.all([language.init(), layout.init()]))
        .then(() => {
          seo.init(); // canonical + og:url per navigation, site-wide JSON-LD
          void auth.init();
        });
    }),
  ],
};
