import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideHeart } from '@lucide/angular';
import { WishlistStore } from '../../core/stores/wishlist.store';

/**
 * Heart toggle for the shared wishlist, usable by every skin. The skin styles the
 * button through `buttonClass` (size, background, colour); the heart fills with the
 * danger token when saved. `aria-pressed` + a named label make the state audible.
 * Renders nothing when the shop has `features.wishlist` off.
 */
@Component({
  selector: 'app-wishlist-button',
  imports: [TranslatePipe, LucideHeart],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `
    @if (enabled()) {
    <button
      type="button"
      [class]="buttonClass()"
      [attr.aria-pressed]="saved()"
      [attr.aria-label]="(saved() ? 'storefront.wishlist.removeNamed' : 'storefront.wishlist.addNamed') | translate: { name: name() }"
      [attr.title]="(saved() ? 'storefront.wishlist.remove' : 'storefront.wishlist.add') | translate"
      (click)="toggle($event)"
    >
      <!-- State styling lives on a wrapper: the icon directive owns the <svg> class attribute. -->
      <span
        class="grid place-items-center transition-transform duration-200 active:scale-90 data-[saved=true]:text-danger [&[data-saved=true]>svg]:fill-current"
        [attr.data-saved]="saved()"
        aria-hidden="true"
      >
        <svg lucideHeart [size]="size()"></svg>
      </span>
      @if (showLabel()) {
        <span>{{ (saved() ? 'storefront.wishlist.saved' : 'storefront.wishlist.add') | translate }}</span>
      }
    </button>
    }
  `,
})
export class WishlistButtonComponent {
  readonly slug = input.required<string>();
  /** Product name for the accessible label (already localized). */
  readonly name = input('');
  readonly size = input(18);
  readonly showLabel = input(false);
  readonly buttonClass = input(
    'grid size-9 place-items-center rounded-full bg-surface/90 text-ink shadow-sm backdrop-blur transition-colors hover:bg-surface',
  );

  private readonly wishlist = inject(WishlistStore);
  protected readonly saved = computed(() => this.wishlist.has(this.slug()));
  /** Hidden entirely when the shop has the wishlist feature off. */
  protected readonly enabled = this.wishlist.enabled;

  protected toggle(event: Event): void {
    // Cards often sit inside links: never follow the link when saving.
    event.preventDefault();
    event.stopPropagation();
    this.wishlist.toggle(this.slug());
  }
}
