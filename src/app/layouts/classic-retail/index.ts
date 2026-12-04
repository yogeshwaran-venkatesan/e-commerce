/**
 * Layout A — `classic-retail` (prototype A: traditional, dense). Navy two-row
 * header, category tree + promo hero, 4-column product grid, tabbed detail with
 * spec tables. Demo brand: Meridian Mart.
 */
import type { LayoutSkin } from '../layout-registry';
import { ADetailComponent } from './a-detail.component';
import { AFooterComponent } from './a-footer.component';
import { AHeaderComponent } from './a-header.component';
import { AHomeComponent } from './a-home.component';
import { AListComponent } from './a-list.component';
import { AProductCardComponent } from './a-product-card.component';

export const aSkin: LayoutSkin = {
  id: 'classic-retail',
  header: AHeaderComponent,
  footer: AFooterComponent,
  home: AHomeComponent,
  list: AListComponent,
  detail: ADetailComponent,
  listPageSize: 24,
  heroHome: true,
  card: AProductCardComponent,
};
