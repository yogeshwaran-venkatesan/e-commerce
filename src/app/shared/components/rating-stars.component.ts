import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideStar, LucideStarHalf } from '@lucide/angular';

/** 0–5 star rating (Lucide icons) with an accessible label and optional review count. */
@Component({
  selector: 'app-rating-stars',
  imports: [LucideStar, LucideStarHalf, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex items-center gap-1.5' },
  template: `
    <span class="relative inline-flex" role="img" [attr.aria-label]="'storefront.product.ratingLabel' | translate: { rating: rounded(), count: count() }">
      @for (star of stars(); track $index) {
        <span class="relative inline-flex">
          <svg lucideStar [size]="size()" [strokeWidth]="1.5" class="text-line fill-current"></svg>
          @if (star !== 'empty') {
            <span class="absolute inset-0 inline-flex" [class]="tone()">
              @if (star === 'full') {
                <svg lucideStar [size]="size()" [strokeWidth]="1.5" class="fill-current"></svg>
              } @else {
                <svg lucideStarHalf [size]="size()" [strokeWidth]="1.5" class="fill-current"></svg>
              }
            </span>
          }
        </span>
      }
    </span>
    @if (showCount() && count() > 0) {
      <span class="text-xs text-muted tabular-nums" aria-hidden="true">({{ count() }})</span>
    }
  `,
})
export class RatingStarsComponent {
  readonly rating = input(0);
  readonly count = input(0);
  readonly size = input(14);
  readonly showCount = input(true);
  /** Colour class for filled stars; skins may pass their own token class. */
  readonly tone = input('text-warning');

  protected readonly rounded = computed(() => Math.round(this.rating() * 10) / 10);
  protected readonly stars = computed(() =>
    Array.from({ length: 5 }, (_, i) => {
      const v = this.rating() - i;
      return v >= 0.75 ? 'full' : v >= 0.25 ? 'half' : 'empty';
    }),
  );
}
