import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, computed, effect, inject, untracked } from '@angular/core';
import { NgComponentOutlet, isPlatformBrowser } from '@angular/common';
import { Meta, Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { LucideHeart } from '@lucide/angular';
import { ShopConfigService } from '../../../core/config/shop-config.service';
import { LanguageService } from '../../../core/i18n/language.service';
import { CatalogStore } from '../../../core/stores/catalog.store';
import { WishlistStore } from '../../../core/stores/wishlist.store';
import { BaseProductCardComponent } from '../../../layouts/base/base-product-card.component';
import { LayoutService } from '../../../layouts/layout.service';

/**
 * Route "/wishlist": the shopper's saved products, rendered with the active skin's own
 * product card (`LayoutSkin.card`, base card as fallback). The data lives in the browser
 * (localStorage): the server renders the shell + skeleton (it must, to resolve the shop),
 * and the list fills in after hydration.
 */
@Component({
  selector: 'app-wishlist-page',
  imports: [NgComponentOutlet, RouterLink, TranslatePipe, LucideHeart],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-screen-2xl px-4 py-8 sm:px-6">
      <header class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 class="font-heading text-2xl font-bold text-ink sm:text-3xl">{{ 'storefront.wishlist.title' | translate }}</h1>
          <p class="mt-1 text-sm text-muted" aria-live="polite">{{ 'storefront.wishlist.count' | translate: { count: wishlist.count() } }}</p>
        </div>
        @if (wishlist.count()) {
          <a routerLink="/products" class="text-sm font-semibold text-accent hover:underline">{{ 'storefront.wishlist.continue' | translate }}</a>
        }
      </header>

      @if (!wishlist.ready()) {
        <div class="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4" aria-hidden="true">
          @for (i of [0, 1, 2, 3]; track i) {
            <div class="skeleton aspect-[3/4] rounded-card"></div>
          }
        </div>
      } @else if (!wishlist.count()) {
        <div class="mt-10 grid place-items-center rounded-card border border-dashed border-line bg-surface px-6 py-16 text-center">
          <span class="grid size-14 place-items-center rounded-full bg-canvas text-muted"><svg lucideHeart [size]="26"></svg></span>
          <h2 class="mt-4 font-heading text-lg font-semibold text-ink">{{ 'storefront.wishlist.emptyTitle' | translate }}</h2>
          <p class="mt-1 max-w-sm text-sm text-muted">{{ 'storefront.wishlist.emptyBody' | translate }}</p>
          <a routerLink="/products" class="mt-6 inline-flex h-11 items-center rounded-btn bg-primary px-6 text-sm font-semibold text-primary-contrast hover:opacity-90">
            {{ 'storefront.wishlist.browse' | translate }}
          </a>
        </div>
      } @else if (wishlist.loadError()) {
        <div class="mt-10 rounded-card border border-line bg-surface p-6 text-center">
          <p class="text-sm text-ink">{{ 'storefront.wishlist.error' | translate }}</p>
          <button type="button" class="mt-4 inline-flex h-10 items-center rounded-btn border border-line px-5 text-sm font-semibold text-ink hover:bg-canvas" (click)="wishlist.loadProducts()">
            {{ 'storefront.wishlist.retry' | translate }}
          </button>
        </div>
      } @else {
        <ul class="mt-6 grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" [attr.aria-busy]="wishlist.loading()">
          @if (wishlist.loading() && !wishlist.products().length) {
            @for (i of skeleton(); track i) {
              <li aria-hidden="true"><div class="skeleton aspect-[3/4] rounded-card"></div></li>
            }
          }
          @for (p of wishlist.products(); track p.id; let i = $index) {
            <li><ng-container *ngComponentOutlet="card(); inputs: { product: p, priority: i < 4 }" /></li>
          }
        </ul>
      }
    </div>
  `,
})
export class WishlistPage {
  protected readonly wishlist = inject(WishlistStore);
  private readonly layout = inject(LayoutService);
  protected readonly card = computed(() => this.layout.skin()?.card ?? BaseProductCardComponent);
  protected readonly skeleton = computed(() => Array.from({ length: Math.min(this.wishlist.count(), 8) }, (_, i) => i));

  constructor() {
    const title = inject(Title);
    const meta = inject(Meta);
    const translate = inject(TranslateService);
    const shop = inject(ShopConfigService);
    const language = inject(LanguageService);
    void inject(CatalogStore).ensureCategories(); // header/footer menus
    meta.updateTag({ name: 'robots', content: 'noindex' });
    inject(DestroyRef).onDestroy(() => meta.removeTag("name='robots'"));

    effect(() => {
      const cfg = shop.config();
      language.current();
      if (cfg) title.setTitle(`${translate.instant('storefront.wishlist.title')} | ${language.text(cfg.name)}`);
    });

    if (isPlatformBrowser(inject(PLATFORM_ID))) {
      // Reload when items are added from elsewhere; removals update the list in place.
      effect(() => {
        const slugs = this.wishlist.slugs();
        untracked(() => {
          const shown = new Set(this.wishlist.products().map((p) => p.slug));
          if (slugs.some((s) => !shown.has(s))) void this.wishlist.loadProducts();
        });
      });
    }
  }
}
