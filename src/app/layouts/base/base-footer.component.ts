import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideAtSign, LucideClock, LucideMail, LucideMapPin, LucideMessageCircle, LucidePhone } from '@lucide/angular';
import { ShopConfigService } from '../../core/config/shop-config.service';
import { CatalogStore } from '../../core/stores/catalog.store';
import { TenantConfigService } from '../../core/tenant/tenant-config.service';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';

/** Neutral footer: brand, categories, contact details, hours, social links, optional credit. */
@Component({
  selector: 'app-base-footer',
  imports: [RouterLink, TranslatePipe, LocalizePipe, LucideMapPin, LucidePhone, LucideMail, LucideMessageCircle, LucideClock, LucideAtSign],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (shop.config(); as cfg) {
      <footer class="mt-16 border-t border-line bg-surface">
        <div class="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1.2fr]">
          <div>
            <a routerLink="/" class="inline-flex items-center gap-2.5">
              <img [src]="cfg.branding.logoUrl" alt="" width="36" height="36" class="size-9 rounded-shop" />
              <span class="font-heading text-lg font-semibold text-ink">{{ cfg.name | localize }}</span>
            </a>
            <p class="mt-3 max-w-sm text-sm leading-relaxed text-muted">{{ cfg.tagline | localize }}</p>
            @if (socials().length) {
              <ul class="mt-5 flex flex-wrap gap-2" [attr.aria-label]="'storefront.footer.follow' | translate">
                @for (s of socials(); track s.key) {
                  <li>
                    <a [href]="s.url" target="_blank" rel="noopener noreferrer" class="inline-flex h-9 items-center gap-1.5 rounded-btn border border-line px-3 text-xs font-medium text-muted hover:border-primary hover:text-ink">
                      <svg lucideAtSign [size]="14"></svg>{{ 'storefront.footer.social.' + s.key | translate }}
                    </a>
                  </li>
                }
              </ul>
            }
          </div>

          <nav [attr.aria-label]="'storefront.footer.shop' | translate">
            <h2 class="text-sm font-semibold uppercase tracking-wider text-ink">{{ 'storefront.footer.shop' | translate }}</h2>
            <ul class="mt-4 space-y-2.5 text-sm">
              <li><a routerLink="/products" class="text-muted hover:text-ink">{{ 'storefront.nav.allProducts' | translate }}</a></li>
              @for (c of catalog.topCategories(); track c.id) {
                <li><a routerLink="/products" [queryParams]="{ category: c.slug }" class="text-muted hover:text-ink">{{ c.name | localize }}</a></li>
              }
            </ul>
          </nav>

          <div>
            <h2 class="text-sm font-semibold uppercase tracking-wider text-ink">{{ 'storefront.footer.contact' | translate }}</h2>
            <ul class="mt-4 space-y-3 text-sm text-muted">
              <li class="flex gap-2.5"><svg lucideMapPin [size]="18" class="mt-0.5 shrink-0 text-primary"></svg><span>{{ cfg.contact.address | localize }}</span></li>
              <li class="flex gap-2.5"><svg lucidePhone [size]="18" class="mt-0.5 shrink-0 text-primary"></svg><a [href]="'tel:' + telHref()" class="hover:text-ink">{{ cfg.contact.phone }}</a></li>
              <li class="flex gap-2.5"><svg lucideMessageCircle [size]="18" class="mt-0.5 shrink-0 text-primary"></svg><a [href]="'https://wa.me/' + cfg.contact.whatsapp" target="_blank" rel="noopener noreferrer" class="hover:text-ink">{{ 'storefront.footer.whatsapp' | translate }}</a></li>
              <li class="flex gap-2.5"><svg lucideMail [size]="18" class="mt-0.5 shrink-0 text-primary"></svg><a [href]="'mailto:' + cfg.contact.email" class="break-all hover:text-ink">{{ cfg.contact.email }}</a></li>
              @if (cfg.contact.hours) {
                <li class="flex gap-2.5"><svg lucideClock [size]="18" class="mt-0.5 shrink-0 text-primary"></svg><span>{{ cfg.contact.hours | localize }}</span></li>
              }
            </ul>
          </div>
        </div>
        <div class="border-t border-line">
          <div class="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-5 text-xs text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p>{{ 'storefront.footer.copyright' | translate: { year: year, shop: tenant.config()?.brand_name } }}</p>
            @if (cfg.storefront.showFooterCredit) {
              <p>{{ 'storefront.footer.credit' | translate }}</p>
            }
          </div>
        </div>
      </footer>
    }
  `,
})
export class BaseFooterComponent {
  protected readonly shop = inject(ShopConfigService);
  protected readonly tenant = inject(TenantConfigService);
  protected readonly catalog = inject(CatalogStore);
  protected readonly year = new Date().getFullYear();

  protected readonly telHref = computed(() => (this.shop.config()?.contact.phone ?? '').replace(/[^+\d]/g, ''));
  protected readonly socials = computed(() => {
    const social = this.shop.config()?.social ?? {};
    return (['instagram', 'facebook', 'youtube', 'x'] as const)
      .filter((key) => !!social[key])
      .map((key) => ({ key, url: social[key]! }));
  });
}
