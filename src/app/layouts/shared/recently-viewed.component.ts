import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, effect, inject, input, untracked } from '@angular/core';
import { NgComponentOutlet, isPlatformBrowser } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { RecentlyViewedStore } from '../../core/stores/recently-viewed.store';
import { BaseProductCardComponent } from '../base/base-product-card.component';
import { LayoutService } from '../layout.service';

/**
 * "Recently viewed" row for home and product pages, drawn with the active skin's own
 * product card (`LayoutSkin.card`, base card fallback). Browser-only data
 * (RecentlyViewedStore, localStorage): renders nothing on the server or when empty.
 */
@Component({
  selector: 'app-recently-viewed',
  imports: [NgComponentOutlet, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block empty:hidden' },
  template: `
    @if (items().length) {
      <section [class]="sectionClass()" aria-labelledby="recently-viewed-title">
        <div class="flex items-end justify-between gap-3">
          <h2 id="recently-viewed-title" [class]="headingClass()">{{ 'engage.recent.title' | translate }}</h2>
          <button type="button" class="text-sm font-semibold underline-offset-4 hover:underline" [class]="clearClass()" (click)="recent.clear()">{{ 'engage.recent.clear' | translate }}</button>
        </div>
        <ul class="mt-4" [class]="listClass() + ' ' + gridClass()">
          @for (p of items(); track p.id) {
            <li><ng-container *ngComponentOutlet="card(); inputs: { product: p }" /></li>
          }
        </ul>
      </section>
    }
  `,
})
export class RecentlyViewedComponent {
  /** The product being shown (left out of the list). */
  readonly exclude = input<string | null>(null);
  readonly limit = input(4);
  readonly sectionClass = input('mx-auto mt-10 max-w-screen-2xl px-4 sm:px-6');
  readonly headingClass = input('font-heading text-xl font-bold text-ink');
  readonly clearClass = input('text-muted hover:text-ink');
  /** Grid classes for the list (narrow containers such as Layout F's drawer pass their own). */
  readonly listClass = input('grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4');
  readonly gridClass = input('');

  protected readonly recent = inject(RecentlyViewedStore);
  private readonly layout = inject(LayoutService);
  protected readonly card = computed(() => this.layout.skin()?.card ?? BaseProductCardComponent);
  protected readonly items = computed(() =>
    this.recent
      .products()
      .filter((p) => p.slug !== this.exclude() && this.recent.slugs().includes(p.slug))
      .slice(0, this.limit()),
  );

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    effect(() => {
      this.recent.slugs();
      untracked(() => void this.recent.load());
    });
  }
}
