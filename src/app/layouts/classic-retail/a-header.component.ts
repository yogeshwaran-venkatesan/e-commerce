import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideChevronDown, LucideChevronRight, LucideHeart, LucideMenu, LucideSearch, LucideShoppingCart, LucideUserRound, LucideX } from '@lucide/angular';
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
 * Layout A header (prototype A): Row 1 (h-16, navy) brand · centred pill search with
 * a round accent search button (live suggestions) · account, wishlist and cart badges. Row 2 (h-11, lighter navy)
 * an "All categories" mega-menu button, page links and top-level categories, with
 * the language switcher at the right. Mobile: menu button + search row.
 */
@Component({
  selector: 'app-a-header',
  imports: [
    RouterLink,
    RouterLinkActive,
    TranslatePipe,
    LocalizePipe,
    LanguageSwitcher,
    BaseCartDrawerComponent,
    SearchSuggestComponent,
    LucideHeart,
    LucideSearch,
    LucideShoppingCart,
    LucideUserRound,
    LucideMenu,
    LucideX,
    LucideChevronDown,
    LucideChevronRight,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'closeMenus()' },
  template: `
    <header class="sticky top-0 z-40 bg-primary text-primary-contrast shadow-sm">
      <!-- Row 1 -->
      <div class="mx-auto flex h-16 max-w-screen-2xl items-center gap-3 px-4 sm:gap-6 sm:px-6">
        <button
          type="button"
          class="-ml-2 grid size-10 place-items-center rounded-btn hover:bg-primary-contrast/10 lg:hidden"
          [attr.aria-expanded]="mobileOpen()"
          aria-controls="a-mobile-nav"
          [attr.aria-label]="(mobileOpen() ? 'storefront.nav.closeMenu' : 'storefront.nav.openMenu') | translate"
          (click)="mobileOpen.set(!mobileOpen())"
        >
          @if (mobileOpen()) {
            <svg lucideX [size]="22"></svg>
          } @else {
            <svg lucideMenu [size]="22"></svg>
          }
        </button>

        <a routerLink="/" class="flex min-w-0 shrink-0 items-center gap-2.5">
          @if (tenant.config(); as t) {
            <img [src]="t.logo_url" alt="" width="34" height="34" class="size-[34px] shrink-0 rounded-shop bg-primary-contrast/10" />
            <span class="truncate font-heading text-xl font-bold tracking-tight">{{ t.brand_name }}</span>
          }
        </a>

        <form role="search" class="relative mx-auto hidden w-full max-w-xl md:block" (submit)="submitSearch($event, q.value)">
          <label for="a-search" class="sr-only">{{ 'storefront.search.label' | translate }}</label>
          <input
            #q
            id="a-search"
            type="search"
            enterkeyhint="search"
            maxlength="80"
            [value]="catalog.query().search"
            [placeholder]="'storefront.search.placeholder' | translate"
            class="h-10 w-full rounded-full border-0 bg-surface pl-5 pr-12 text-sm text-ink shadow-inner placeholder:text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          />
          <button type="submit" class="absolute right-1 top-1 grid size-8 place-items-center rounded-full bg-accent text-accent-contrast transition-transform hover:scale-105 active:scale-95" [attr.aria-label]="'storefront.search.label' | translate">
            <svg lucideSearch [size]="16"></svg>
          </button>
          <app-search-suggest [input]="q" />
        </form>

        <div class="ml-auto flex items-center gap-1 md:ml-0">
          <div class="mr-1 hidden text-ink xl:block"><app-language-switcher /></div>
          <button type="button" class="grid size-10 place-items-center rounded-full transition-colors hover:bg-primary-contrast/10" [attr.aria-label]="'storefront.account.open' | translate" (click)="account.open('account')">
            <svg lucideUserRound [size]="22"></svg>
          </button>
          @if (wishlist.enabled()) {
          <a routerLink="/wishlist" class="relative grid size-10 place-items-center rounded-full transition-colors hover:bg-primary-contrast/10" [attr.aria-label]="'storefront.wishlist.open' | translate: { count: wishlist.count() }">
            <svg lucideHeart [size]="22"></svg>
            @if (wishlist.count() > 0) {
              <span class="absolute right-0 top-0 grid min-w-[18px] place-items-center rounded-full bg-danger px-1 text-[10px] font-bold leading-[18px] text-surface tabular-nums">
                {{ wishlist.count() > 99 ? '99+' : wishlist.count() }}
              </span>
            }
          </a>
          }
          <button type="button" class="relative grid size-10 place-items-center rounded-full transition-colors hover:bg-primary-contrast/10" [attr.aria-label]="'storefront.cart.open' | translate: { count: cart.count() }" (click)="cart.openDrawer()">
            <svg lucideShoppingCart [size]="22"></svg>
            @if (cart.count() > 0) {
              <span class="absolute right-0 top-0 grid min-w-[18px] place-items-center rounded-full bg-danger px-1 text-[10px] font-bold leading-[18px] text-surface tabular-nums">
                {{ cart.count() > 99 ? '99+' : cart.count() }}
              </span>
            }
          </button>
        </div>
      </div>

      <!-- Mobile search row -->
      <form role="search" class="relative px-4 pb-3 md:hidden" (submit)="submitSearch($event, mq.value)">
        <label for="a-search-mobile" class="sr-only">{{ 'storefront.search.label' | translate }}</label>
        <input
          #mq
          id="a-search-mobile"
          type="search"
          enterkeyhint="search"
          maxlength="80"
          [value]="catalog.query().search"
          [placeholder]="'storefront.search.placeholder' | translate"
          class="h-10 w-full rounded-full border-0 bg-surface pl-4 pr-12 text-base text-ink placeholder:text-muted focus:outline-none"
        />
        <button type="submit" class="absolute right-5 top-1 grid size-8 place-items-center rounded-full bg-accent text-accent-contrast" [attr.aria-label]="'storefront.search.label' | translate">
          <svg lucideSearch [size]="16"></svg>
        </button>
        <app-search-suggest [input]="mq" panelClass="inset-x-4" />
      </form>

      <!-- Row 2 -->
      <nav class="relative hidden bg-primary-contrast/[0.08] lg:block" [attr.aria-label]="'storefront.nav.categories' | translate">
        <div class="mx-auto flex h-11 max-w-screen-2xl items-center gap-1 px-4 sm:px-6">
          <button
            #megaButton
            type="button"
            class="inline-flex h-11 items-center gap-2 px-3 text-sm font-semibold transition-colors hover:bg-primary-contrast/10"
            [attr.aria-expanded]="megaOpen()"
            aria-controls="a-mega"
            (click)="megaOpen.set(!megaOpen())"
          >
            <svg lucideMenu [size]="18"></svg>{{ 'skinA.allCategories' | translate }}
            <svg lucideChevronDown [size]="14" class="transition-transform" [class.rotate-180]="megaOpen()"></svg>
          </button>
          <ul class="no-scrollbar flex min-w-0 flex-1 items-center overflow-x-auto">
            <li>
              <a routerLink="/" routerLinkActive="!opacity-100 underline decoration-2 underline-offset-[14px]" [routerLinkActiveOptions]="{ exact: true }" class="inline-flex h-11 items-center whitespace-nowrap px-3 text-sm opacity-85 hover:opacity-100">
                {{ 'storefront.nav.home' | translate }}
              </a>
            </li>
            <li>
              <a routerLink="/products" [class]="isAllProducts() ? 'opacity-100 underline decoration-2 underline-offset-[14px]' : 'opacity-85'" class="inline-flex h-11 items-center whitespace-nowrap px-3 text-sm hover:opacity-100">
                {{ 'storefront.nav.allProducts' | translate }}
              </a>
            </li>
            <li>
              <a routerLink="/products" [queryParams]="{ sort: 'newest' }" class="inline-flex h-11 items-center whitespace-nowrap px-3 text-sm opacity-85 hover:opacity-100">{{ 'storefront.home.newArrivals' | translate }}</a>
            </li>
            @for (c of catalog.topCategories(); track c.id) {
              <li>
                <a
                  routerLink="/products"
                  [queryParams]="{ category: c.slug }"
                  [class]="rootActive() === c.id ? 'opacity-100 underline decoration-2 underline-offset-[14px]' : 'opacity-85'"
                  class="inline-flex h-11 items-center whitespace-nowrap px-3 text-sm hover:opacity-100"
                >
                  {{ c.name | localize }}
                </a>
              </li>
            }
          </ul>
          <div class="shrink-0 text-ink xl:hidden"><app-language-switcher /></div>
        </div>

        @if (megaOpen()) {
          <div id="a-mega" class="absolute inset-x-0 top-full border-t border-line bg-surface text-ink shadow-xl motion-safe:animate-[angadi-slide-down_.18s_ease-out]">
            <div class="mx-auto grid max-w-screen-2xl gap-8 px-6 py-6 sm:grid-cols-2 lg:grid-cols-4">
              @for (node of catalog.categoryTree(); track node.id) {
                <div>
                  <a routerLink="/products" [queryParams]="{ category: node.slug }" (click)="megaOpen.set(false)" class="font-heading text-sm font-bold text-ink hover:text-accent">
                    {{ node.name | localize }}
                  </a>
                  @if (node.children.length) {
                    <ul class="mt-2 space-y-1.5">
                      @for (child of node.children; track child.id) {
                        <li>
                          <a routerLink="/products" [queryParams]="{ category: child.slug }" (click)="megaOpen.set(false)" class="inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
                            <svg lucideChevronRight [size]="12"></svg>{{ child.name | localize }}
                          </a>
                        </li>
                      }
                    </ul>
                  }
                </div>
              }
            </div>
          </div>
        }
      </nav>

      @if (mobileOpen()) {
        <div id="a-mobile-nav" class="max-h-[70dvh] overflow-y-auto border-t border-primary-contrast/15 px-4 pb-5 pt-3 lg:hidden">
          <ul class="grid gap-1">
            <li><a routerLink="/" (click)="mobileOpen.set(false)" class="block rounded-btn px-3 py-2.5 hover:bg-primary-contrast/10">{{ 'storefront.nav.home' | translate }}</a></li>
            <li><a routerLink="/products" (click)="mobileOpen.set(false)" class="block rounded-btn px-3 py-2.5 hover:bg-primary-contrast/10">{{ 'storefront.nav.allProducts' | translate }}</a></li>
            @for (node of catalog.categoryTree(); track node.id) {
              <li>
                <a routerLink="/products" [queryParams]="{ category: node.slug }" (click)="mobileOpen.set(false)" class="block rounded-btn px-3 py-2.5 font-medium hover:bg-primary-contrast/10">{{ node.name | localize }}</a>
                @for (child of node.children; track child.id) {
                  <a routerLink="/products" [queryParams]="{ category: child.slug }" (click)="mobileOpen.set(false)" class="block rounded-btn py-2 pl-7 pr-3 text-sm opacity-80 hover:bg-primary-contrast/10">{{ child.name | localize }}</a>
                }
              </li>
            }
          </ul>
          <div class="mt-4 text-ink"><app-language-switcher /></div>
        </div>
      }
    </header>

    @if (megaOpen()) {
      <button type="button" class="fixed inset-0 z-30 cursor-default bg-ink/20" tabindex="-1" aria-hidden="true" (click)="megaOpen.set(false)"></button>
    }

    <app-base-cart-drawer />
  `,
})
export class AHeaderComponent {
  protected readonly tenant = inject(TenantConfigService);
  protected readonly catalog = inject(CatalogStore);
  protected readonly cart = inject(CartStore);
  protected readonly wishlist = inject(WishlistStore);
  protected readonly account = inject(AccountPromptStore);
  protected readonly mobileOpen = signal(false);
  protected readonly megaOpen = signal(false);
  private readonly megaButton = viewChild<ElementRef<HTMLButtonElement>>('megaButton');

  protected readonly isAllProducts = computed(() => !this.catalog.query().category && this.catalog.listState() !== 'idle');
  protected readonly rootActive = computed(() => {
    const a = this.catalog.activeCategory();
    return a?.parentId ?? a?.id ?? null;
  });

  protected closeMenus(): void {
    if (this.megaOpen()) {
      this.megaOpen.set(false);
      this.megaButton()?.nativeElement.focus();
    }
    this.mobileOpen.set(false);
  }

  protected submitSearch(event: Event, term: string): void {
    event.preventDefault();
    this.mobileOpen.set(false);
    void this.catalog.search(term);
  }
}
