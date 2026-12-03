import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NgComponentOutlet } from '@angular/common';
import { CatalogStore } from '../../../core/stores/catalog.store';
import { LayoutService } from '../../../layouts/layout.service';

/** Route "/": loads home data into the stores, renders the active skin's home. */
@Component({
  selector: 'app-home-page',
  imports: [NgComponentOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (layout.skin(); as skin) {
      <ng-container *ngComponentOutlet="skin.home" />
    }
  `,
})
export class HomePage {
  protected readonly layout = inject(LayoutService);

  constructor() {
    void inject(CatalogStore).loadHome();
  }
}
