import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideMenu, LucideShoppingBag, LucideX } from '@lucide/angular';
import { CartStore } from '../../core/stores/cart.store';
import { TenantConfigService } from '../../core/tenant/tenant-config.service';
import { LanguageSwitcher } from '../../shared/components/language-switcher/language-switcher';
import { BaseCartDrawerComponent } from '../base/base-cart-drawer.component';
import { AccountPromptStore } from '../shared/account-prompt.component';

/**
 * Layout E header (prototype E): light bar — brand left, centred links
 * (Home · Build your box · Plans), right: language, "Log in" text link, solid
 * indigo "Sign up" pill and the cart. Mobile: menu button with the same links.
 */
@Component({
  selector: 'app-e-header',
  imports: [RouterLink, RouterLinkActive, TranslatePipe, LanguageSwitcher, BaseCartDrawerComponent, LucideMenu, LucideX, LucideShoppingBag],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'menuOpen.set(false)' },
  template: `
    <header class="sticky top-0 z-40 border-b border-line bg-surface/95 backdrop-blur supports-[backdrop-filter]:bg-surface/85">
      <div class="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6">
        <button
          type="button"
          class="-ml-2 grid size-10 place-items-center rounded-btn text-ink hover:bg-canvas md:hidden"
          [attr.aria-expanded]="menuOpen()"
          aria-controls="e-mobile-nav"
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
            <img [src]="t.logo_url" alt="" width="34" height="34" class="size-[34px] shrink-0 rounded-shop" />
            <span class="truncate font-heading text-lg font-bold tracking-tight text-ink">{{ t.brand_name }}</span>
          }
        </a>

        <nav class="mx-auto hidden md:block" [attr.aria-label]="'skinE.nav.label' | translate">
          <ul class="flex items-center gap-1 text-sm font-medium">
            <li>
              <a routerLink="/" routerLinkActive="!text-ink after:scale-x-100" [routerLinkActiveOptions]="{ exact: true }" class="relative inline-flex h-10 items-center px-3 text-muted transition-colors after:absolute after:inset-x-3 after:bottom-1 after:h-0.5 after:origin-left after:scale-x-0 after:rounded-full after:bg-accent after:transition-transform hover:text-ink">
                {{ 'storefront.nav.home' | translate }}
              </a>
            </li>
            <li>
              <a routerLink="/products" routerLinkActive="!text-ink after:scale-x-100" class="relative inline-flex h-10 items-center px-3 text-muted transition-colors after:absolute after:inset-x-3 after:bottom-1 after:h-0.5 after:origin-left after:scale-x-0 after:rounded-full after:bg-accent after:transition-transform hover:text-ink">
                {{ 'skinE.nav.build' | translate }}
              </a>
            </li>
            <li>
              <a routerLink="/" fragment="plans" class="inline-flex h-10 items-center px-3 text-muted transition-colors hover:text-ink">{{ 'skinE.nav.plans' | translate }}</a>
            </li>
          </ul>
        </nav>

        <div class="ml-auto flex items-center gap-1.5 md:ml-0">
          <div class="hidden xl:block"><app-language-switcher /></div>
          <button type="button" class="hidden h-10 items-center px-3 text-sm font-semibold text-ink hover:text-primary sm:inline-flex" (click)="account.open('signin')">
            {{ 'storefront.account.login' | translate }}
          </button>
          <button type="button" class="hidden h-10 items-center rounded-full bg-primary px-5 text-sm font-semibold text-primary-contrast shadow-sm transition-[opacity,transform] hover:opacity-90 active:scale-95 sm:inline-flex" (click)="account.open('signup')">
            {{ 'storefront.account.signup' | translate }}
          </button>
          <button type="button" class="relative grid size-10 place-items-center rounded-full text-ink transition-colors hover:bg-canvas" [attr.aria-label]="'storefront.cart.open' | translate: { count: cart.count() }" (click)="cart.openDrawer()">
            <svg lucideShoppingBag [size]="22"></svg>
            @if (cart.count() > 0) {
              <span class="absolute right-0 top-0 grid min-w-[18px] place-items-center rounded-full bg-accent px-1 text-[10px] font-bold leading-[18px] text-accent-contrast tabular-nums">
                {{ cart.count() > 99 ? '99+' : cart.count() }}
              </span>
            }
          </button>
        </div>
      </div>

      @if (menuOpen()) {
        <div id="e-mobile-nav" class="border-t border-line bg-surface px-4 pb-5 pt-3 md:hidden">
          <ul class="grid gap-1">
            <li><a routerLink="/" (click)="menuOpen.set(false)" class="block rounded-btn px-3 py-2.5 text-ink hover:bg-canvas">{{ 'storefront.nav.home' | translate }}</a></li>
            <li><a routerLink="/products" (click)="menuOpen.set(false)" class="block rounded-btn px-3 py-2.5 text-ink hover:bg-canvas">{{ 'skinE.nav.build' | translate }}</a></li>
            <li><a routerLink="/" fragment="plans" (click)="menuOpen.set(false)" class="block rounded-btn px-3 py-2.5 text-ink hover:bg-canvas">{{ 'skinE.nav.plans' | translate }}</a></li>
          </ul>
          <div class="mt-4 flex gap-2">
            <button type="button" class="h-11 flex-1 rounded-full border border-line text-sm font-semibold text-ink" (click)="openAccount('signin')">{{ 'storefront.account.login' | translate }}</button>
            <button type="button" class="h-11 flex-1 rounded-full bg-primary text-sm font-semibold text-primary-contrast" (click)="openAccount('signup')">{{ 'storefront.account.signup' | translate }}</button>
          </div>
          <div class="mt-4"><app-language-switcher /></div>
        </div>
      }
    </header>

    <app-base-cart-drawer />
  `,
})
export class EHeaderComponent {
  protected readonly tenant = inject(TenantConfigService);
  protected readonly cart = inject(CartStore);
  protected readonly account = inject(AccountPromptStore);
  protected readonly menuOpen = signal(false);

  protected openAccount(mode: 'signin' | 'signup'): void {
    this.menuOpen.set(false);
    this.account.open(mode);
  }
}
