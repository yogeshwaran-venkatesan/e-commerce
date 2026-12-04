/**
 * The neutral "base" skin: used by every preset whose own layout is not built
 * yet, so all shops render real data from day one. Token-styled only.
 */
import type { LayoutSkin } from '../layout-registry';
import { BaseDetailComponent } from './base-detail.component';
import { BaseFooterComponent } from './base-footer.component';
import { BaseHeaderComponent } from './base-header.component';
import { BaseHomeComponent } from './base-home.component';
import { BaseListComponent } from './base-list.component';

export const baseSkin: LayoutSkin = {
  id: 'base',
  header: BaseHeaderComponent,
  footer: BaseFooterComponent,
  home: BaseHomeComponent,
  list: BaseListComponent,
  detail: BaseDetailComponent,
  listPageSize: 24,
  heroHome: true,
};
