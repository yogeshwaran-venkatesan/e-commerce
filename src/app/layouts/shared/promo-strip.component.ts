import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { LucideArrowRight } from '@lucide/angular';
import { OffersStore } from '../../core/stores/offers.store';
import { AppHrefDirective } from '../../shared/navigation/app-href.directive';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';

/**
 * Thin promo bar above the header on the home page (skins with a hero — `LayoutSkin.heroHome`).
 * Shows the shop's `strip` placement banners (title + optional subtitle, linked when the banner
 * has a link). The home page loads them (SSR-cached); nothing renders when there are none.
 */
@Component({
  selector: 'app-promo-strip',
  imports: [LocalizePipe, AppHrefDirective, LucideArrowRight],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block print:hidden' },
  template: `
    @if (banners().length) {
      <div class="bg-accent text-accent-contrast">
        <ul class="no-scrollbar mx-auto flex max-w-screen-2xl items-center justify-center gap-6 overflow-x-auto px-4 py-1.5 text-center text-xs font-medium sm:text-sm">
          @for (b of banners(); track b.id) {
            <li class="shrink-0">
              @if (b.linkUrl) {
                <a [appHref]="b.linkUrl" class="inline-flex items-center gap-1.5 underline-offset-4 hover:underline">
                  <span class="font-semibold">{{ b.title | localize }}</span>
                  @if (b.subtitle) {
                    <span class="opacity-85">{{ b.subtitle | localize }}</span>
                  }
                  <svg lucideArrowRight [size]="14" aria-hidden="true"></svg>
                </a>
              } @else {
                <span class="font-semibold">{{ b.title | localize }}</span>
                @if (b.subtitle) {
                  <span class="ml-1.5 opacity-85">{{ b.subtitle | localize }}</span>
                }
              }
            </li>
          }
        </ul>
      </div>
    }
  `,
})
export class PromoStripComponent {
  private readonly offers = inject(OffersStore);
  protected readonly banners = computed(() => this.offers.stripBanners().slice(0, 3));
}
