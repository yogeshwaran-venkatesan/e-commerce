import { ChangeDetectionStrategy, Component } from '@angular/core';
import { SkinFooterComponent } from '../shared/skin-footer.component';

/** Layout F footer: the shared footer on the light canvas tone (clean, white app feel). */
@Component({
  selector: 'app-f-footer',
  imports: [SkinFooterComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-skin-footer tone="canvas" />`,
})
export class FFooterComponent {}
