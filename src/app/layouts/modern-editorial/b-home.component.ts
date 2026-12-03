import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideArrowRight, LucideSlidersHorizontal } from '@lucide/angular';
import { CatalogStore } from '../../core/stores/catalog.store';
import { ProductImageComponent } from '../../shared/components/product-image.component';
import { RevealDirective } from '../../shared/motion/reveal.directive';
import { AppHrefDirective } from '../../shared/navigation/app-href.directive';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { BaseErrorComponent } from '../base/base-states.component';
import { createCarousel } from '../shared/carousel';
import { BFilterPanelComponent } from './b-filter-panel.component';
import { BProductCardComponent } from './b-product-card.component';
import { BQuickViewComponent } from './b-quick-view.component';

/**
 * Layout B home (prototype B): a collapsible filter panel (w-64) beside a large
 * full-bleed lifestyle hero with a white serif title, subtitle and a sharp
 * "Shop now"; under the hero, three editorial image cards (categories). Below,
 * a spacious 3-column "New arrivals" edit with quick view.
 */
@Component({
  selector: 'app-b-home',
  imports: [
    RouterLink,
    TranslatePipe,
    LocalizePipe,
    AppHrefDirective,
    RevealDirective,
    ProductImageComponent,
    BaseErrorComponent,
    BFilterPanelComponent,
    BProductCardComponent,
    BQuickViewComponent,
    LucideArrowRight,
    LucideSlidersHorizontal,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (catalog.homeState() === 'error') {
      <div class="px-4 py-20"><app-base-error (retry)="catalog.loadHome()" /></div>
    } @else {
      <div class="lg:flex">
        <!-- Filter panel: always visible on desktop, collapsible on small screens -->
        <div class="border-b border-line lg:w-64 lg:shrink-0 lg:border-b-0 lg:border-r">
          <button type="button" class="flex w-full items-center justify-between px-6 py-4 text-sm font-semibold text-ink lg:hidden" [attr.aria-expanded]="panelOpen()" aria-controls="b-home-panel" (click)="panelOpen.set(!panelOpen())">
            <span class="inline-flex items-center gap-2"><svg lucideSlidersHorizontal [size]="16" [strokeWidth]="1.5"></svg>{{ 'skinB.filters.title' | translate }}</span>
            <span class="text-muted">{{ (panelOpen() ? 'skinB.filters.hide' : 'skinB.filters.show') | translate }}</span>
          </button>
          <div id="b-home-panel" [class]="panelOpen() ? 'block' : 'hidden lg:block'">
            <app-b-filter-panel />
          </div>
        </div>

        <div class="min-w-0 flex-1">
          <!-- Hero -->
          <section
            class="relative isolate h-[420px] overflow-hidden bg-primary sm:h-[480px] lg:h-[520px]"
            [attr.aria-label]="'skinB.hero' | translate"
            (mouseenter)="carousel.pause()"
            (mouseleave)="carousel.resume()"
            (focusin)="carousel.pause()"
            (focusout)="carousel.resume()"
          >
            @for (banner of catalog.banners(); track banner.id; let i = $index) {
              <div class="absolute inset-0 transition-opacity duration-1000 ease-out" [class]="i === carousel.current() ? 'opacity-100' : 'pointer-events-none opacity-0'" [attr.aria-hidden]="i !== carousel.current()">
                <app-product-image [src]="banner.imageUrl" alt="" ratio="fill" [priority]="i === 0" sizes="(min-width: 1024px) 1100px, 100vw" boxClass="absolute inset-0 bg-primary" />
                <div class="absolute inset-0 bg-gradient-to-r from-primary/70 via-primary/25 to-transparent" aria-hidden="true"></div>
                <div class="absolute inset-0 flex flex-col justify-center px-8 sm:px-14">
                  <h1 class="max-w-lg font-heading text-5xl leading-[1.05] text-primary-contrast sm:text-6xl">{{ banner.title | localize }}</h1>
                  @if (banner.subtitle) {
                    <p class="mt-4 max-w-md text-base text-primary-contrast/85">{{ banner.subtitle | localize }}</p>
                  }
                  <a
                    [appHref]="banner.linkUrl ?? '/products'"
                    [attr.tabindex]="i === carousel.current() ? null : -1"
                    class="mt-7 inline-flex h-11 w-fit items-center gap-2 rounded-btn border border-primary-contrast/80 bg-primary/30 px-6 text-sm font-semibold tracking-wide text-primary-contrast backdrop-blur-sm transition-colors hover:bg-primary-contrast hover:text-primary"
                  >
                    {{ 'storefront.home.shopNow' | translate }}<svg lucideArrowRight [size]="16"></svg>
                  </a>
                </div>
              </div>
            } @empty {
              <div class="skeleton absolute inset-0" aria-hidden="true"></div>
            }
            @if (catalog.banners().length > 1) {
              <div class="absolute bottom-6 left-8 z-10 flex gap-2 sm:left-14">
                @for (banner of catalog.banners(); track banner.id; let i = $index) {
                  <button
                    type="button"
                    class="h-0.5 transition-all duration-500"
                    [class]="i === carousel.current() ? 'w-10 bg-primary-contrast' : 'w-5 bg-primary-contrast/40 hover:bg-primary-contrast/70'"
                    [attr.aria-label]="'skinB.goToSlide' | translate: { n: i + 1 }"
                    [attr.aria-current]="i === carousel.current()"
                    (click)="carousel.goTo(i)"
                  ><span class="block h-4 -translate-y-2"></span></button>
                }
              </div>
            }
          </section>

          <!-- Editorial cards -->
          <section class="grid grid-cols-1 gap-4 p-4 sm:grid-cols-3" [attr.aria-label]="'skinB.collections' | translate" appReveal>
            @for (c of editorialCategories(); track c.id) {
              <a data-reveal routerLink="/products" [queryParams]="{ category: c.slug }" class="group relative block overflow-hidden rounded-card bg-surface">
                <app-product-image [src]="c.imageUrl" [alt]="c.name | localize" ratio="landscape" sizes="(min-width: 640px) 33vw, 100vw" imgClass="transition-transform duration-[1200ms] ease-out group-hover:scale-105" />
                <div class="absolute inset-0 bg-gradient-to-t from-primary/65 to-transparent" aria-hidden="true"></div>
                <span class="absolute bottom-4 left-4 font-heading text-2xl text-primary-contrast">{{ c.name | localize }}</span>
              </a>
            } @empty {
              @for (i of [0, 1, 2]; track i) {
                <div class="skeleton aspect-[4/3] rounded-card" aria-hidden="true"></div>
              }
            }
          </section>
        </div>
      </div>

      <!-- New arrivals -->
      @if (catalog.newArrivals().length) {
        <section class="mx-auto max-w-7xl px-5 py-16 sm:px-8" appReveal>
          <div class="flex items-end justify-between gap-4" data-reveal>
            <div>
              <p class="text-xs font-semibold uppercase tracking-[0.25em] text-accent">{{ 'skinB.theEdit' | translate }}</p>
              <h2 class="mt-2 font-heading text-4xl text-ink">{{ 'storefront.home.newArrivals' | translate }}</h2>
            </div>
            <a routerLink="/products" [queryParams]="{ sort: 'newest' }" class="inline-flex shrink-0 items-center gap-2 text-sm font-semibold text-ink underline-offset-4 hover:underline">
              {{ 'storefront.home.viewAll' | translate }}<svg lucideArrowRight [size]="16"></svg>
            </a>
          </div>
          <ul class="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
            @for (p of catalog.newArrivals().slice(0, 6); track p.id) {
              <li data-reveal><app-b-product-card [product]="p" [quickViewEnabled]="true" (quickView)="quickSlug.set($event.slug)" /></li>
            }
          </ul>
        </section>
      }

      <app-b-quick-view [slug]="quickSlug()" (close)="quickSlug.set(null)" />
    }
  `,
})
export class BHomeComponent {
  protected readonly catalog = inject(CatalogStore);
  protected readonly panelOpen = signal(false);
  protected readonly quickSlug = signal<string | null>(null);
  protected readonly carousel = createCarousel(computed(() => this.catalog.banners().length), 7000);
  /** Three top-level categories that have a photo — the editorial cards under the hero. */
  protected readonly editorialCategories = computed(() => this.catalog.topCategories().filter((c) => !!c.imageUrl).slice(0, 3));
}
