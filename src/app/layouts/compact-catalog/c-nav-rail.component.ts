import {
  ChangeDetectionStrategy,
  Component,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import {
  LucideFlame,
  LucideHeart,
  LucideHouse,
  LucideLayoutGrid,
  LucidePanelLeftClose,
  LucidePanelLeftOpen,
  LucideShoppingCart,
  LucideSparkles,
  LucideStar,
  LucideUserRound,
} from '@lucide/angular';
import { CartStore } from '../../core/stores/cart.store';
import { WishlistStore } from '../../core/stores/wishlist.store';
import { ShopConfigService } from '../../core/config/shop-config.service';
import { TenantConfigService } from '../../core/tenant/tenant-config.service';
import { AccountPromptStore } from '../shared/account-prompt.component';

const STORAGE_PREFIX = 'angadi-c-rail:';

/**
 * Layout C navigation rail (prototype C, home): darker forest green, sticky under the
 * header. Collapsed (default) it is a w-14 icon column with hover / focus tooltips;
 * the toggle at the top expands it to w-56 with text labels. The shopper's choice is
 * remembered per shop in localStorage (read after the first render, so SSR and
 * hydration always start collapsed).
 */
@Component({
  selector: 'app-c-nav-rail',
  imports: [
    RouterLink,
    RouterLinkActive,
    TranslatePipe,
    LucideHouse,
    LucideLayoutGrid,
    LucideSparkles,
    LucideFlame,
    LucideStar,
    LucideHeart,
    LucideShoppingCart,
    LucideUserRound,
    LucidePanelLeftOpen,
    LucidePanelLeftClose,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // The host stretches to the page height (green column); the nav inside stays sticky.
  host: {
    class:
      'shrink-0 self-stretch bg-primary transition-[width] duration-300 ease-out print:hidden motion-reduce:transition-none',
    '[class.w-14]': '!expanded()',
    '[class.w-56]': 'expanded()',
    '[attr.data-expanded]': 'expanded()',
  },
  template: `
    <nav
      id="c-rail"
      class="sticky top-[100px] h-[calc(100dvh-100px)] w-full overflow-x-hidden"
      [attr.aria-label]="'skinC.quickNav' | translate"
    >
      <div class="flex h-full flex-col gap-1.5 bg-ink/25 px-2 py-3 text-primary-contrast">
        <button
          type="button"
          [class]="item"
          [attr.aria-expanded]="expanded()"
          aria-controls="c-rail"
          [attr.aria-label]="(expanded() ? 'skinC.rail.collapse' : 'skinC.rail.expand') | translate"
          (click)="toggle()"
        >
          @if (expanded()) {
            <svg lucidePanelLeftClose [size]="19" class="shrink-0"></svg>
          } @else {
            <svg lucidePanelLeftOpen [size]="19" class="shrink-0"></svg>
          }
          <span class="label">{{ 'skinC.rail.collapse' | translate }}</span>
          <span class="tip">{{ 'skinC.rail.expand' | translate }}</span>
        </button>
        <span
          class="mx-auto my-1 h-px w-6 shrink-0 bg-primary-contrast/20 in-data-[expanded=true]:w-full"
          aria-hidden="true"
        ></span>

        <a
          routerLink="/"
          routerLinkActive="bg-primary-contrast/15 text-primary-contrast!"
          [routerLinkActiveOptions]="{ exact: true }"
          [class]="item"
          [attr.aria-label]="'storefront.nav.home' | translate"
        >
          <svg lucideHouse [size]="19" class="shrink-0"></svg>
          <span class="label">{{ 'storefront.nav.home' | translate }}</span>
          <span class="tip">{{ 'storefront.nav.home' | translate }}</span>
        </a>
        <a
          routerLink="/products"
          [class]="item"
          [attr.aria-label]="'storefront.nav.allProducts' | translate"
        >
          <svg lucideLayoutGrid [size]="19" class="shrink-0"></svg>
          <span class="label">{{ 'storefront.nav.allProducts' | translate }}</span>
          <span class="tip">{{ 'storefront.nav.allProducts' | translate }}</span>
        </a>
        <a
          routerLink="/products"
          [queryParams]="{ sort: 'newest' }"
          [class]="item"
          [attr.aria-label]="'storefront.home.newArrivals' | translate"
        >
          <svg lucideSparkles [size]="19" class="shrink-0"></svg>
          <span class="label">{{ 'storefront.home.newArrivals' | translate }}</span>
          <span class="tip">{{ 'storefront.home.newArrivals' | translate }}</span>
        </a>
        <a
          routerLink="/products"
          [queryParams]="{ sort: 'popular' }"
          [class]="item"
          [attr.aria-label]="'storefront.sort.popular' | translate"
        >
          <svg lucideFlame [size]="19" class="shrink-0"></svg>
          <span class="label">{{ 'storefront.sort.popular' | translate }}</span>
          <span class="tip">{{ 'storefront.sort.popular' | translate }}</span>
        </a>
        @if (reviewsOn()) {
          <a
            routerLink="/products"
            [queryParams]="{ sort: 'rating' }"
            [class]="item"
            [attr.aria-label]="'storefront.sort.rating' | translate"
          >
            <svg lucideStar [size]="19" class="shrink-0"></svg>
            <span class="label">{{ 'storefront.sort.rating' | translate }}</span>
            <span class="tip">{{ 'storefront.sort.rating' | translate }}</span>
          </a>
        }

        <span
          class="mx-auto my-1 h-px w-6 shrink-0 bg-primary-contrast/20 in-data-[expanded=true]:w-full"
          aria-hidden="true"
        ></span>

        @if (wishlist.enabled()) {
        <a
          routerLink="/wishlist"
          routerLinkActive="bg-primary-contrast/15 text-primary-contrast!"
          [class]="item"
          [attr.aria-label]="'storefront.wishlist.open' | translate: { count: wishlist.count() }"
        >
          <svg lucideHeart [size]="19" class="shrink-0"></svg>
          <span class="label">{{ 'storefront.wishlist.title' | translate }}</span>
          @if (wishlist.count() > 0) {
            <span class="badge">{{ wishlist.count() > 99 ? '99+' : wishlist.count() }}</span>
          }
          <span class="tip">{{ 'storefront.wishlist.title' | translate }}</span>
        </a>
        }
        <button
          type="button"
          [class]="item"
          [attr.aria-label]="'storefront.cart.open' | translate: { count: cart.count() }"
          (click)="cart.openDrawer()"
        >
          <svg lucideShoppingCart [size]="19" class="shrink-0"></svg>
          <span class="label">{{ 'storefront.cart.title' | translate }}</span>
          @if (cart.count() > 0) {
            <span class="badge">{{ cart.count() > 99 ? '99+' : cart.count() }}</span>
          }
          <span class="tip">{{ 'storefront.cart.title' | translate }}</span>
        </button>
        <button
          type="button"
          [class]="item"
          [attr.aria-label]="'storefront.account.open' | translate"
          (click)="account.open('account')"
        >
          <svg lucideUserRound [size]="19" class="shrink-0"></svg>
          <span class="label">{{ 'storefront.account.open' | translate }}</span>
          <span class="tip">{{ 'storefront.account.open' | translate }}</span>
        </button>
      </div>
    </nav>
  `,
  styles: `
    /* Text label: only visible while the rail is expanded (the aria-label names the item either way). */
    .label {
      min-width: 0;
      flex: 1;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      text-align: start;
      font-size: 0.875rem;
      opacity: 0;
      transition: opacity 0.2s ease;
    }
    :host([data-expanded='true']) .label {
      opacity: 1;
    }
    /* Count badge: on the icon corner when collapsed, at the row end when expanded. */
    .badge {
      position: absolute;
      left: 1.6rem;
      top: 0.125rem;
      display: grid;
      min-width: 1rem;
      place-items: center;
      border-radius: 9999px;
      background: var(--accent);
      color: var(--accent-contrast);
      padding: 0 0.125rem;
      font-size: 9px;
      font-weight: 700;
      line-height: 1rem;
      font-variant-numeric: tabular-nums;
    }
    :host([data-expanded='true']) .badge {
      position: static;
      min-width: 1.25rem;
      font-size: 11px;
      line-height: 1.25rem;
    }
    /* Tooltip: collapsed rail only. */
    .tip {
      pointer-events: none;
      position: fixed;
      display: none;
    }
    :host(:not([data-expanded='true'])) .tip {
      display: block;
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
      transition:
        opacity 0.15s ease,
        translate 0.15s ease;
    }
    :host(:not([data-expanded='true'])) .group:hover .tip,
    :host(:not([data-expanded='true'])) .group:focus-visible .tip {
      opacity: 1;
      translate: 0 -50%;
    }
    /* Tooltips sit outside the rail: let them overflow while collapsed. */
    :host(:not([data-expanded='true'])) nav {
      overflow: visible;
    }
  `,
})
export class CNavRailComponent {
  protected readonly cart = inject(CartStore);
  protected readonly wishlist = inject(WishlistStore);
  protected readonly account = inject(AccountPromptStore);
  private readonly tenant = inject(TenantConfigService);
  private readonly shop = inject(ShopConfigService);
  protected readonly reviewsOn = computed(() => this.tenant.features()?.enable_reviews ?? false);
  protected readonly expanded = signal(false);

  /** One row: a 40px square while collapsed (icon centred), a full-width row when expanded. */
  protected readonly item =
    'group relative flex h-10 w-full shrink-0 items-center in-data-[expanded=true]:gap-3 rounded-btn px-[10.5px] text-primary-contrast/75 transition-colors hover:bg-primary-contrast/10 hover:text-primary-contrast';

  constructor() {
    afterNextRender(() => {
      try {
        if (localStorage.getItem(this.storageKey()) === '1') this.expanded.set(true);
      } catch {
        /* storage blocked: stay collapsed */
      }
    });
  }

  protected toggle(): void {
    this.expanded.update((v) => !v);
    try {
      localStorage.setItem(this.storageKey(), this.expanded() ? '1' : '0');
    } catch {
      /* storage blocked: the choice lasts for this page only */
    }
  }

  private storageKey(): string {
    return STORAGE_PREFIX + (this.shop.shopId() ?? 'shop');
  }
}
