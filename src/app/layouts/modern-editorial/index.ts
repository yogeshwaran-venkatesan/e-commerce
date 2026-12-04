/**
 * Layout B — `modern-editorial` (prototype B: minimalist, lifestyle). Minimal
 * white header with search overlay + menu panel, filter panel + full-bleed hero,
 * tall editorial cards with hover cross-fade and quick view, dark editorial
 * product page with photo strip, collage and accordions.
 * Demo brand: Maison Noir. Also used by Kaveri Silks.
 */
import type { LayoutSkin } from '../layout-registry';
import { BDetailComponent } from './b-detail.component';
import { BFooterComponent } from './b-footer.component';
import { BHeaderComponent } from './b-header.component';
import { BHomeComponent } from './b-home.component';
import { BListComponent } from './b-list.component';
import { BProductCardComponent } from './b-product-card.component';

export const bSkin: LayoutSkin = {
  id: 'modern-editorial',
  header: BHeaderComponent,
  footer: BFooterComponent,
  home: BHomeComponent,
  list: BListComponent,
  detail: BDetailComponent,
  listPageSize: 24,
  heroHome: true,
  card: BProductCardComponent,
};
