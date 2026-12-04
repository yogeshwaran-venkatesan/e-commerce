/**
 * Layout C — `compact-catalog` (prototype C: high-density, fast). Forest-green
 * header with SKU search and category tabs, icon nav rail + promo hero, 5-column
 * compact grid with inline cart steppers, green specification detail page with
 * bulk-order resources. Demo brand: GreenBasket (also Thottam Fresh).
 */
import type { LayoutSkin } from '../layout-registry';
import { CDetailComponent } from './c-detail.component';
import { CFooterComponent } from './c-footer.component';
import { CHeaderComponent } from './c-header.component';
import { CHomeComponent } from './c-home.component';
import { CListComponent } from './c-list.component';
import { CProductCardComponent } from './c-product-card.component';

export const cSkin: LayoutSkin = {
  id: 'compact-catalog',
  header: CHeaderComponent,
  footer: CFooterComponent,
  home: CHomeComponent,
  list: CListComponent,
  detail: CDetailComponent,
  card: CProductCardComponent,
  listPageSize: 25,
  heroHome: true,
};
