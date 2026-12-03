import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideSearchX } from '@lucide/angular';

/** "Product not found" block (the page also answers HTTP 404 during SSR). */
@Component({
  selector: 'app-product-not-found',
  imports: [RouterLink, TranslatePipe, LucideSearchX],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto flex max-w-md flex-col items-center px-4 py-20 text-center">
      <span class="grid size-14 place-items-center rounded-full bg-canvas text-muted"><svg lucideSearchX [size]="26"></svg></span>
      <h1 class="mt-4 font-heading text-2xl font-semibold text-ink">{{ 'storefront.product.notFoundTitle' | translate }}</h1>
      <p class="mt-2 text-muted">{{ 'storefront.product.notFoundBody' | translate }}</p>
      <a routerLink="/products" class="mt-6 inline-flex h-11 items-center rounded-btn bg-primary px-5 text-sm font-semibold text-primary-contrast hover:opacity-90">
        {{ 'storefront.product.backToProducts' | translate }}
      </a>
    </div>
  `,
})
export class ProductNotFoundComponent {}
