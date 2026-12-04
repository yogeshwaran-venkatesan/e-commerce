import { ChangeDetectionStrategy, Component, PLATFORM_ID, ViewEncapsulation, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Meta } from '@angular/platform-browser';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import {
  LucideFileText,
  LucideFolderTree,
  LucideImage,
  LucideLayoutDashboard,
  LucideLoaderCircle,
  LucideLogOut,
  LucideMenu,
  LucidePackage,
  LucideRefreshCw,
  LucideRotateCcw,
  LucideSettings,
  LucideShoppingBag,
  LucideStar,
  LucideStore,
  LucideTicketPercent,
  LucideUsers,
  LucideX,
} from '@lucide/angular';
import { AuthService } from '../../core/auth/auth.service';
import { ShopConfigService } from '../../core/config/shop-config.service';
import { LanguageService } from '../../core/i18n/language.service';
import { LanguageSwitcher } from '../../shared/components/language-switcher/language-switcher';
import { AdminI18n } from './admin-i18n';
import { AdminContext } from './data/admin-context';

type NavIcon = 'dashboard' | 'orders' | 'returns' | 'products' | 'stock' | 'categories' | 'reviews' | 'coupons' | 'banners' | 'pages' | 'staff' | 'settings';
interface NavItem {
  path: string;
  key: NavIcon;
  ownerOnly: boolean;
}

const NAV: NavItem[] = [
  { path: '/admin', key: 'dashboard', ownerOnly: false },
  { path: '/admin/orders', key: 'orders', ownerOnly: false },
  { path: '/admin/returns', key: 'returns', ownerOnly: false },
  { path: '/admin/products', key: 'products', ownerOnly: false },
  { path: '/admin/stock', key: 'stock', ownerOnly: false },
  { path: '/admin/categories', key: 'categories', ownerOnly: false },
  { path: '/admin/reviews', key: 'reviews', ownerOnly: false },
  { path: '/admin/coupons', key: 'coupons', ownerOnly: true },
  { path: '/admin/banners', key: 'banners', ownerOnly: true },
  { path: '/admin/pages', key: 'pages', ownerOnly: true },
  { path: '/admin/staff', key: 'staff', ownerOnly: true },
  { path: '/admin/settings', key: 'settings', ownerOnly: true },
];

/**
 * Admin panel frame (/admin/**): side navigation (owner-only sections hidden from staff),
 * shop name + role, language switcher, links back to the storefront and sign out.
 * Not indexed by search engines. Pages render inside <router-outlet>.
 */
@Component({
  selector: 'app-admin-shell',
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    TranslatePipe,
    LanguageSwitcher,
    LucideFileText,
    LucideFolderTree,
    LucideImage,
    LucideLayoutDashboard,
    LucideLoaderCircle,
    LucideLogOut,
    LucideMenu,
    LucidePackage,
    LucideRefreshCw,
    LucideRotateCcw,
    LucideSettings,
    LucideShoppingBag,
    LucideStar,
    LucideStore,
    LucideTicketPercent,
    LucideUsers,
    LucideX,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  styleUrl: './admin.css',
  template: `
    <div class="min-h-dvh bg-canvas text-ink">
      <a href="#adm-main" class="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 adm-btn">{{ 'admin.shell.skip' | translate }}</a>

      <!-- Top bar -->
      <header class="adm-no-print sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-surface px-3 sm:px-5">
        <button type="button" class="adm-btn adm-btn-sm lg:hidden" [attr.aria-expanded]="menuOpen()" aria-controls="adm-nav"
                [attr.aria-label]="(menuOpen() ? 'admin.shell.closeMenu' : 'admin.shell.openMenu') | translate" (click)="menuOpen.set(!menuOpen())">
          @if (menuOpen()) { <svg lucideX [size]="18"></svg> } @else { <svg lucideMenu [size]="18"></svg> }
        </button>
        <div class="min-w-0 flex-1">
          <p class="truncate font-heading text-base font-bold">{{ shopName() }}</p>
          <p class="truncate text-xs text-muted">
            {{ 'admin.shell.title' | translate }}
            @if (auth.adminRole(); as role) { · {{ 'admin.roles.' + role | translate }} }
          </p>
        </div>
        <app-language-switcher class="hidden sm:block" />
        <a routerLink="/" class="adm-btn adm-btn-sm" [attr.aria-label]="'admin.shell.viewStore' | translate">
          <svg lucideStore [size]="16"></svg><span class="hidden md:inline">{{ 'admin.shell.viewStore' | translate }}</span>
        </a>
        <button type="button" class="adm-btn adm-btn-sm" (click)="signOut()" [attr.aria-label]="'admin.shell.signOut' | translate">
          <svg lucideLogOut [size]="16"></svg><span class="hidden md:inline">{{ 'admin.shell.signOut' | translate }}</span>
        </button>
      </header>

      <div class="flex">
        <!-- Side navigation -->
        <nav id="adm-nav" [attr.aria-label]="'admin.shell.nav' | translate"
             class="adm-no-print fixed inset-y-0 left-0 top-14 z-20 w-60 shrink-0 overflow-y-auto border-r border-line bg-surface p-3 transition-transform lg:sticky lg:h-[calc(100dvh-3.5rem)] lg:translate-x-0"
             [class]="menuOpen() ? 'translate-x-0' : '-translate-x-full'">
          <ul class="grid gap-1">
            @for (item of nav(); track item.path) {
              <li>
                <a [routerLink]="item.path" routerLinkActive="bg-primary/10 text-primary" [routerLinkActiveOptions]="{ exact: item.path === '/admin' }"
                   class="flex min-h-10 items-center gap-3 rounded-btn px-3 text-sm font-semibold text-ink hover:bg-canvas">
                  @switch (item.key) {
                    @case ('dashboard') { <svg lucideLayoutDashboard [size]="18"></svg> }
                    @case ('orders') { <svg lucideShoppingBag [size]="18"></svg> }
                    @case ('returns') { <svg lucideRotateCcw [size]="18"></svg> }
                    @case ('products') { <svg lucidePackage [size]="18"></svg> }
                    @case ('stock') { <svg lucideRefreshCw [size]="18"></svg> }
                    @case ('categories') { <svg lucideFolderTree [size]="18"></svg> }
                    @case ('reviews') { <svg lucideStar [size]="18"></svg> }
                    @case ('coupons') { <svg lucideTicketPercent [size]="18"></svg> }
                    @case ('banners') { <svg lucideImage [size]="18"></svg> }
                    @case ('pages') { <svg lucideFileText [size]="18"></svg> }
                    @case ('staff') { <svg lucideUsers [size]="18"></svg> }
                    @case ('settings') { <svg lucideSettings [size]="18"></svg> }
                  }
                  {{ 'admin.nav.' + item.key | translate }}
                </a>
              </li>
            }
          </ul>
          <app-language-switcher class="mt-4 block sm:hidden" />
        </nav>
        @if (menuOpen()) {
          <button type="button" class="adm-no-print fixed inset-0 top-14 z-10 bg-ink/30 lg:hidden" tabindex="-1"
                  [attr.aria-label]="'admin.shell.closeMenu' | translate" (click)="menuOpen.set(false)"></button>
        }

        <main id="adm-main" class="min-w-0 flex-1 px-3 py-5 sm:px-6 lg:px-8">
          @if (i18n.ready() && authReady()) {
            <router-outlet />
          } @else {
            <div class="grid min-h-[40vh] place-items-center text-muted" role="status">
              <svg lucideLoaderCircle [size]="28" class="animate-spin"></svg>
            </div>
          }
        </main>
      </div>
    </div>
  `,
})
export class AdminShellComponent {
  protected readonly auth = inject(AuthService);
  protected readonly i18n = inject(AdminI18n);
  private readonly ctx = inject(AdminContext);
  private readonly shop = inject(ShopConfigService);
  private readonly language = inject(LanguageService);
  private readonly router = inject(Router);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly menuOpen = signal(false);
  /** The session only exists in the browser: the server renders the frame + a spinner. */
  protected readonly authReady = signal(false);
  protected readonly nav = computed(() => NAV.filter((n) => !n.ownerOnly || this.auth.isOwner()));
  protected readonly shopName = computed(() => this.language.text(this.shop.config()?.name));

  constructor() {
    inject(Meta).updateTag({ name: 'robots', content: 'noindex, nofollow' });
    this.router.events.pipe(takeUntilDestroyed()).subscribe((e) => {
      if (e instanceof NavigationEnd) this.menuOpen.set(false);
    });
    if (this.isBrowser) {
      void this.auth.ready.then(() => {
        this.authReady.set(true);
        void this.ctx.refreshPlan();
      });
    }
  }

  protected async signOut(): Promise<void> {
    await this.auth.signOut();
    await this.router.navigateByUrl('/admin/login');
  }
}
