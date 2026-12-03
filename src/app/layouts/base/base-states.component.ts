import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideAlertCircle, LucideRefreshCw } from '@lucide/angular';

/** Skeleton grid shown while products load (same footprint as the real grid → no layout shift). */
@Component({
  selector: 'app-base-grid-skeleton',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4" aria-hidden="true">
      @for (i of items(); track i) {
        <div class="overflow-hidden rounded-card border border-line bg-surface">
          <div class="skeleton aspect-square"></div>
          <div class="space-y-2 p-3.5">
            <div class="skeleton h-4 w-4/5 rounded"></div>
            <div class="skeleton h-4 w-2/5 rounded"></div>
            <div class="skeleton mt-3 h-9 w-full rounded"></div>
          </div>
        </div>
      }
    </div>
  `,
})
export class BaseGridSkeletonComponent {
  readonly count = input(8);
  protected readonly items = () => Array.from({ length: this.count() }, (_, i) => i);
}

/** "Something went wrong" block with a retry button. */
@Component({
  selector: 'app-base-error',
  imports: [TranslatePipe, LucideAlertCircle, LucideRefreshCw],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div role="alert" class="mx-auto flex max-w-md flex-col items-center rounded-card border border-line bg-surface px-6 py-10 text-center">
      <span class="grid size-12 place-items-center rounded-full bg-canvas text-danger"><svg lucideAlertCircle [size]="24"></svg></span>
      <p class="mt-4 font-medium text-ink">{{ 'storefront.errors.loadFailed' | translate }}</p>
      <button type="button" class="mt-4 inline-flex h-10 items-center gap-2 rounded-btn border border-line px-4 text-sm font-medium text-ink hover:bg-canvas" (click)="retry.emit()">
        <svg lucideRefreshCw [size]="16"></svg>{{ 'storefront.errors.retry' | translate }}
      </button>
    </div>
  `,
})
export class BaseErrorComponent {
  readonly retry = output<void>();
}
