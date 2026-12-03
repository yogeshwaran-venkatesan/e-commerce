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
 * Layout D header (prototype D): dark espresso bar that flows into the cinematic
 * hero — wordmark left, centred links (Home · Products · Story), right the
 * language switcher, "Log in" and a gold "Sign up" pill, plus the cart badge.
 */
@Component({
  selector: 'app-d-header',
  imports: [RouterLink, RouterLinkActive, TranslatePipe, LanguageSwitcher, BaseCartDrawerComponent, LucideShoppingBag, LucideMenu, LucideX],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'menuOpen.set(false)' },
  template: `
    <header class="sticky top-0 z-40 bg-primary/95 text-primary-contrast backdrop-blur supports-[backdrop-filter]:bg-primary/85">
      <div class="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6 lg:px-8">
        <a routerLink="/" class="flex min-w-0 items-center gap-2.5">
          @if (tenant.config(); as t) {
            <img [src]="t.logo_url" alt="" width="30" height="30" class="size-[30px] shrink-0 rounded-full" />
            <span class="truncate font-heading text-xl font-semibold tracking-tight">{{ t.brand_name }}</span>
          }
        </a>

        <nav class="mx-auto hidden md:block" [attr.aria-label]="'skinD.nav.label' | translate">
          <ul class="flex items-center gap-8 text-sm">
            <li>
              <a routerLink="/" routerLinkActive="!text-primary-contrast" [routerLinkActiveOptions]="{ exact: true }" class="text-primary-contrast/70 transition-colors hover:text-primary-contrast">{{ 'storefront.nav.home' | translate }}</a>
            </li>
            <li>
              <a routerLink="/products" routerLinkActive="!text-primary-contrast" class="text-primary-contrast/70 transition-colors hover:text-primary-contrast">{{ 'skinD.nav.products' | translate }}</a>
            </li>
            <li>
              <a routerLink="/" fragment="story" class="text-primary-contrast/70 transition-colors hover:text-primary-contrast">{{ 'skinD.nav.story' | translate }}</a>
            </li>
          </ul>
        </nav>

        <div class="ml-auto flex items-center gap-2 md:ml-0">
          <div class="hidden text-ink lg:block"><app-language-switcher /></div>
          <button type="button" class="hidden h-9 rounded-btn px-4 text-sm text-primary-contrast/85 transition-colors hover:bg-primary-contrast/10 hover:text-primary-contrast sm:inline-flex sm:items-center" (click)="account.open('signin')">
            {{ 'storefront.account.login' | translate }}
          </button>
          <button type="button" class="hidden h-9 items-center rounded-btn bg-accent px-4 text-sm font-semibold text-accent-contrast transition-transform hover:-translate-y-px sm:inline-flex" (click)="account.open('signup')">
            {{ 'storefront.account.signup' | translate }}
          </button>
          <button type="button" class="relative grid size-10 place-items-center rounded-full transition-colors hover:bg-primary-contrast/10" [attr.aria-label]="'storefront.cart.open' | translate: { count: cart.count() }" (click)="cart.openDrawer()">
            <svg lucideShoppingBag [size]="21"></svg>
            @if (cart.count() > 0) {
              <span class="absolute right-0.5 top-0.5 grid min-w-[18px] place-items-center rounded-full bg-accent px-1 text-[10px] font-bold leading-[18px] text-accent-contrast tabular-nums">
                {{ cart.count() > 99 ? '99+' : cart.count() }}
              </span>
            }
          </button>
          <button
            type="button"
            class="grid size-10 place-items-center rounded-full hover:bg-primary-contrast/10 lg:hidden"
            [attr.aria-expanded]="menuOpen()"
            aria-controls="d-mobile-nav"
            [attr.aria-label]="(menuOpen() ? 'storefront.nav.closeMenu' : 'storefront.nav.openMenu') | translate"
            (click)="menuOpen.set(!menuOpen())"
          >
            @if (menuOpen()) {
              <svg lucideX [size]="22"></svg>
            } @else {
              <svg lucideMenu [size]="22"></svg>
            }
          </button>
        </div>
      </div>

      @if (menuOpen()) {
        <div id="d-mobile-nav" class="border-t border-primary-contrast/10 px-4 pb-5 pt-3 motion-safe:animate-[angadi-slide-down_.18s_ease-out] lg:hidden">
          <ul class="grid gap-1">
            <li><a routerLink="/" (click)="menuOpen.set(false)" class="block rounded-card px-3 py-2.5 hover:bg-primary-contrast/10">{{ 'storefront.nav.home' | translate }}</a></li>
            <li><a routerLink="/products" (click)="menuOpen.set(false)" class="block rounded-card px-3 py-2.5 hover:bg-primary-contrast/10">{{ 'skinD.nav.products' | translate }}</a></li>
            <li><a routerLink="/" fragment="story" (click)="menuOpen.set(false)" class="block rounded-card px-3 py-2.5 hover:bg-primary-contrast/10">{{ 'skinD.nav.story' | translate }}</a></li>
          </ul>
          <div class="mt-4 flex gap-2 sm:hidden">
            <button type="button" class="h-10 flex-1 rounded-btn border border-primary-contrast/25 text-sm" (click)="menuOpen.set(false); account.open('signin')">{{ 'storefront.account.login' | translate }}</button>
            <button type="button" class="h-10 flex-1 rounded-btn bg-accent text-sm font-semibold text-accent-contrast" (click)="menuOpen.set(false); account.open('signup')">{{ 'storefront.account.signup' | translate }}</button>
          </div>
          <div class="mt-4 text-ink"><app-language-switcher /></div>
        </div>
      }
    </header>

    <app-base-cart-drawer />
  `,
})
export class DHeaderComponent {
  protected readonly tenant = inject(TenantConfigService);
  protected readonly cart = inject(CartStore);
  protected readonly account = inject(AccountPromptStore);
  protected readonly menuOpen = signal(false);
}
