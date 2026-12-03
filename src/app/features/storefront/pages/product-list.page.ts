import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NgComponentOutlet } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { parseCatalogQuery } from '../../../core/stores/catalog-query';
import { CatalogStore } from '../../../core/stores/catalog.store';
import { LayoutService } from '../../../layouts/layout.service';

/**
 * Route "/products?q&category&sort&page": the URL is the source of truth for
 * filters. Every change of query params reloads the list into CatalogStore;
 * the active skin's list component renders it.
 */
@Component({
  selector: 'app-product-list-page',
  imports: [NgComponentOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (layout.skin(); as skin) {
      <ng-container *ngComponentOutlet="skin.list" />
    }
  `,
})
export class ProductListPage {
  protected readonly layout = inject(LayoutService);

  constructor() {
    const catalog = inject(CatalogStore);
    inject(ActivatedRoute)
      .queryParams.pipe(takeUntilDestroyed())
      .subscribe((params) => void catalog.loadList(parseCatalogQuery(params), this.layout.skin()?.listPageSize ?? 24));
  }
}
