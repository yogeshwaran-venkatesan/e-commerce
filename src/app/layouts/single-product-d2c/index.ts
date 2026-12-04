/**
 * Layout D — `single-product-d2c` (prototype D: story-driven, cinematic). Dark
 * espresso header + cinematic hero, interactive hotspot story, Standard-vs-Deluxe
 * bundle comparison instead of a plain list, and a detail page with a spec
 * showcase and a 3D-tilt zoom viewer. Demo brand: Brewhaus.
 */
import type { LayoutSkin } from '../layout-registry';
import { DDetailComponent } from './d-detail.component';
import { DFooterComponent } from './d-footer.component';
import { DHeaderComponent } from './d-header.component';
import { DHomeComponent } from './d-home.component';
import { DListComponent } from './d-list.component';

export const dSkin: LayoutSkin = {
  id: 'single-product-d2c',
  header: DHeaderComponent,
  footer: DFooterComponent,
  home: DHomeComponent,
  list: DListComponent,
  detail: DDetailComponent,
  listPageSize: 24,
  heroHome: true,
};
