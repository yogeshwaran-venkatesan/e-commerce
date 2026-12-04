import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, viewChild } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideArrowRight, LucideHeart, LucideMenu, LucideSearch, LucideShoppingBag, LucideUserRound, LucideX } from '@lucide/angular';
import { CartStore } from '../../core/stores/cart.store';
import { CatalogStore } from '../../core/stores/catalog.store';
import { WishlistStore } from '../../core/stores/wishlist.store';
import { TenantConfigService } from '../../core/tenant/tenant-config.service';
import { LanguageSwitcher } from '../../shared/components/language-switcher/language-switcher';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { BaseCartDrawerComponent } from '../base/base-cart-drawer.component';
import { AccountPromptStore } from '../shared/account-prompt.component';
import { SearchSuggestComponent } from '../shared/search-suggest.component';
import { BUiStore } from './b-ui.store';

/**
 * Layout B header (prototype B): one minimal sticky row (h-16) — serif monogram /
 * logo on the left, icons only on the right (Search · Cart · Menu). Search opens a
 * full-width slide-down overlay with one large input; Menu opens a full-height
 * panel with categories, account and language. On the product page the header
 * turns dark (editorial tone) to match the detail prototype.
 */
@Component({
  selector: 'app-b-header',
  imports: [RouterLink, RouterLinkActive, SearchSuggestComponent, LucideHeart, TranslatePipe, LocalizePipe, LanguageSwitcher, BaseCartDrawerComponent, LucideSearch, LucideShoppingBag, LucideMenu, LucideX, LucideUserRound, LucideArrowRight],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'ui.closeAll()' },
  template: `
    <header class="sticky top-0 z-40 transition-colors duration-500" [class]="dark() ? 'bg-primary text-primary-contrast' : 'border-b border-line bg-canvas/95 text-ink backdrop-blur'">
      <div class="flex h-16 items-center justify-between gap-6 px-5 sm:px-6">
        <a routerLink="/" class="flex min-w-0 items-center gap-3" [attr.aria-label]="tenant.config()?.brand_name">
          @if (tenant.config(); as t) {
            <img [src]="t.logo_url" alt="" width="32" height="32" class="size-8 shrink-0 rounded-shop" />
            <span class="hidden truncate font-heading text-xl tracking-wide sm:block">{{ t.brand_name }}</span>
          }
        </a>

        <!-- Primary navigation (desktop); the menu panel carries it on small screens -->
        <nav class="hidden flex-1 items-center justify-center gap-8 text-sm md:flex" [attr.aria-label]="'skinB.nav.primary' | translate">
          <a routerLink="/" routerLinkActive="opacity-100! underline" [routerLinkActiveOptions]="{ exact: true }" class="underline-offset-8 opacity-70 transition-opacity hover:opacity-100">{{ 'storefront.nav.home' | translate }}</a>
          <a routerLink="/products" routerLinkActive="opacity-100! underline" [routerLinkActiveOptions]="{ exact: true }" class="underline-offset-8 opacity-70 transition-opacity hover:opacity-100">{{ 'storefront.nav.allProducts' | translate }}</a>
          @for (c of catalog.topCategories().slice(0, 3); track c.id) {
            <a routerLink="/products" [queryParams]="{ category: c.slug }" class="underline-offset-8 transition-opacity hover:opacity-100" [class]="catalog.query().category === c.slug ? 'opacity-100 underline' : 'opacity-70'">{{ c.name | localize }}</a>
          }
        </nav>

        <div class="flex items-center gap-1">
          <button type="button" class="grid size-10 place-items-center transition-opacity hover:opacity-60" [attr.aria-label]="'skinB.search.open' | translate" [attr.aria-expanded]="ui.searchOpen()" aria-controls="b-search" (click)="ui.searchOpen() ? ui.closeAll() : ui.openSearch()">
            <svg lucideSearch [size]="21" [strokeWidth]="1.5"></svg>
          </button>
          @if (wishlist.enabled()) {
          <a routerLink="/wishlist" class="relative grid size-10 place-items-center transition-opacity hover:opacity-60" [attr.aria-label]="'storefront.wishlist.open' | translate: { count: wishlist.count() }">
            <svg lucideHeart [size]="21" [strokeWidth]="1.5"></svg>
            @if (wishlist.count() > 0) {
              <span class="absolute right-1 top-1 grid min-w-4 place-items-center bg-accent px-1 text-[10px] font-bold leading-4 text-accent-contrast tabular-nums">{{ wishlist.count() > 99 ? '99+' : wishlist.count() }}</span>
            }
          </a>
          }
          <button type="button" class="relative grid size-10 place-items-center transition-opacity hover:opacity-60" [attr.aria-label]="'storefront.cart.open' | translate: { count: cart.count() }" (click)="cart.openDrawer()">
            <svg lucideShoppingBag [size]="21" [strokeWidth]="1.5"></svg>
            @if (cart.count() > 0) {
              <span class="absolute right-1 top-1 grid min-w-4 place-items-center bg-accent px-1 text-[10px] font-bold leading-4 text-accent-contrast tabular-nums">{{ cart.count() > 99 ? '99+' : cart.count() }}</span>
            }
          </button>
          <button type="button" class="grid size-10 place-items-center transition-opacity hover:opacity-60" [attr.aria-label]="'skinB.menu.open' | translate" [attr.aria-expanded]="ui.menuOpen()" aria-controls="b-menu" (click)="ui.openMenu()">
            <svg lucideMenu [size]="22" [strokeWidth]="1.5"></svg>
          </button>
        </div>
      </div>

      <!-- Search overlay -->
      @if (ui.searchOpen()) {
        <div id="b-search" class="absolute inset-x-0 top-full border-b border-line bg-canvas text-ink shadow-xl motion-safe:animate-[angadi-slide-down_.25s_ease-out]">
          <form role="search" class="relative mx-auto flex max-w-4xl items-center gap-4 px-5 py-8 sm:px-8 sm:py-12" (submit)="submitSearch($event, q.value)">
            <label for="b-search-input" class="sr-only">{{ 'storefront.search.label' | translate }}</label>
            <svg lucideSearch [size]="26" [strokeWidth]="1.25" class="shrink-0 text-muted"></svg>
            <input
              #q
              id="b-search-input"
              type="search"
              enterkeyhint="search"
              maxlength="80"
              [value]="catalog.query().search"
              [placeholder]="'skinB.search.placeholder' | translate"
              class="min-w-0 flex-1 border-0 border-b border-line bg-transparent py-2 font-heading text-2xl text-ink placeholder:text-muted/70 focus:border-ink focus:outline-none sm:text-4xl"
            />
            <button type="submit" class="grid size-12 shrink-0 place-items-center rounded-btn bg-primary text-primary-contrast transition-opacity hover:opacity-85" [attr.aria-label]="'storefront.search.label' | translate">
              <svg lucideArrowRight [size]="20"></svg>
            </button>
            <button type="button" class="grid size-10 shrink-0 place-items-center text-muted hover:text-ink" [attr.aria-label]="'skinB.search.close' | translate" (click)="ui.closeAll()">
              <svg lucideX [size]="22" [strokeWidth]="1.5"></svg>
            </button>
            <app-search-suggest [input]="q" panelClass="inset-x-5 -mt-4 sm:inset-x-8" />
          </form>
        </div>
      }
    </header>

    @if (ui.searchOpen()) {
      <button type="button" class="fixed inset-0 z-30 cursor-default bg-ink/30 motion-safe:animate-[angadi-fade-in_.2s_ease-out]" tabindex="-1" aria-hidden="true" (click)="ui.closeAll()"></button>
    }

    <!-- Menu panel -->
    @if (ui.menuOpen()) {
      <div class="fixed inset-0 z-50" role="presentation">
        <button type="button" class="absolute inset-0 bg-ink/40 motion-safe:animate-[angadi-fade-in_.2s_ease-out]" [attr.aria-label]="'skinB.menu.close' | translate" (click)="ui.closeAll()"></button>
        <nav
          #menuPanel
          id="b-menu"
          tabindex="-1"
          role="dialog"
          aria-modal="true"
          [attr.aria-label]="'skinB.menu.title' | translate"
          class="absolute inset-y-0 right-0 flex w-full max-w-sm flex-col bg-canvas text-ink shadow-2xl outline-none motion-safe:animate-[angadi-slide-in_.3s_ease-out]"
        >
          <div class="flex h-16 items-center justify-between border-b border-line px-6">
            <span class="font-heading text-lg">{{ 'skinB.menu.title' | translate }}</span>
            <button type="button" class="grid size-10 place-items-center text-muted hover:text-ink" [attr.aria-label]="'skinB.menu.close' | translate" (click)="ui.closeAll()">
              <svg lucideX [size]="22" [strokeWidth]="1.5"></svg>
            </button>
          </div>
          <ul class="flex-1 overflow-y-auto px-6 py-6">
            <li><a routerLink="/" (click)="ui.closeAll()" class="block py-2.5 font-heading text-2xl transition-colors hover:text-accent">{{ 'storefront.nav.home' | translate }}</a></li>
            <li><a routerLink="/products" (click)="ui.closeAll()" class="block py-2.5 font-heading text-2xl transition-colors hover:text-accent">{{ 'storefront.nav.allProducts' | translate }}</a></li>
            @for (c of catalog.topCategories(); track c.id) {
              <li>
                <a routerLink="/products" [queryParams]="{ category: c.slug }" (click)="ui.closeAll()" class="block py-2.5 font-heading text-2xl transition-colors hover:text-accent">{{ c.name | localize }}</a>
              </li>
            }
          </ul>
          <div class="space-y-5 border-t border-line px-6 py-6">
            <button type="button" class="inline-flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.15em] hover:text-accent" (click)="openAccount()">
              <svg lucideUserRound [size]="18" [strokeWidth]="1.5"></svg>{{ 'storefront.account.open' | translate }}
            </button>
            <div><app-language-switcher /></div>
          </div>
        </nav>
      </div>
    }

    <app-base-cart-drawer />
  `,
})
export class BHeaderComponent {
  protected readonly tenant = inject(TenantConfigService);
  protected readonly catalog = inject(CatalogStore);
  protected readonly cart = inject(CartStore);
  protected readonly wishlist = inject(WishlistStore);
  protected readonly ui = inject(BUiStore);
  private readonly account = inject(AccountPromptStore);
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('q');
  private readonly menuPanel = viewChild<ElementRef<HTMLElement>>('menuPanel');

  protected readonly dark = computed(() => this.ui.darkHeader() && !this.ui.searchOpen());

  constructor() {
    // Focus the field / panel as soon as an overlay opens.
    effect(() => this.searchInput()?.nativeElement.focus());
    effect(() => this.menuPanel()?.nativeElement.focus());
    // Any navigation closes the overlays.
    inject(Router)
      .events.pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.ui.closeAll());
  }

  protected submitSearch(event: Event, term: string): void {
    event.preventDefault();
    this.ui.closeAll();
    void this.catalog.search(term);
  }

  protected openAccount(): void {
    this.ui.closeAll();
    this.account.open('account');
  }
}
