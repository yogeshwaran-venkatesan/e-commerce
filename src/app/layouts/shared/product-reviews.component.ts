import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import type { Product } from '../../core/models/catalog';
import { CatalogStore } from '../../core/stores/catalog.store';
import { TenantConfigService } from '../../core/tenant/tenant-config.service';
import { RatingStarsComponent } from '../../shared/components/rating-stars.component';
import { ReviewComposerComponent } from './review-composer.component';

/**
 * Customer reviews block (average, list, "Write a review") for skins whose detail page had
 * no review list of its own (C, E, F). Same markup pattern as A/D; the skin passes heading
 * and container classes so it matches the page. Renders nothing when `features.reviews` is off.
 */
@Component({
  selector: 'app-product-reviews',
  imports: [DatePipe, TranslatePipe, RatingStarsComponent, ReviewComposerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (reviewsOn()) {
      @let p = product();
      <section [class]="sectionClass()" aria-labelledby="product-reviews-title">
        <h2 id="product-reviews-title" [class]="headingClass()">{{ 'storefront.product.reviews' | translate }}</h2>
        @if (catalog.reviews().length) {
          <div class="mt-3 flex items-center gap-3">
            <span class="text-3xl font-bold tabular-nums text-ink">{{ p.rating.average.toFixed(1) }}</span>
            <app-rating-stars [rating]="p.rating.average" [count]="p.rating.count" [size]="18" [tone]="starTone()" />
          </div>
          <ul class="mt-4 divide-y divide-line">
            @for (r of catalog.reviews(); track r.id) {
              <li class="py-4">
                <div class="flex items-center gap-3">
                  <app-rating-stars [rating]="r.rating" [showCount]="false" [tone]="starTone()" />
                  <span class="text-xs text-muted">{{ r.createdAt | date: 'mediumDate' }}</span>
                </div>
                @if (r.title) {
                  <p class="mt-1.5 font-semibold text-ink">{{ r.title }}</p>
                }
                @if (r.body) {
                  <p class="mt-1 text-sm leading-relaxed text-muted">{{ r.body }}</p>
                }
              </li>
            }
          </ul>
        } @else {
          <p class="mt-2 text-sm text-muted">{{ 'storefront.product.noReviews' | translate }}</p>
        }
        <app-review-composer class="mt-4" [productId]="p.id" [productSlug]="p.slug" />
      </section>
    }
  `,
})
export class ProductReviewsComponent {
  readonly product = input.required<Product>();
  readonly sectionClass = input('mt-8 rounded-card border border-line bg-surface p-4 sm:p-6');
  readonly headingClass = input('font-heading text-xl font-bold text-ink');
  readonly starTone = input('text-warning');

  protected readonly catalog = inject(CatalogStore);
  private readonly tenant = inject(TenantConfigService);
  protected readonly reviewsOn = computed(() => this.tenant.features()?.enable_reviews ?? false);
}
