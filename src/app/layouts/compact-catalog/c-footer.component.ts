import { ChangeDetectionStrategy, Component } from '@angular/core';
import { SkinFooterComponent } from '../shared/skin-footer.component';

/** Layout C footer: the shared footer in the forest-green (primary) tone; hidden when printing a product sheet. */
@Component({
  selector: 'app-c-footer',
  imports: [SkinFooterComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block print:hidden' },
  template: `<app-skin-footer tone="dark" />`,
})
export class CFooterComponent {}
