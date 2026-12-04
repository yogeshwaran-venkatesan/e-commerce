/**
 * Layout F — `hyperlocal-quick-commerce` (prototype F: instant, map-integrated).
 * White header with Log in / Sign up, "Deliver to your location" pincode hero,
 * category bubbles, ETA pills + map strip, two-pane scroll-spy menu with quick-add
 * cards, and the product page as a "Choose modifiers" slide-over drawer over the
 * dimmed menu. Demo brand: QuickBite.
 */
import type { LayoutSkin } from '../layout-registry';
import { FDetailComponent } from './f-detail.component';
import { FFooterComponent } from './f-footer.component';
import { FHeaderComponent } from './f-header.component';
import { FHomeComponent } from './f-home.component';
import { FListComponent } from './f-list.component';

export const fSkin: LayoutSkin = {
  id: 'hyperlocal-quick-commerce',
  header: FHeaderComponent,
  footer: FFooterComponent,
  home: FHomeComponent,
  list: FListComponent,
  detail: FDetailComponent,
  // The whole menu on one page (scroll-spy needs every section; max allowed by CatalogService).
  listPageSize: 60,
  heroHome: true,
  // The drawer sits over the dimmed menu, so the detail route loads the list too.
  detailLoadsList: true,
};
