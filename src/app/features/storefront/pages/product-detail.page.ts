import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, RESPONSE_INIT, effect, inject, untracked } from '@angular/core';
import { NgComponentOutlet, isPlatformBrowser } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { parseCatalogQuery } from '../../../core/stores/catalog-query';
import { CatalogStore } from '../../../core/stores/catalog.store';
import { RecentlyViewedStore } from '../../../core/stores/recently-viewed.store';
import { RecentlyViewedComponent } from '../../../layouts/shared/recently-viewed.component';
import { LanguageService } from '../../../core/i18n/language.service';
import { SeoService } from '../../../core/seo/seo.service';
import { LayoutService } from '../../../layouts/layout.service';

/**
 * Route "/products/:slug": loads the product into CatalogStore and renders the
 * active skin's detail component. Unknown products answer HTTP 404 during SSR.
 * Sets the page's SEO (title, description, og/twitter tags, Product + BreadcrumbList
 * JSON-LD) through SeoService, so no skin has to; restores the shop-level tags on leave.
 *
 * The route param is read synchronously in the constructor (not in an effect) so
 * the browser restores SSR data before its first render — hydration stays exact.
 */
@Component({
  selector: 'app-product-detail-page',
  imports: [NgComponentOutlet, RecentlyViewedComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (layout.skin(); as skin) {
      <ng-container *ngComponentOutlet="skin.detail" />
      <!-- Below related products. Skins that show the product in a modal drawer (F) render it inside the drawer. -->
      @if (!skin.detailLoadsList) {
        <app-recently-viewed [exclude]="catalog.product()?.slug ?? null" sectionClass="mx-auto my-12 max-w-screen-2xl px-4 sm:px-6" />
      }
    }
  `,
})
export class ProductDetailPage {
  protected readonly layout = inject(LayoutService);
  protected readonly catalog = inject(CatalogStore);

  constructor() {
    const catalog = this.catalog;
    const responseInit = inject(RESPONSE_INIT, { optional: true });
    const language = inject(LanguageService);
    const seo = inject(SeoService);
    seo.resetOnDestroy(inject(DestroyRef));

    const route = inject(ActivatedRoute);
    route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => void catalog.loadProduct(params.get('slug') ?? ''));
    // Skins that show the list behind the product (Layout F's drawer) need it loaded too.
    const skin = this.layout.skin();
    if (skin?.detailLoadsList) {
      route.queryParams
        .pipe(takeUntilDestroyed())
        .subscribe((params) => void catalog.loadList(parseCatalogQuery(params), skin.listPageSize));
    }

    // Remember the product for "Recently viewed" (browser only, localStorage).
    if (isPlatformBrowser(inject(PLATFORM_ID))) {
      const recent = inject(RecentlyViewedStore);
      effect(() => {
        const product = catalog.product();
        if (product && catalog.productState() === 'ready') untracked(() => recent.record(product.slug));
      });
    }

    effect(() => {
      const state = catalog.productState();
      const product = catalog.product();
      language.current(); // re-run on language change (ThemeService resets the shop-level tags then)
      if (state === 'not_found' && responseInit) responseInit.status = 404;
      if (product && state !== 'not_found') seo.setProduct(product);
    });
  }
}
