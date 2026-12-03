import { ChangeDetectionStrategy, Component } from '@angular/core';
import { SkinFooterComponent } from '../shared/skin-footer.component';

/** Layout E footer: the shared footer in the indigo (primary) tone. */
@Component({
  selector: 'app-e-footer',
  imports: [SkinFooterComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block [&_footer]:border-t-4 [&_footer]:border-accent' },
  template: `<app-skin-footer tone="dark" flush />`,
})
export class EFooterComponent {}
