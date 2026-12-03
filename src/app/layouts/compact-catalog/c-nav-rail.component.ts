import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideFlame, LucideHouse, LucideLayoutGrid, LucideShoppingCart, LucideSparkles, LucideStar, LucideUserRound } from '@lucide/angular';
import { CartStore } from '../../core/stores/cart.store';
import { TenantConfigService } from '../../core/tenant/tenant-config.service';
import { AccountPromptStore } from '../shared/account-prompt.component';

/**
 * Layout C slim icon-only navigation rail (prototype C, home): w-14, darker forest
 * green, sticky under the header. Every icon has an accessible name and a hover /
 * focus tooltip; links show an active state.
 */
@Component({
  selector: 'app-c-nav-rail',
  imports: [RouterLink, RouterLinkActive, TranslatePipe, LucideHouse, LucideLayoutGrid, LucideSparkles, LucideFlame, LucideStar, LucideShoppingCart, LucideUserRound],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // The host stretches to the page height (green column); the nav inside stays sticky.
  host: { class: 'w-14 shrink-0 self-stretch bg-primary print:hidden' },
  template: `
    <nav class="sticky top-[100px] h-[calc(100dvh-100px)] w-14" [attr.aria-label]="'skinC.quickNav' | translate">
      <div class="flex h-full flex-col items-center gap-1.5 bg-ink/25 py-3 text-primary-contrast">
        <a routerLink="/" routerLinkActive="bg-primary-contrast/15 text-primary-contrast" [routerLinkActiveOptions]="{ exact: true }" class="group relative grid size-10 place-items-center rounded-btn text-primary-contrast/75 transition-colors hover:bg-primary-contrast/10 hover:text-primary-contrast" [attr.aria-label]="'storefront.nav.home' | translate">
          <svg lucideHouse [size]="19"></svg>
          <span class="tip">{{ 'storefront.nav.home' | translate }}</span>
        </a>
        <a routerLink="/products" class="group relative grid size-10 place-items-center rounded-btn text-primary-contrast/75 transition-colors hover:bg-primary-contrast/10 hover:text-primary-contrast" [attr.aria-label]="'storefront.nav.allProducts' | translate">
          <svg lucideLayoutGrid [size]="19"></svg>
          <span class="tip">{{ 'storefront.nav.allProducts' | translate }}</span>
        </a>
        <a routerLink="/products" [queryParams]="{ sort: 'newest' }" class="group relative grid size-10 place-items-center rounded-btn text-primary-contrast/75 transition-colors hover:bg-primary-contrast/10 hover:text-primary-contrast" [attr.aria-label]="'storefront.home.newArrivals' | translate">
          <svg lucideSparkles [size]="19"></svg>
          <span class="tip">{{ 'storefront.home.newArrivals' | translate }}</span>
        </a>
        <a routerLink="/products" [queryParams]="{ sort: 'popular' }" class="group relative grid size-10 place-items-center rounded-btn text-primary-contrast/75 transition-colors hover:bg-primary-contrast/10 hover:text-primary-contrast" [attr.aria-label]="'storefront.sort.popular' | translate">
          <svg lucideFlame [size]="19"></svg>
          <span class="tip">{{ 'storefront.sort.popular' | translate }}</span>
        </a>
        @if (reviewsOn()) {
          <a routerLink="/products" [queryParams]="{ sort: 'rating' }" class="group relative grid size-10 place-items-center rounded-btn text-primary-contrast/75 transition-colors hover:bg-primary-contrast/10 hover:text-primary-contrast" [attr.aria-label]="'storefront.sort.rating' | translate">
            <svg lucideStar [size]="19"></svg>
            <span class="tip">{{ 'storefront.sort.rating' | translate }}</span>
          </a>
        }
        <span class="my-1 h-px w-6 bg-primary-contrast/20" aria-hidden="true"></span>
        <button type="button" class="group relative grid size-10 place-items-center rounded-btn text-primary-contrast/75 transition-colors hover:bg-primary-contrast/10 hover:text-primary-contrast" [attr.aria-label]="'storefront.cart.open' | translate: { count: cart.count() }" (click)="cart.openDrawer()">
          <svg lucideShoppingCart [size]="19"></svg>
          @if (cart.count() > 0) {
            <span class="absolute right-0.5 top-0.5 grid min-w-4 place-items-center rounded-full bg-accent px-0.5 text-[9px] font-bold leading-4 text-accent-contrast tabular-nums">{{ cart.count() > 99 ? '99+' : cart.count() }}</span>
          }
          <span class="tip">{{ 'storefront.cart.title' | translate }}</span>
        </button>
        <button type="button" class="group relative grid size-10 place-items-center rounded-btn text-primary-contrast/75 transition-colors hover:bg-primary-contrast/10 hover:text-primary-contrast" [attr.aria-label]="'storefront.account.open' | translate" (click)="account.open('account')">
          <svg lucideUserRound [size]="19"></svg>
          <span class="tip">{{ 'storefront.account.open' | translate }}</span>
        </button>
      </div>
    </nav>
  `,
  styles: `
    .tip {
      pointer-events: none;
      position: absolute;
      left: calc(100% + 0.5rem);
      top: 50%;
      z-index: 30;
      translate: -4px -50%;
      white-space: nowrap;
      border-radius: var(--radius-button);
      background: var(--text);
      color: var(--surface);
      padding: 0.25rem 0.5rem;
      font-size: 0.75rem;
      opacity: 0;
      transition: opacity 0.15s ease, translate 0.15s ease;
    }
    .group:hover .tip,
    .group:focus-visible .tip {
      opacity: 1;
      translate: 0 -50%;
    }
  `,
})
export class CNavRailComponent {
  protected readonly cart = inject(CartStore);
  protected readonly account = inject(AccountPromptStore);
  private readonly tenant = inject(TenantConfigService);
  protected readonly reviewsOn = computed(() => this.tenant.features()?.enable_reviews ?? false);
}
