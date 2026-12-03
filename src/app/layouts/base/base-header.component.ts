import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideMenu, LucideSearch, LucideShoppingBag, LucideX } from '@lucide/angular';
import { CartStore } from '../../core/stores/cart.store';
import { CatalogStore } from '../../core/stores/catalog.store';
import { TenantConfigService } from '../../core/tenant/tenant-config.service';
import { LanguageSwitcher } from '../../shared/components/language-switcher/language-switcher';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { BaseCartDrawerComponent } from './base-cart-drawer.component';

/**
 * Neutral header used until a shop's own layout is built: brand, search,
 * language, cart (with drawer) and a category row. Token-styled only.
 */
@Component({
  selector: 'app-base-header',
  imports: [RouterLink, RouterLinkActive, TranslatePipe, LocalizePipe, LanguageSwitcher, BaseCartDrawerComponent, LucideSearch, LucideShoppingBag, LucideMenu, LucideX],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="sticky top-0 z-40 border-b border-line bg-surface/95 backdrop-blur supports-[backdrop-filter]:bg-surface/80">
      <div class="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:gap-6 sm:px-6">
        <button
          type="button"
          class="-ml-2 grid size-10 place-items-center rounded-btn text-ink hover:bg-canvas md:hidden"
          [attr.aria-expanded]="menuOpen()"
          aria-controls="base-mobile-nav"
          [attr.aria-label]="(menuOpen() ? 'storefront.nav.closeMenu' : 'storefront.nav.openMenu') | translate"
          (click)="menuOpen.set(!menuOpen())"
        >
          @if (menuOpen()) {
            <svg lucideX [size]="22"></svg>
          } @else {
            <svg lucideMenu [size]="22"></svg>
          }
        </button>

        <a routerLink="/" class="flex min-w-0 items-center gap-2.5">
          @if (tenant.config(); as t) {
            <img [src]="t.logo_url" alt="" width="36" height="36" class="size-9 shrink-0 rounded-shop" />
            <span class="truncate font-heading text-lg font-semibold tracking-tight text-ink sm:text-xl">{{ t.brand_name }}</span>
          }
        </a>

        <form role="search" class="relative ml-auto hidden max-w-md flex-1 md:block" (submit)="submitSearch($event, q.value)">
          <label for="base-search" class="sr-only">{{ 'storefront.search.label' | translate }}</label>
          <svg lucideSearch [size]="18" class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"></svg>
          <input
            #q
            id="base-search"
            type="search"
            enterkeyhint="search"
            maxlength="80"
            [value]="catalog.query().search"
            [placeholder]="'storefront.search.placeholder' | translate"
            class="h-10 w-full rounded-btn border border-line bg-canvas pl-10 pr-3 text-sm text-ink placeholder:text-muted focus:border-primary focus:outline-none"
          />
        </form>

        <div class="ml-auto flex items-center gap-2 md:ml-0">
          <div class="hidden lg:block"><app-language-switcher /></div>
          <button
            type="button"
            class="relative grid size-10 place-items-center rounded-btn text-ink transition-colors hover:bg-canvas"
            [attr.aria-label]="'storefront.cart.open' | translate: { count: cart.count() }"
            (click)="cart.openDrawer()"
          >
            <svg lucideShoppingBag [size]="22"></svg>
            @if (cart.count() > 0) {
              <span class="absolute -right-0.5 -top-0.5 grid min-w-5 place-items-center rounded-full bg-accent px-1 text-[11px] font-bold leading-5 text-accent-contrast tabular-nums">
                {{ cart.count() > 99 ? '99+' : cart.count() }}
              </span>
            }
          </button>
        </div>
      </div>

      <nav class="hidden border-t border-line md:block" [attr.aria-label]="'storefront.nav.categories' | translate">
        <ul class="no-scrollbar mx-auto flex max-w-7xl items-center gap-1 overflow-x-auto px-4 sm:px-6">
          <li>
            <a routerLink="/" routerLinkActive="text-primary" [routerLinkActiveOptions]="{ exact: true }" class="inline-flex h-11 items-center whitespace-nowrap px-3 text-sm font-medium text-muted hover:text-ink">
              {{ 'storefront.nav.home' | translate }}
            </a>
          </li>
          <li>
            <a routerLink="/products" [class.text-primary]="isAllProducts()" class="inline-flex h-11 items-center whitespace-nowrap px-3 text-sm font-medium text-muted hover:text-ink">
              {{ 'storefront.nav.allProducts' | translate }}
            </a>
          </li>
          @for (c of catalog.topCategories(); track c.id) {
            <li>
              <a
                routerLink="/products"
                [queryParams]="{ category: c.slug }"
                [class.text-primary]="catalog.query().category === c.slug"
                class="inline-flex h-11 items-center whitespace-nowrap px-3 text-sm font-medium text-muted hover:text-ink"
              >
                {{ c.name | localize }}
              </a>
            </li>
          }
        </ul>
      </nav>

      @if (menuOpen()) {
        <div id="base-mobile-nav" class="border-t border-line bg-surface px-4 pb-5 pt-3 md:hidden">
          <form role="search" class="relative" (submit)="submitSearch($event, mq.value)">
            <label for="base-search-mobile" class="sr-only">{{ 'storefront.search.label' | translate }}</label>
            <svg lucideSearch [size]="18" class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"></svg>
            <input
              #mq
              id="base-search-mobile"
              type="search"
              enterkeyhint="search"
              maxlength="80"
              [value]="catalog.query().search"
              [placeholder]="'storefront.search.placeholder' | translate"
              class="h-11 w-full rounded-btn border border-line bg-canvas pl-10 pr-3 text-base text-ink placeholder:text-muted focus:border-primary focus:outline-none"
            />
          </form>
          <ul class="mt-3 grid gap-1">
            <li><a routerLink="/" (click)="menuOpen.set(false)" class="block rounded-btn px-3 py-2.5 text-ink hover:bg-canvas">{{ 'storefront.nav.home' | translate }}</a></li>
            <li><a routerLink="/products" (click)="menuOpen.set(false)" class="block rounded-btn px-3 py-2.5 text-ink hover:bg-canvas">{{ 'storefront.nav.allProducts' | translate }}</a></li>
            @for (c of catalog.topCategories(); track c.id) {
              <li>
                <a routerLink="/products" [queryParams]="{ category: c.slug }" (click)="menuOpen.set(false)" class="block rounded-btn px-3 py-2.5 text-ink hover:bg-canvas">
                  {{ c.name | localize }}
                </a>
              </li>
            }
          </ul>
          <div class="mt-4"><app-language-switcher /></div>
        </div>
      }
    </header>

    <app-base-cart-drawer />
  `,
})
export class BaseHeaderComponent {
  protected readonly tenant = inject(TenantConfigService);
  protected readonly catalog = inject(CatalogStore);
  protected readonly cart = inject(CartStore);
  protected readonly menuOpen = signal(false);
  protected readonly isAllProducts = computed(() => !this.catalog.query().category && this.catalog.listState() !== 'idle');

  protected submitSearch(event: Event, term: string): void {
    event.preventDefault();
    this.menuOpen.set(false);
    void this.catalog.search(term);
  }
}
