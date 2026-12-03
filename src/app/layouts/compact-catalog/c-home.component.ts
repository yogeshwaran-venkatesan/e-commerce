import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideArrowRight } from '@lucide/angular';
import { CatalogStore } from '../../core/stores/catalog.store';
import { TenantConfigService } from '../../core/tenant/tenant-config.service';
import { ProductImageComponent } from '../../shared/components/product-image.component';
import { RevealDirective } from '../../shared/motion/reveal.directive';
import { AppHrefDirective } from '../../shared/navigation/app-href.directive';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { BaseErrorComponent } from '../base/base-states.component';
import { createCarousel } from '../shared/carousel';
import { CNavRailComponent } from './c-nav-rail.component';
import { CPincodeCheckComponent } from './c-pincode-check.component';
import { CProductCardComponent } from './c-product-card.component';

/**
 * Layout C home (prototype C): slim icon-only nav rail (w-14, darker green) beside a
 * wide forest-green promo hero (headline, subtext, solid orange CTA, product photo
 * on the right, pagination dots), then dense rows: category shortcuts, featured
 * products and new arrivals in the compact 5-column card grid.
 */
@Component({
  selector: 'app-c-home',
  imports: [
    RouterLink,
    TranslatePipe,
    LocalizePipe,
    AppHrefDirective,
    RevealDirective,
    ProductImageComponent,
    BaseErrorComponent,
    CNavRailComponent,
    CPincodeCheckComponent,
    CProductCardComponent,
    LucideArrowRight,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex">
      <app-c-nav-rail class="max-md:!hidden" />

      <div class="min-w-0 flex-1 px-3 py-5 sm:px-5">
        <div class="mx-auto max-w-7xl">
          @if (catalog.homeState() === 'error') {
            <div class="py-16"><app-base-error (retry)="catalog.loadHome()" /></div>
          } @else {
            <!-- Promo hero -->
            <section
              class="relative isolate min-h-[260px] overflow-hidden rounded-card bg-primary text-primary-contrast sm:min-h-[300px]"
              [attr.aria-label]="'skinC.promotions' | translate"
              (mouseenter)="carousel.pause()"
              (mouseleave)="carousel.resume()"
              (focusin)="carousel.pause()"
              (focusout)="carousel.resume()"
            >
              @for (banner of catalog.banners(); track banner.id; let i = $index) {
                <div
                  class="absolute inset-0 grid transition-opacity duration-700 ease-out md:grid-cols-[1fr_1fr]"
                  [class]="i === carousel.current() ? 'opacity-100' : 'pointer-events-none opacity-0'"
                  [attr.aria-hidden]="i !== carousel.current()"
                  role="group"
                  [attr.aria-label]="'skinC.slideOf' | translate: { n: i + 1, count: catalog.banners().length }"
                >
                  <div class="relative z-10 flex flex-col justify-center gap-3 p-6 sm:p-9">
                    <h1 class="font-heading text-2xl font-bold leading-tight tracking-tight sm:text-4xl">{{ banner.title | localize }}</h1>
                    @if (banner.subtitle) {
                      <p class="max-w-md text-sm text-primary-contrast/80">{{ banner.subtitle | localize }}</p>
                    }
                    <a
                      [appHref]="banner.linkUrl ?? '/products'"
                      [attr.tabindex]="i === carousel.current() ? null : -1"
                      class="mt-1 inline-flex h-10 w-fit items-center gap-2 rounded-btn bg-accent px-5 text-sm font-semibold text-accent-contrast shadow-sm transition-[transform,opacity] hover:-translate-y-0.5 hover:opacity-95"
                    >
                      {{ 'storefront.home.shopNow' | translate }}<svg lucideArrowRight [size]="15"></svg>
                    </a>
                  </div>
                  <div class="absolute inset-0 md:relative md:m-3 md:overflow-hidden md:rounded-card">
                    <app-product-image [src]="banner.imageUrl" alt="" ratio="fill" [priority]="i === 0" sizes="(min-width: 1024px) 560px, 100vw" boxClass="absolute inset-0 bg-transparent" />
                    <div class="absolute inset-0 bg-gradient-to-r from-primary via-primary/75 to-transparent md:hidden" aria-hidden="true"></div>
                  </div>
                </div>
              } @empty {
                <div class="skeleton absolute inset-0" aria-hidden="true"></div>
              }

              @if (catalog.banners().length > 1) {
                <div class="absolute bottom-4 left-6 z-20 flex items-center gap-1.5 sm:left-9 md:left-1/2 md:-translate-x-1/2">
                  @for (banner of catalog.banners(); track banner.id; let i = $index) {
                    <button
                      type="button"
                      class="h-1.5 rounded-full transition-all duration-300"
                      [class]="i === carousel.current() ? 'w-6 bg-primary-contrast' : 'w-1.5 bg-primary-contrast/45 hover:bg-primary-contrast/75'"
                      [attr.aria-label]="'skinC.goToSlide' | translate: { n: i + 1 }"
                      [attr.aria-current]="i === carousel.current()"
                      (click)="carousel.goTo(i)"
                    ></button>
                  }
                </div>
              }
            </section>

            <!-- Category shortcuts + delivery check -->
            <div class="mt-4 grid gap-3 lg:grid-cols-[1fr_320px]">
              <ul class="no-scrollbar flex items-start gap-2 overflow-x-auto" [attr.aria-label]="'storefront.nav.categories' | translate">
                @for (c of catalog.topCategories(); track c.id) {
                  <li class="shrink-0">
                    <a routerLink="/products" [queryParams]="{ category: c.slug }" class="group flex h-14 items-center gap-2.5 rounded-card border border-line bg-surface pl-1.5 pr-4 transition-colors hover:border-primary">
                      <span class="block size-11 overflow-hidden rounded-card">
                        <app-product-image [src]="c.imageUrl" alt="" sizes="44px" imgClass="transition-transform duration-300 group-hover:scale-110" />
                      </span>
                      <span class="whitespace-nowrap text-sm font-medium text-ink">{{ c.name | localize }}</span>
                    </a>
                  </li>
                }
              </ul>
              @if (zoneCheck()) {
                <app-c-pincode-check />
              }
            </div>

            <!-- Featured -->
            <section class="mt-6" appReveal>
              <div class="flex items-end justify-between" data-reveal>
                <h2 class="font-heading text-lg font-bold text-ink">{{ 'storefront.home.featured' | translate }}</h2>
                <a routerLink="/products" [queryParams]="{ sort: 'popular' }" class="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
                  {{ 'storefront.home.viewAll' | translate }}<svg lucideArrowRight [size]="14"></svg>
                </a>
              </div>
              <ul class="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
                @for (p of featuredRow(); track p.id; let i = $index) {
                  <li data-reveal><app-c-product-card [product]="p" [priority]="i < 2" /></li>
                } @empty {
                  @for (i of skeleton; track i) {
                    <li aria-hidden="true"><div class="skeleton aspect-[3/4] rounded-card"></div></li>
                  }
                }
              </ul>
            </section>

            @if (catalog.newArrivals().length) {
              <section class="mt-8" appReveal>
                <div class="flex items-end justify-between" data-reveal>
                  <h2 class="font-heading text-lg font-bold text-ink">{{ 'storefront.home.newArrivals' | translate }}</h2>
                  <a routerLink="/products" [queryParams]="{ sort: 'newest' }" class="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
                    {{ 'storefront.home.viewAll' | translate }}<svg lucideArrowRight [size]="14"></svg>
                  </a>
                </div>
                <ul class="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
                  @for (p of catalog.newArrivals().slice(0, 5); track p.id) {
                    <li data-reveal><app-c-product-card [product]="p" /></li>
                  }
                </ul>
              </section>
            }
          }
        </div>
      </div>
    </div>
  `,
})
export class CHomeComponent {
  protected readonly catalog = inject(CatalogStore);
  protected readonly carousel = createCarousel(computed(() => this.catalog.banners().length));
  protected readonly skeleton = [0, 1, 2, 3, 4];
  /** One full row of 5: featured first, topped up with new arrivals (no duplicates). */
  protected readonly featuredRow = computed(() => {
    const seen = new Set<string>();
    return [...this.catalog.featured(), ...this.catalog.newArrivals()].filter((p) => !seen.has(p.id) && !!seen.add(p.id)).slice(0, 5);
  });
  private readonly tenant = inject(TenantConfigService);
  protected readonly zoneCheck = computed(() => this.tenant.features()?.enable_delivery_zone_check ?? false);
}
