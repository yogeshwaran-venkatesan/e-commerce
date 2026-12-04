import { booleanAttribute, ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideAtSign, LucideClock, LucideMail, LucideMapPin, LucideMessageCircle, LucidePhone } from '@lucide/angular';
import { ShopConfigService } from '../../core/config/shop-config.service';
import { CatalogStore } from '../../core/stores/catalog.store';
import { ShopPagesStore } from '../../core/stores/shop-pages.store';
import { TenantConfigService } from '../../core/tenant/tenant-config.service';
import { LanguageSwitcher } from '../../shared/components/language-switcher/language-switcher';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';

export type FooterTone = 'light' | 'dark' | 'canvas';

const TONES: Record<FooterTone, { root: string; muted: string; heading: string; line: string; chip: string }> = {
  light: { root: 'bg-surface text-ink border-t border-line', muted: 'text-muted', heading: 'text-ink', line: 'border-line', chip: 'border-line text-muted hover:text-ink' },
  canvas: { root: 'bg-canvas text-ink border-t border-line', muted: 'text-muted', heading: 'text-ink', line: 'border-line', chip: 'border-line text-muted hover:text-ink' },
  dark: {
    root: 'bg-primary text-primary-contrast',
    muted: 'text-primary-contrast/70',
    heading: 'text-primary-contrast',
    line: 'border-primary-contrast/15',
    chip: 'border-primary-contrast/25 text-primary-contrast/80 hover:text-primary-contrast',
  },
};

/**
 * Footer shared by the layout skins (each skin wraps it with its own tone).
 * Brand + tagline, social links, categories, contact (address, phone, WhatsApp,
 * email, hours), language switcher, copyright, links to the shop's published policy pages
 * (ShopPagesStore) and the optional credit — all from config / the shop's data.
 */
@Component({
  selector: 'app-skin-footer',
  imports: [RouterLink, TranslatePipe, LocalizePipe, LanguageSwitcher, LucideMapPin, LucidePhone, LucideMail, LucideMessageCircle, LucideClock, LucideAtSign],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (shop.config(); as cfg) {
      <footer [class]="tone().root" [class.mt-16]="!flush()">
        <div class="mx-auto grid gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1.2fr]" [class.max-w-7xl]="!wide()" [class.max-w-screen-2xl]="wide()">
          <div>
            <a routerLink="/" class="inline-flex items-center gap-2.5">
              <img [src]="cfg.branding.logoUrl" alt="" width="36" height="36" class="size-9 rounded-shop" />
              <span class="font-heading text-lg font-semibold" [class]="tone().heading">{{ cfg.name | localize }}</span>
            </a>
            <p class="mt-3 max-w-sm text-sm leading-relaxed" [class]="tone().muted">{{ cfg.tagline | localize }}</p>
            @if (socials().length) {
              <ul class="mt-5 flex flex-wrap gap-2" [attr.aria-label]="'storefront.footer.follow' | translate">
                @for (s of socials(); track s.key) {
                  <li>
                    <a [href]="s.url" target="_blank" rel="noopener noreferrer" class="inline-flex h-9 items-center gap-1.5 rounded-btn border px-3 text-xs font-medium transition-colors" [class]="tone().chip">
                      <svg lucideAtSign [size]="14"></svg>{{ 'storefront.footer.social.' + s.key | translate }}
                    </a>
                  </li>
                }
              </ul>
            }
            <div class="mt-5 max-w-fit"><app-language-switcher /></div>
          </div>

          <nav [attr.aria-label]="'storefront.footer.shop' | translate">
            <h2 class="text-sm font-semibold uppercase tracking-wider" [class]="tone().heading">{{ 'storefront.footer.shop' | translate }}</h2>
            <ul class="mt-4 space-y-2.5 text-sm">
              <li><a routerLink="/products" class="hover:underline" [class]="tone().muted">{{ 'storefront.nav.allProducts' | translate }}</a></li>
              @for (c of catalog.topCategories(); track c.id) {
                <li><a routerLink="/products" [queryParams]="{ category: c.slug }" class="hover:underline" [class]="tone().muted">{{ c.name | localize }}</a></li>
              }
            </ul>
          </nav>

          <div>
            <h2 class="text-sm font-semibold uppercase tracking-wider" [class]="tone().heading">{{ 'storefront.footer.contact' | translate }}</h2>
            <ul class="mt-4 space-y-3 text-sm" [class]="tone().muted">
              <li class="flex gap-2.5"><svg lucideMapPin [size]="18" class="mt-0.5 shrink-0"></svg><span>{{ cfg.contact.address | localize }}</span></li>
              <li class="flex gap-2.5"><svg lucidePhone [size]="18" class="mt-0.5 shrink-0"></svg><a [href]="'tel:' + telHref()" class="hover:underline">{{ cfg.contact.phone }}</a></li>
              <li class="flex gap-2.5"><svg lucideMessageCircle [size]="18" class="mt-0.5 shrink-0"></svg><a [href]="'https://wa.me/' + cfg.contact.whatsapp" target="_blank" rel="noopener noreferrer" class="hover:underline">{{ 'storefront.footer.whatsapp' | translate }}</a></li>
              <li class="flex gap-2.5"><svg lucideMail [size]="18" class="mt-0.5 shrink-0"></svg><a [href]="'mailto:' + cfg.contact.email" class="break-all hover:underline">{{ cfg.contact.email }}</a></li>
              @if (cfg.contact.hours) {
                <li class="flex gap-2.5"><svg lucideClock [size]="18" class="mt-0.5 shrink-0"></svg><span>{{ cfg.contact.hours | localize }}</span></li>
              }
            </ul>
          </div>
        </div>
        <div class="border-t" [class]="tone().line">
          <div [class.max-w-7xl]="!wide()" [class.max-w-screen-2xl]="wide()" class="mx-auto flex flex-col gap-2 px-4 py-5 text-xs sm:flex-row sm:items-center sm:justify-between sm:px-6" [class]="tone().muted">
            <p>{{ 'storefront.footer.copyright' | translate: { year: year, shop: tenant.config()?.brand_name } }}</p>
            @if (pages.links().length) {
              <nav [attr.aria-label]="'postPurchase.pages.footerNav' | translate">
                <ul class="flex flex-wrap gap-x-4 gap-y-1">
                  @for (l of pages.links(); track l.slug) {
                    <li><a [routerLink]="['/pages', l.slug]" class="hover:underline">{{ l.title | localize }}</a></li>
                  }
                </ul>
              </nav>
            }
            @if (cfg.storefront.showFooterCredit) {
              <p>{{ 'storefront.footer.credit' | translate }}</p>
            }
          </div>
        </div>
      </footer>
    }
  `,
})
export class SkinFooterComponent {
  readonly toneName = input<FooterTone>('light', { alias: 'tone' });
  /** Drop the top margin when the page ends in a full-bleed band (D, E). */
  readonly flush = input(false, { transform: booleanAttribute });
  /** Match skins whose content is 1536 px wide (Layout A) instead of 1280 px. */
  readonly wide = input(false, { transform: booleanAttribute });
  protected readonly tone = computed(() => TONES[this.toneName()]);
  protected readonly shop = inject(ShopConfigService);
  protected readonly tenant = inject(TenantConfigService);
  protected readonly catalog = inject(CatalogStore);
  protected readonly pages = inject(ShopPagesStore);
  protected readonly year = new Date().getFullYear();

  constructor() {
    void this.pages.loadLinks();
  }
  protected readonly telHref = computed(() => (this.shop.config()?.contact.phone ?? '').replace(/[^+\d]/g, ''));
  protected readonly socials = computed(() => {
    const social = this.shop.config()?.social ?? {};
    return (['instagram', 'facebook', 'youtube', 'x'] as const).filter((key) => !!social[key]).map((key) => ({ key, url: social[key]! }));
  });
}
