import { ChangeDetectionStrategy, Component } from '@angular/core';
import { SkinFooterComponent } from '../shared/skin-footer.component';

/** Layout D footer: the shared footer in the dark espresso tone. */
@Component({
  selector: 'app-d-footer',
  imports: [SkinFooterComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-skin-footer tone="dark" flush />`,
  host: { class: 'block' },
})
export class DFooterComponent {}
