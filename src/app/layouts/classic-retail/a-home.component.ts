import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideArrowRight, LucideChevronLeft, LucideChevronRight } from '@lucide/angular';
import { CatalogStore } from '../../core/stores/catalog.store';
import { RevealDirective } from '../../shared/motion/reveal.directive';
import { AppHrefDirective } from '../../shared/navigation/app-href.directive';
import { ProductImageComponent } from '../../shared/components/product-image.component';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { BaseErrorComponent } from '../base/base-states.component';
import { createCarousel } from '../shared/carousel';
import { ACategoryTreeComponent } from './a-category-tree.component';
import { AProductCardComponent } from './a-product-card.component';

/**
 * Layout A home (prototype A): `grid-cols-[240px_1fr]` — category tree sidebar +
 * navy promo hero (headline, subtext, white "Shop now" pill, product photo, red
 * round "up to X% off" badge, pagination dots). Below: featured-product thumbnail
 * strip, then a dense 4-column "New arrivals" grid.
 */
@Component({
  selector: 'app-a-home',
  imports: [
    RouterLink,
    TranslatePipe,
    LocalizePipe,
    MoneyPipe,
    AppHrefDirective,
    RevealDirective,
    ProductImageComponent,
    BaseErrorComponent,
    ACategoryTreeComponent,
    AProductCardComponent,
    LucideArrowRight,
    LucideChevronLeft,
    LucideChevronRight,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-screen-2xl px-4 py-5 sm:px-6">
      @if (catalog.homeState() === 'error') {
        <div class="py-16"><app-base-error (retry)="catalog.loadHome()" /></div>
      } @else {
        <div class="grid gap-4 lg:grid-cols-[240px_1fr]">
          <div class="hidden lg:block">
            @if (catalog.homeState() === 'ready') {
              <app-a-category-tree />
            } @else {
              <div class="skeleton h-full min-h-80 rounded-card" aria-hidden="true"></div>
            }
          </div>

          <!-- Promo hero -->
          <section
            class="relative isolate min-h-[300px] overflow-hidden rounded-card bg-primary text-primary-contrast sm:min-h-[340px]"
            [attr.aria-roledescription]="'skinA.carousel' | translate"
            [attr.aria-label]="'skinA.promotions' | translate"
            (mouseenter)="carousel.pause()"
            (mouseleave)="carousel.resume()"
            (focusin)="carousel.pause()"
            (focusout)="carousel.resume()"
          >
            @for (banner of catalog.banners(); track banner.id; let i = $index) {
              <div
                class="absolute inset-0 grid transition-opacity duration-700 ease-out md:grid-cols-[1.05fr_1fr]"
                [class]="i === carousel.current() ? 'opacity-100' : 'pointer-events-none opacity-0'"
                [attr.aria-hidden]="i !== carousel.current()"
                role="group"
                [attr.aria-roledescription]="'skinA.slide' | translate"
                [attr.aria-label]="'skinA.slideOf' | translate: { n: i + 1, count: catalog.banners().length }"
              >
                <div class="relative z-10 flex flex-col justify-center gap-4 p-7 sm:p-10">
                  <h1 class="font-heading text-3xl font-extrabold leading-tight tracking-tight sm:text-[2.6rem]">{{ banner.title | localize }}</h1>
                  @if (banner.subtitle) {
                    <p class="max-w-md text-sm text-primary-contrast/80 sm:text-base">{{ banner.subtitle | localize }}</p>
                  }
                  <a
                    [appHref]="banner.linkUrl ?? '/products'"
                    [attr.tabindex]="i === carousel.current() ? null : -1"
                    class="inline-flex h-11 w-fit items-center gap-2 rounded-full bg-surface px-6 text-sm font-bold text-primary shadow-sm transition-transform hover:-translate-y-0.5"
                  >
                    {{ 'storefront.home.shopNow' | translate }}<svg lucideArrowRight [size]="16"></svg>
                  </a>
                </div>
                <div class="absolute inset-0 md:relative">
                  <app-product-image [src]="banner.imageUrl" alt="" ratio="fill" [priority]="i === 0" sizes="(min-width: 1024px) 520px, 100vw" boxClass="absolute inset-0 bg-transparent" />
                  <div class="absolute inset-0 bg-gradient-to-r from-primary via-primary/70 to-transparent md:via-primary/20" aria-hidden="true"></div>
                </div>
              </div>
            } @empty {
              @if (catalog.homeState() !== 'ready') {
                <div class="skeleton absolute inset-0" aria-hidden="true"></div>
              }
            }

            @if (maxDiscount(); as pct) {
              <div class="absolute right-5 top-5 z-20 grid size-[84px] rotate-6 place-items-center rounded-full bg-danger text-center text-surface shadow-lg ring-4 ring-danger/25" aria-hidden="true">
                <span class="text-[10px] font-semibold uppercase leading-none tracking-wide">{{ 'skinA.upTo' | translate }}</span>
                <span class="-mt-3 text-2xl font-extrabold leading-none">{{ pct }}%</span>
                <span class="-mt-4 text-[11px] font-bold uppercase leading-none">{{ 'skinA.off' | translate }}</span>
              </div>
            }

            @if (catalog.banners().length > 1) {
              <div class="absolute inset-x-0 bottom-4 z-20 flex items-center justify-center gap-2">
                <button type="button" class="grid size-7 place-items-center rounded-full bg-primary-contrast/10 hover:bg-primary-contrast/20" [attr.aria-label]="'skinA.previousSlide' | translate" (click)="carousel.prev()">
                  <svg lucideChevronLeft [size]="14"></svg>
                </button>
                @for (banner of catalog.banners(); track banner.id; let i = $index) {
                  <button
                    type="button"
                    class="h-1.5 rounded-full transition-all duration-300"
                    [class]="i === carousel.current() ? 'w-6 bg-danger' : 'w-1.5 bg-primary-contrast/50 hover:bg-primary-contrast/80'"
                    [attr.aria-label]="'skinA.goToSlide' | translate: { n: i + 1 }"
                    [attr.aria-current]="i === carousel.current()"
                    (click)="carousel.goTo(i)"
                  ></button>
                }
                <button type="button" class="grid size-7 place-items-center rounded-full bg-primary-contrast/10 hover:bg-primary-contrast/20" [attr.aria-label]="'skinA.nextSlide' | translate" (click)="carousel.next()">
                  <svg lucideChevronRight [size]="14"></svg>
                </button>
              </div>
            }
          </section>
        </div>

        <!-- Featured thumbnail strip -->
        <section class="mt-6" appReveal>
          <div class="flex items-end justify-between" data-reveal>
            <h2 class="font-heading text-xl font-bold text-ink">{{ 'storefront.home.featured' | translate }}</h2>
            <a routerLink="/products" [queryParams]="{ sort: 'popular' }" class="inline-flex items-center gap-1 text-sm font-semibold text-accent hover:underline">
              {{ 'storefront.home.viewAll' | translate }}<svg lucideArrowRight [size]="14"></svg>
            </a>
          </div>
          <!-- Columns stretch to fill the row; scrolls sideways only when items do not fit. -->
          <ul class="no-scrollbar -mx-4 mt-3 grid snap-x auto-cols-[minmax(10rem,1fr)] grid-flow-col gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0" data-reveal>
            @for (p of catalog.featured(); track p.id) {
              <li class="snap-start">
                <a [routerLink]="['/products', p.slug]" class="group block overflow-hidden rounded-card border border-line bg-surface transition-shadow hover:shadow-md">
                  <app-product-image [src]="p.image?.url" [alt]="p.name | localize" sizes="(min-width: 1536px) 200px, 176px" boxClass="bg-canvas" imgClass="transition-transform duration-500 group-hover:scale-105" />
                  <div class="p-2.5">
                    <p class="line-clamp-1 text-xs font-medium text-ink">{{ p.name | localize }}</p>
                    <p class="mt-0.5 text-sm font-bold tabular-nums text-ink">{{ (p.defaultVariant?.price ?? p.price) | money }}</p>
                  </div>
                </a>
              </li>
            } @empty {
              @for (i of skeleton; track i) {
                <li aria-hidden="true"><div class="skeleton aspect-[4/5] rounded-card"></div></li>
              }
            }
          </ul>
        </section>

        <!-- New arrivals grid -->
        @if (catalog.newArrivals().length) {
          <section class="mt-10" appReveal>
            <div class="flex items-end justify-between" data-reveal>
              <h2 class="font-heading text-xl font-bold text-ink">{{ 'storefront.home.newArrivals' | translate }}</h2>
              <a routerLink="/products" [queryParams]="{ sort: 'newest' }" class="inline-flex items-center gap-1 text-sm font-semibold text-accent hover:underline">
                {{ 'storefront.home.viewAll' | translate }}<svg lucideArrowRight [size]="14"></svg>
              </a>
            </div>
            <ul class="mt-3 grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 lg:grid-cols-4">
              @for (p of catalog.newArrivals(); track p.id) {
                <li data-reveal><app-a-product-card [product]="p" /></li>
              }
            </ul>
          </section>
        }
      }
    </div>
  `,
})
export class AHomeComponent {
  protected readonly catalog = inject(CatalogStore);
  protected readonly carousel = createCarousel(computed(() => this.catalog.banners().length));
  protected readonly skeleton = [0, 1, 2, 3, 4, 5];
  /** Biggest live discount in the shop's showcase products — drives the red badge. */
  protected readonly maxDiscount = computed(() => {
    const all = [...this.catalog.featured(), ...this.catalog.newArrivals()];
    return all.reduce((m, p) => Math.max(m, p.discountPercent ?? 0), 0) || null;
  });
}
