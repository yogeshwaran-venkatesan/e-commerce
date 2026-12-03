import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideCircleCheck, LucideCircleX, LucideMapPin } from '@lucide/angular';
import { CheckoutStore } from '../../core/stores/checkout.store';

/**
 * Delivery-zone check (shops with features.deliveryZoneCheck): a 6-digit pincode
 * field bound to CheckoutStore.deliveryPincode, with a live serviceable / not
 * serviceable message. `dark` = white-on-green variant for the detail page.
 */
@Component({
  selector: 'app-c-pincode-check',
  imports: [TranslatePipe, LucideMapPin, LucideCircleCheck, LucideCircleX],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="rounded-card border p-3" [class]="dark() ? 'border-primary-contrast/20 bg-ink/15' : 'border-line bg-surface'" (submit)="$event.preventDefault()">
      <label for="c-pincode" class="flex items-center gap-1.5 text-xs font-semibold" [class]="dark() ? 'text-primary-contrast' : 'text-ink'">
        <svg lucideMapPin [size]="14"></svg>{{ 'skinC.pincode.label' | translate }}
      </label>
      <input
        id="c-pincode"
        type="text"
        inputmode="numeric"
        autocomplete="postal-code"
        maxlength="6"
        [value]="checkout.deliveryPincode()"
        [placeholder]="'skinC.pincode.placeholder' | translate"
        aria-describedby="c-pincode-status"
        class="mt-2 h-9 w-full rounded-btn border px-3 text-sm tracking-widest tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        [class]="dark() ? 'border-primary-contrast/25 bg-ink/25 text-primary-contrast placeholder:text-primary-contrast/50' : 'border-line bg-canvas text-ink placeholder:text-muted'"
        (input)="checkout.setDeliveryPincode($any($event.target).value)"
      />
      <p id="c-pincode-status" class="mt-2 flex min-h-5 items-center gap-1.5 text-xs" aria-live="polite">
        @switch (checkout.deliveryPincodeStatus()) {
          @case ('serviceable') {
            <svg lucideCircleCheck [size]="14" [class]="dark() ? 'text-primary-contrast' : 'text-success'"></svg>
            <span [class]="dark() ? 'text-primary-contrast' : 'text-success'">{{ 'skinC.pincode.yes' | translate }}</span>
          }
          @case ('not_serviceable') {
            <svg lucideCircleX [size]="14" class="text-danger"></svg>
            <span [class]="dark() ? 'text-primary-contrast' : 'text-danger'">{{ 'skinC.pincode.no' | translate }}</span>
          }
          @case ('invalid') {
            <span [class]="dark() ? 'text-primary-contrast/70' : 'text-muted'">{{ 'skinC.pincode.invalid' | translate }}</span>
          }
          @default {
            <span [class]="dark() ? 'text-primary-contrast/70' : 'text-muted'">{{ 'skinC.pincode.hint' | translate }}</span>
          }
        }
      </p>
    </form>
  `,
})
export class CPincodeCheckComponent {
  protected readonly checkout = inject(CheckoutStore);
  readonly dark = input(false);
}
