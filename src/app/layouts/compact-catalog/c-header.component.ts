import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideHeart, LucideSearch, LucideShoppingCart, LucideUserRound } from '@lucide/angular';
import { CartStore } from '../../core/stores/cart.store';
import { CatalogStore } from '../../core/stores/catalog.store';
import { WishlistStore } from '../../core/stores/wishlist.store';
import { TenantConfigService } from '../../core/tenant/tenant-config.service';
import { LanguageSwitcher } from '../../shared/components/language-switcher/language-switcher';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { BaseCartDrawerComponent } from '../base/base-cart-drawer.component';
import { AccountPromptStore } from '../shared/account-prompt.component';
import { SearchSuggestComponent } from '../shared/search-suggest.component';

/**
 * Layout C header (prototype C): Row 1 (h-14, forest green) logo badge · "Home page"
 * label · wide white item/SKU search with live suggestions · profile, wishlist + cart badges. Row 2 (white) a
 * horizontally scrollable strip of underlined category tabs. Sticky; dense.
 */
@Component({
  selector: 'app-c-header',
  imports: [RouterLink, RouterLinkActive, TranslatePipe, LocalizePipe, LanguageSwitcher, BaseCartDrawerComponent, SearchSuggestComponent, LucideHeart, LucideSearch, LucideShoppingCart, LucideUserRound],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="sticky top-0 z-40 shadow-sm print:hidden">
      <!-- Row 1 -->
      <div class="bg-primary text-primary-contrast">
        <div class="mx-auto flex h-14 max-w-[90rem] items-center gap-3 px-3 sm:gap-5 sm:px-4">
          <a routerLink="/" class="flex shrink-0 items-center gap-3" [attr.aria-label]="tenant.config()?.brand_name">
            @if (tenant.config(); as t) {
              <span class="grid size-9 place-items-center overflow-hidden rounded-btn bg-primary-contrast/10 ring-1 ring-primary-contrast/20">
                <img [src]="t.logo_url" alt="" width="28" height="28" class="size-7" />
              </span>
              <span class="hidden text-sm font-semibold sm:inline">{{ 'skinC.homePage' | translate }}</span>
            }
          </a>

          <form role="search" class="relative min-w-0 flex-1 sm:max-w-xl" (submit)="submitSearch($event, q.value)">
            <label for="c-search" class="sr-only">{{ 'storefront.search.label' | translate }}</label>
            <svg lucideSearch [size]="16" class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"></svg>
            <input
              #q
              id="c-search"
              type="search"
              enterkeyhint="search"
              maxlength="80"
              [value]="catalog.query().search"
              [placeholder]="'skinC.searchPlaceholder' | translate"
              class="h-9 w-full rounded-btn border-0 bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            />
            <app-search-suggest [input]="q" />
          </form>

          <div class="ml-auto flex shrink-0 items-center gap-0.5">
            <div class="mr-2 hidden text-ink xl:block"><app-language-switcher /></div>
            <button type="button" class="grid size-9 place-items-center rounded-btn transition-colors hover:bg-primary-contrast/10" [attr.aria-label]="'storefront.account.open' | translate" (click)="account.open('account')">
              <svg lucideUserRound [size]="20"></svg>
            </button>
            @if (wishlist.enabled()) {
            <a routerLink="/wishlist" class="relative grid size-9 place-items-center rounded-btn transition-colors hover:bg-primary-contrast/10" [attr.aria-label]="'storefront.wishlist.open' | translate: { count: wishlist.count() }">
              <svg lucideHeart [size]="20"></svg>
              @if (wishlist.count() > 0) {
                <span class="absolute -right-0.5 -top-0.5 grid min-w-[18px] place-items-center rounded-full bg-accent px-1 text-[10px] font-bold leading-[18px] text-accent-contrast tabular-nums">
                  {{ wishlist.count() > 99 ? '99+' : wishlist.count() }}
                </span>
              }
            </a>
            }
            <button type="button" class="relative grid size-9 place-items-center rounded-btn transition-colors hover:bg-primary-contrast/10" [attr.aria-label]="'storefront.cart.open' | translate: { count: cart.count() }" (click)="cart.openDrawer()">
              <svg lucideShoppingCart [size]="20"></svg>
              @if (cart.count() > 0) {
                <span class="absolute -right-0.5 -top-0.5 grid min-w-[18px] place-items-center rounded-full bg-accent px-1 text-[10px] font-bold leading-[18px] text-accent-contrast tabular-nums">
                  {{ cart.count() > 99 ? '99+' : cart.count() }}
                </span>
              }
            </button>
          </div>
        </div>
      </div>

      <!-- Row 2: category tabs -->
      <nav class="border-b border-line bg-surface" [attr.aria-label]="'storefront.nav.categories' | translate">
        <ul class="no-scrollbar mx-auto flex h-11 max-w-[90rem] items-stretch gap-1 overflow-x-auto px-3 sm:px-4">
          <li class="flex">
            <a routerLink="/" routerLinkActive="!border-primary !text-ink font-semibold" [routerLinkActiveOptions]="{ exact: true }" class="flex items-center whitespace-nowrap border-b-2 border-transparent px-3 text-sm text-muted transition-colors hover:text-ink">
              {{ 'storefront.nav.home' | translate }}
            </a>
          </li>
          <li class="flex">
            <a
              routerLink="/products"
              routerLinkActive
              #all="routerLinkActive"
              [routerLinkActiveOptions]="listOnly"
              [class]="all.isActive && !catalog.query().category ? 'border-primary font-semibold text-ink' : 'border-transparent text-muted'"
              class="flex items-center whitespace-nowrap border-b-2 px-3 text-sm transition-colors hover:text-ink"
            >
              {{ 'storefront.nav.allProducts' | translate }}
            </a>
          </li>
          @for (c of catalog.topCategories(); track c.id) {
            <li class="flex">
              <a
                routerLink="/products"
                [queryParams]="{ category: c.slug }"
                [class]="all.isActive && rootActive() === c.id ? 'border-primary font-semibold text-ink' : 'border-transparent text-muted'"
                class="flex items-center whitespace-nowrap border-b-2 px-3 text-sm transition-colors hover:text-ink"
              >
                {{ c.name | localize }}
              </a>
            </li>
          }
          <li class="ml-auto flex items-center pl-3 xl:hidden"><app-language-switcher /></li>
        </ul>
      </nav>
    </header>

    <app-base-cart-drawer />
  `,
})
export class CHeaderComponent {
  protected readonly tenant = inject(TenantConfigService);
  protected readonly catalog = inject(CatalogStore);
  protected readonly cart = inject(CartStore);
  protected readonly wishlist = inject(WishlistStore);
  protected readonly account = inject(AccountPromptStore);
  /** "All products" is active on the list page only (not on a product page). */
  protected readonly listOnly = { paths: 'exact', queryParams: 'ignored', matrixParams: 'ignored', fragment: 'ignored' } as const;
  protected readonly rootActive = computed(() => {
    const a = this.catalog.activeCategory();
    return a?.parentId ?? a?.id ?? null;
  });

  protected submitSearch(event: Event, term: string): void {
    event.preventDefault();
    void this.catalog.search(term);
  }
}
