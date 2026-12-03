import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideMinus, LucidePlus } from '@lucide/angular';

/** [ − ] n [ + ] quantity control. Emits the new value; the parent decides what it means. */
@Component({
  selector: 'app-quantity-stepper',
  imports: [LucideMinus, LucidePlus, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex' },
  template: `
    <div class="inline-flex items-center overflow-hidden rounded-btn border border-line bg-surface" [class]="dense() ? 'h-8' : 'h-10'">
      <button
        type="button"
        class="grid h-full place-items-center text-ink transition-colors hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-40"
        [class]="dense() ? 'w-8' : 'w-10'"
        [disabled]="disabled() || value() <= min()"
        [attr.aria-label]="'storefront.product.decrease' | translate"
        (click)="change.emit(value() - 1)"
      >
        <svg lucideMinus [size]="dense() ? 14 : 16"></svg>
      </button>
      <output class="min-w-8 px-1 text-center text-sm font-semibold tabular-nums text-ink" aria-live="polite" [attr.aria-label]="'storefront.product.quantity' | translate">
        {{ value() }}
      </output>
      <button
        type="button"
        class="grid h-full place-items-center text-ink transition-colors hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-40"
        [class]="dense() ? 'w-8' : 'w-10'"
        [disabled]="disabled() || atMax()"
        [attr.aria-label]="'storefront.product.increase' | translate"
        (click)="change.emit(value() + 1)"
      >
        <svg lucidePlus [size]="dense() ? 14 : 16"></svg>
      </button>
    </div>
  `,
})
export class QuantityStepperComponent {
  readonly value = input(1);
  readonly min = input(1);
  readonly max = input<number | null>(99);
  readonly dense = input(false);
  readonly disabled = input(false);
  readonly change = output<number>();

  protected readonly atMax = computed(() => {
    const max = this.max();
    return max !== null && this.value() >= max;
  });
}
