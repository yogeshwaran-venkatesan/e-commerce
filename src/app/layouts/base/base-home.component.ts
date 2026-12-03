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
import { BaseProductCardComponent } from './base-product-card.component';
import { BaseErrorComponent, BaseGridSkeletonComponent } from './base-states.component';

/** Neutral home: hero banner, category tiles, featured and new products. */
@Component({
  selector: 'app-base-home',
  imports: [RouterLink, TranslatePipe, LocalizePipe, ProductImageComponent, BaseProductCardComponent, BaseGridSkeletonComponent, BaseErrorComponent, RevealDirective, AppHrefDirective, LucideArrowRight],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
      @if (catalog.homeState() === 'error') {
        <div class="py-16"><app-base-error (retry)="catalog.loadHome()" /></div>
      } @else {
        <!-- Hero -->
        @if (hero(); as banner) {
          <section class="relative overflow-hidden rounded-card bg-primary text-primary-contrast">
            <app-product-image [src]="banner.imageUrl" [alt]="banner.title | localize" ratio="fill" [priority]="true" sizes="(min-width: 1280px) 1216px, 100vw" boxClass="absolute inset-0" />
            <div class="absolute inset-0 bg-gradient-to-r from-ink/80 via-ink/50 to-transparent"></div>
            <div class="relative flex min-h-[340px] max-w-xl flex-col justify-end gap-4 p-6 sm:min-h-[420px] sm:p-10" appReveal>
              <h1 data-reveal class="text-3xl font-bold leading-tight text-surface sm:text-5xl">{{ banner.title | localize }}</h1>
              @if (banner.subtitle) {
                <p data-reveal class="text-base text-surface/85 sm:text-lg">{{ banner.subtitle | localize }}</p>
              }
              <div data-reveal>
                <a [appHref]="banner.linkUrl ?? '/products'" class="inline-flex h-12 items-center gap-2 rounded-btn bg-accent px-6 text-sm font-semibold text-accent-contrast transition-transform hover:-translate-y-0.5">
                  {{ 'storefront.home.shopNow' | translate }} <svg lucideArrowRight [size]="18"></svg>
                </a>
              </div>
            </div>
          </section>
        } @else if (catalog.homeState() !== 'ready') {
          <div class="skeleton min-h-[340px] rounded-card sm:min-h-[420px]" aria-hidden="true"></div>
        } @else if (tenant.config(); as t) {
          <section class="rounded-card bg-primary px-6 py-14 text-primary-contrast sm:px-10">
            <h1 class="text-3xl font-bold sm:text-5xl">{{ t.brand_name }}</h1>
            <p class="mt-3 max-w-xl text-lg opacity-85">{{ t.tagline }}</p>
          </section>
        }

        <!-- Categories -->
        @if (catalog.topCategories().length) {
          <section class="mt-14" appReveal>
            <h2 data-reveal class="text-2xl font-semibold text-ink">{{ 'storefront.home.shopByCategory' | translate }}</h2>
            <ul class="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              @for (c of catalog.topCategories(); track c.id) {
                <li data-reveal>
                  <a routerLink="/products" [queryParams]="{ category: c.slug }" class="group block overflow-hidden rounded-card border border-line bg-surface">
                    <app-product-image [src]="c.imageUrl" [alt]="c.name | localize" ratio="landscape" sizes="(min-width: 1024px) 16vw, 45vw" imgClass="transition-transform duration-500 group-hover:scale-105" />
                    <span class="block px-3 py-2.5 text-sm font-medium text-ink">{{ c.name | localize }}</span>
                  </a>
                </li>
              }
            </ul>
          </section>
        }

        <!-- Featured -->
        <section class="mt-14" appReveal>
          <div class="flex items-end justify-between gap-4">
            <h2 data-reveal class="text-2xl font-semibold text-ink">{{ 'storefront.home.featured' | translate }}</h2>
            <a routerLink="/products" class="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
              {{ 'storefront.home.viewAll' | translate }} <svg lucideArrowRight [size]="16"></svg>
            </a>
          </div>
          <div class="mt-5">
            @if (catalog.homeState() === 'ready') {
              <ul class="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
                @for (p of featuredOrNew(); track p.id; let i = $index) {
                  <li data-reveal><app-base-product-card [product]="p" /></li>
                }
              </ul>
            } @else {
              <app-base-grid-skeleton [count]="4" />
            }
          </div>
        </section>

        <!-- New arrivals -->
        @if (catalog.homeState() === 'ready' && catalog.newArrivals().length) {
          <section class="mt-14" appReveal>
            <h2 data-reveal class="text-2xl font-semibold text-ink">{{ 'storefront.home.newArrivals' | translate }}</h2>
            <ul class="mt-5 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
              @for (p of catalog.newArrivals(); track p.id) {
                <li data-reveal><app-base-product-card [product]="p" /></li>
              }
            </ul>
          </section>
        }
      }
    </div>
  `,
})
export class BaseHomeComponent {
  protected readonly catalog = inject(CatalogStore);
  protected readonly tenant = inject(TenantConfigService);
  protected readonly hero = computed(() => this.catalog.banners()[0] ?? null);
  /** Shops without featured products still get a full first row. */
  protected readonly featuredOrNew = computed(() => (this.catalog.featured().length ? this.catalog.featured() : this.catalog.newArrivals()).slice(0, 8));
}
