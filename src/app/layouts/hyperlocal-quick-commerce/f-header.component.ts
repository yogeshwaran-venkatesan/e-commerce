import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideMenu, LucideShoppingBag, LucideX } from '@lucide/angular';
import { CartStore } from '../../core/stores/cart.store';
import { CatalogStore } from '../../core/stores/catalog.store';
import { TenantConfigService } from '../../core/tenant/tenant-config.service';
import { LanguageSwitcher } from '../../shared/components/language-switcher/language-switcher';
import { BaseCartDrawerComponent } from '../base/base-cart-drawer.component';
import { AccountPromptStore } from '../shared/account-prompt.component';

/**
 * Layout F header (prototype F): clean white bar — brand left, centred page links
 * (Home · Products · Categories), right Log in + accent "Sign up" pill, language
 * switcher and cart badge. Mobile: menu button reveals links + language switcher.
 */
@Component({
  selector: 'app-f-header',
  imports: [RouterLink, RouterLinkActive, TranslatePipe, LanguageSwitcher, BaseCartDrawerComponent, LucideShoppingBag, LucideMenu, LucideX],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'menuOpen.set(false)' },
  template: `
    <header class="sticky top-0 z-40 border-b border-line bg-surface/95 backdrop-blur supports-[backdrop-filter]:bg-surface/85">
      <div class="mx-auto grid h-16 max-w-7xl grid-cols-[1fr_auto] items-center gap-3 px-4 sm:px-6 md:grid-cols-[1fr_auto_1fr]">
        <a routerLink="/" class="flex min-w-0 items-center gap-2.5">
          @if (tenant.config(); as t) {
            <img [src]="t.logo_url" alt="" width="34" height="34" class="size-[34px] shrink-0 rounded-full" />
            <span class="truncate font-heading text-lg font-bold tracking-tight text-ink">{{ t.brand_name }}</span>
          }
        </a>

        <nav class="hidden md:block" [attr.aria-label]="'skinF.nav.label' | translate">
          <ul class="flex items-center gap-1 text-sm">
            <li>
              <a routerLink="/" routerLinkActive="!text-ink font-semibold" [routerLinkActiveOptions]="{ exact: true }" class="rounded-full px-3.5 py-2 text-muted transition-colors hover:text-ink">
                {{ 'storefront.nav.home' | translate }}
              </a>
            </li>
            <li>
              <a routerLink="/products" [class]="onProducts() && !catalog.query().category ? 'font-semibold text-ink' : 'text-muted'" class="rounded-full px-3.5 py-2 transition-colors hover:text-ink">
                {{ 'skinF.nav.products' | translate }}
              </a>
            </li>
            <li>
              <a routerLink="/products" fragment="f-categories" [class]="onProducts() && catalog.query().category ? 'font-semibold text-ink' : 'text-muted'" class="rounded-full px-3.5 py-2 transition-colors hover:text-ink">
                {{ 'storefront.nav.categories' | translate }}
              </a>
            </li>
          </ul>
        </nav>

        <div class="flex items-center justify-end gap-1.5 sm:gap-2">
          <div class="hidden lg:block"><app-language-switcher /></div>
          <button type="button" class="hidden h-9 rounded-full px-3 text-sm font-medium text-ink transition-colors hover:bg-canvas sm:inline-flex sm:items-center" (click)="account.open('signin')">
            {{ 'storefront.account.login' | translate }}
          </button>
          <button
            type="button"
            class="hidden h-9 items-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-contrast shadow-sm shadow-primary/30 transition-[transform,opacity] hover:opacity-90 active:scale-95 sm:inline-flex"
            (click)="account.open('signup')"
          >
            {{ 'storefront.account.signup' | translate }}
          </button>
          <button
            type="button"
            class="relative grid size-10 place-items-center rounded-full text-ink transition-colors hover:bg-canvas"
            [attr.aria-label]="'storefront.cart.open' | translate: { count: cart.count() }"
            (click)="cart.openDrawer()"
          >
            <svg lucideShoppingBag [size]="21"></svg>
            @if (cart.count() > 0) {
              <span class="absolute right-0 top-0 grid min-w-[18px] place-items-center rounded-full bg-primary px-1 text-[10px] font-bold leading-[18px] text-primary-contrast tabular-nums">
                {{ cart.count() > 99 ? '99+' : cart.count() }}
              </span>
            }
          </button>
          <button
            type="button"
            class="grid size-10 place-items-center rounded-full text-ink hover:bg-canvas md:hidden"
            [attr.aria-expanded]="menuOpen()"
            aria-controls="f-mobile-nav"
            [attr.aria-label]="(menuOpen() ? 'storefront.nav.closeMenu' : 'storefront.nav.openMenu') | translate"
            (click)="menuOpen.set(!menuOpen())"
          >
            @if (menuOpen()) {
              <svg lucideX [size]="21"></svg>
            } @else {
              <svg lucideMenu [size]="21"></svg>
            }
          </button>
        </div>
      </div>

      @if (menuOpen()) {
        <div id="f-mobile-nav" class="border-t border-line bg-surface px-4 pb-5 pt-3 motion-safe:animate-[angadi-slide-down_.18s_ease-out] md:hidden">
          <ul class="grid gap-1">
            <li><a routerLink="/" (click)="menuOpen.set(false)" class="block rounded-btn px-3 py-2.5 text-ink hover:bg-canvas">{{ 'storefront.nav.home' | translate }}</a></li>
            <li><a routerLink="/products" (click)="menuOpen.set(false)" class="block rounded-btn px-3 py-2.5 text-ink hover:bg-canvas">{{ 'skinF.nav.products' | translate }}</a></li>
            <li><a routerLink="/products" fragment="f-categories" (click)="menuOpen.set(false)" class="block rounded-btn px-3 py-2.5 text-ink hover:bg-canvas">{{ 'storefront.nav.categories' | translate }}</a></li>
          </ul>
          <div class="mt-3 flex gap-2 sm:hidden">
            <button type="button" class="h-10 flex-1 rounded-full border border-line text-sm font-medium text-ink" (click)="openAccount('signin')">{{ 'storefront.account.login' | translate }}</button>
            <button type="button" class="h-10 flex-1 rounded-full bg-primary text-sm font-semibold text-primary-contrast" (click)="openAccount('signup')">{{ 'storefront.account.signup' | translate }}</button>
          </div>
          <div class="mt-4"><app-language-switcher /></div>
        </div>
      }
    </header>

    <app-base-cart-drawer />
  `,
})
export class FHeaderComponent {
  protected readonly tenant = inject(TenantConfigService);
  protected readonly catalog = inject(CatalogStore);
  protected readonly cart = inject(CartStore);
  protected readonly account = inject(AccountPromptStore);
  protected readonly menuOpen = signal(false);
  private readonly router = inject(Router);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  protected readonly onProducts = computed(() => this.url().startsWith('/products'));

  protected openAccount(mode: 'signin' | 'signup'): void {
    this.menuOpen.set(false);
    this.account.open(mode);
  }
}
