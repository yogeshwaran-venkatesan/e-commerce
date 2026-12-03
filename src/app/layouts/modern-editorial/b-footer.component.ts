import { ChangeDetectionStrategy, Component } from '@angular/core';
import { SkinFooterComponent } from '../shared/skin-footer.component';

/** Layout B footer: the shared footer on the warm stone surface — quiet and editorial. */
@Component({
  selector: 'app-b-footer',
  imports: [SkinFooterComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-skin-footer tone="light" />`,
})
export class BFooterComponent {}
