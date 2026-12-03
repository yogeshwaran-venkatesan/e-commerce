import { ChangeDetectionStrategy, Component } from '@angular/core';
import { SkinFooterComponent } from '../shared/skin-footer.component';

/** Layout A footer: the shared footer in the navy (primary) tone, matching the header. */
@Component({
  selector: 'app-a-footer',
  imports: [SkinFooterComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-skin-footer tone="dark" wide />`,
})
export class AFooterComponent {}
