import { ChangeDetectionStrategy, Component, RESPONSE_INIT, effect, inject } from '@angular/core';
import { NgComponentOutlet } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Meta, Title } from '@angular/platform-browser';
import { parseCatalogQuery } from '../../../core/stores/catalog-query';
import { CatalogStore } from '../../../core/stores/catalog.store';
import { LanguageService } from '../../../core/i18n/language.service';
import { TenantConfigService } from '../../../core/tenant/tenant-config.service';
import { LayoutService } from '../../../layouts/layout.service';

/**
 * Route "/products/:slug": loads the product into CatalogStore and renders the
 * active skin's detail component. Unknown products answer HTTP 404 during SSR.
 * Sets the page title / description to the product.
 *
 * The route param is read synchronously in the constructor (not in an effect) so
 * the browser restores SSR data before its first render — hydration stays exact.
 */
@Component({
  selector: 'app-product-detail-page',
  imports: [NgComponentOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (layout.skin(); as skin) {
      <ng-container *ngComponentOutlet="skin.detail" />
    }
  `,
})
export class ProductDetailPage {
  protected readonly layout = inject(LayoutService);

  constructor() {
    const catalog = inject(CatalogStore);
    const responseInit = inject(RESPONSE_INIT, { optional: true });
    const title = inject(Title);
    const meta = inject(Meta);
    const language = inject(LanguageService);
    const tenant = inject(TenantConfigService);

    const route = inject(ActivatedRoute);
    route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => void catalog.loadProduct(params.get('slug') ?? ''));
    // Skins that show the list behind the product (Layout F's drawer) need it loaded too.
    const skin = this.layout.skin();
    if (skin?.detailLoadsList) {
      route.queryParams
        .pipe(takeUntilDestroyed())
        .subscribe((params) => void catalog.loadList(parseCatalogQuery(params), skin.listPageSize));
    }

    effect(() => {
      const state = catalog.productState();
      const product = catalog.product();
      const brand = tenant.config()?.brand_name ?? '';
      if (state === 'not_found' && responseInit) responseInit.status = 404;
      if (product && state !== 'not_found') {
        title.setTitle(`${language.text(product.name)} | ${brand}`);
        const description = language.text(product.description ?? undefined);
        if (description) meta.updateTag({ name: 'description', content: description.slice(0, 160) });
      }
    });
  }
}
