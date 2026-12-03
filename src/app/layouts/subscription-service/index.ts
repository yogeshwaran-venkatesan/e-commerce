/**
 * Layout E — `subscription-service` (prototype E: plans & repeat deliveries).
 * "How it works" stepper + plan tiers, "Build your box" configurator (list page),
 * FAQ + delivery-schedule calendar + trust cards (detail). Demo brand: CrateCraft.
 */
import type { LayoutSkin } from '../layout-registry';
import { EDetailComponent } from './e-detail.component';
import { EFooterComponent } from './e-footer.component';
import { EHeaderComponent } from './e-header.component';
import { EHomeComponent } from './e-home.component';
import { EListComponent } from './e-list.component';

export const eSkin: LayoutSkin = {
  id: 'subscription-service',
  header: EHeaderComponent,
  footer: EFooterComponent,
  home: EHomeComponent,
  list: EListComponent,
  detail: EDetailComponent,
  listPageSize: 24,
};
