import { ChangeDetectionStrategy, Component, effect, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { LucideArrowRight, LucideBadgePercent } from '@lucide/angular';
import { ShopConfigService } from '../../../core/config/shop-config.service';
import { LanguageService } from '../../../core/i18n/language.service';
import { CatalogStore } from '../../../core/stores/catalog.store';
import { OffersStore } from '../../../core/stores/offers.store';
import { AppHrefDirective } from '../../../shared/navigation/app-href.directive';
import { ProductImageComponent } from '../../../shared/components/product-image.component';
import { LocalizePipe } from '../../../shared/pipes/localize.pipe';
import { CouponCardComponent } from '../../../layouts/shared/coupon-card.component';

/**
 * Route "/offers" (every skin, theme tokens only): the shop's `offer` placement banners
 * and its public coupons (tap a code to copy it). Server-rendered and indexable.
 */
@Component({
  selector: 'app-offers-page',
  imports: [RouterLink, TranslatePipe, LocalizePipe, AppHrefDirective, ProductImageComponent, CouponCardComponent, LucideBadgePercent, LucideArrowRight],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <header>
        <h1 class="flex items-center gap-2 font-heading text-2xl font-bold text-ink sm:text-3xl">
          <svg lucideBadgePercent [size]="28" class="text-primary" aria-hidden="true"></svg>{{ 'engage.offers.pageTitle' | translate }}
        </h1>
        <p class="mt-1 text-sm text-muted">{{ 'engage.offers.intro' | translate }}</p>
      </header>

      @switch (offers.pageState()) {
        @case ('error') {
          <div class="mt-8 rounded-card border border-line bg-surface p-6 text-center">
            <p class="text-sm text-ink">{{ 'engage.offers.loadError' | translate }}</p>
            <button type="button" class="mt-4 inline-flex h-10 items-center rounded-btn border border-line px-5 text-sm font-semibold text-ink hover:bg-canvas" (click)="offers.loadPage()">
              {{ 'engage.offers.retry' | translate }}
            </button>
          </div>
        }
        @case ('ready') {
          @if (offers.offerBanners().length) {
            <section class="mt-8" aria-labelledby="offers-banners">
              <h2 id="offers-banners" class="sr-only">{{ 'engage.offers.banners' | translate }}</h2>
              <ul class="grid gap-4 sm:grid-cols-2">
                @for (b of offers.offerBanners(); track b.id; let i = $index) {
                  <li>
                    <a [appHref]="b.linkUrl ?? '/products'" class="group relative block overflow-hidden rounded-card border border-line bg-surface">
                      @if (b.imageUrl) {
                        <app-product-image [src]="b.imageUrl" alt="" ratio="video" [priority]="i < 2" sizes="(min-width: 640px) 480px, 100vw" boxClass="bg-canvas" imgClass="transition-transform duration-500 group-hover:scale-105" />
                      }
                      <span class="block p-4">
                        <span class="block font-heading text-lg font-semibold text-ink">{{ b.title | localize }}</span>
                        @if (b.subtitle) {
                          <span class="mt-0.5 block text-sm text-muted">{{ b.subtitle | localize }}</span>
                        }
                        <span class="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-primary">
                          {{ 'storefront.home.shopNow' | translate }}<svg lucideArrowRight [size]="15" aria-hidden="true"></svg>
                        </span>
                      </span>
                    </a>
                  </li>
                }
              </ul>
            </section>
          }

          @if (offers.coupons().length) {
            <ul class="mt-8 grid gap-3 md:grid-cols-2">
              @for (c of offers.coupons(); track c.code) {
                <li><app-coupon-card [coupon]="c" /></li>
              }
            </ul>
          } @else if (!offers.offerBanners().length) {
            <div class="mt-10 grid place-items-center rounded-card border border-dashed border-line bg-surface px-6 py-16 text-center">
              <p class="text-sm text-muted">{{ 'engage.offers.empty' | translate }}</p>
              <a routerLink="/products" class="mt-6 inline-flex h-11 items-center rounded-btn bg-primary px-6 text-sm font-semibold text-primary-contrast hover:opacity-90">
                {{ 'storefront.wishlist.browse' | translate }}
              </a>
            </div>
          }
        }
        @default {
          <div class="mt-8 grid gap-3 md:grid-cols-2" aria-hidden="true">
            @for (i of [0, 1, 2, 3]; track i) {
              <div class="skeleton h-24 rounded-card"></div>
            }
          </div>
        }
      }
    </div>
  `,
})
export class OffersPage {
  protected readonly offers = inject(OffersStore);

  constructor() {
    const title = inject(Title);
    const translate = inject(TranslateService);
    const shop = inject(ShopConfigService);
    const language = inject(LanguageService);
    void inject(CatalogStore).ensureCategories(); // header/footer menus
    void this.offers.loadPage();
    effect(() => {
      const cfg = shop.config();
      language.current();
      if (cfg) title.setTitle(`${translate.instant('engage.offers.pageTitle')} | ${language.text(cfg.name)}`);
    });
  }
}
