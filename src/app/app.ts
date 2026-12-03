import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ShopConfigService } from './core/config/shop-config.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (shop.hasShop()) {
      <a href="#main" class="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-shop focus:bg-surface focus:px-4 focus:py-2">
        {{ 'common.skipToContent' | translate }}
      </a>
      <router-outlet />
    } @else {
      <main id="main" class="grid min-h-dvh place-items-center bg-white p-6 text-center text-neutral-800">
        <div class="max-w-md">
          <h1 class="text-2xl font-semibold">{{ 'common.shopNotFound.title' | translate }}</h1>
          <p class="mt-3 text-neutral-600">{{ 'common.shopNotFound.body' | translate }}</p>
        </div>
      </main>
    }
  `,
})
export class App {
  protected readonly shop = inject(ShopConfigService);
}
