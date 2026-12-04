import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NgComponentOutlet } from '@angular/common';
import { CatalogStore } from '../../../core/stores/catalog.store';
import { OffersStore } from '../../../core/stores/offers.store';
import { RecentlyViewedComponent } from '../../../layouts/shared/recently-viewed.component';
import { LayoutService } from '../../../layouts/layout.service';

/**
 * Route "/": loads home data into the stores, renders the active skin's home, then the
 * shopper's "Recently viewed" row (browser only, hidden when empty). Also loads the `strip`
 * banners the shell shows above the header on home.
 */
@Component({
  selector: 'app-home-page',
  imports: [NgComponentOutlet, RecentlyViewedComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (layout.skin(); as skin) {
      <ng-container *ngComponentOutlet="skin.home" />
      <app-recently-viewed [limit]="skin.listPageSize % 5 === 0 ? 5 : 4" sectionClass="mx-auto my-12 max-w-screen-2xl px-4 sm:px-6" [gridClass]="skin.listPageSize % 5 === 0 ? 'xl:grid-cols-5' : ''" />
    }
  `,
})
export class HomePage {
  protected readonly layout = inject(LayoutService);

  constructor() {
    void inject(CatalogStore).loadHome();
    if (this.layout.skin()?.heroHome) void inject(OffersStore).loadStrip();
  }
}
