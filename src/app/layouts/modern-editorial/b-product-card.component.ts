import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideCheck, LucideEye, LucideLoaderCircle, LucideMinus, LucidePlus } from '@lucide/angular';
import type { ProductSummary } from '../../core/models/catalog';
import { CartStore } from '../../core/stores/cart.store';
import { CatalogStore } from '../../core/stores/catalog.store';
import { ProductImageComponent } from '../../shared/components/product-image.component';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { WishlistButtonComponent } from '../shared/wishlist-button.component';

/**
 * Layout B product card (prototype B, "Product List"): a tall 3:4 photo with the
 * text set on a dark gradient at the bottom — serif title, one-line subtitle
 * (category), price on the left and a compact dark action on the right ("Quick
 * view" for products with options, "Add to cart" otherwise). On hover the photo
 * cross-fades to the second image and a centred "Quick view" button appears.
 */
@Component({
  selector: 'app-b-product-card',
  imports: [RouterLink, TranslatePipe, LocalizePipe, MoneyPipe, ProductImageComponent, WishlistButtonComponent, LucideEye, LucideCheck, LucideLoaderCircle, LucideMinus, LucidePlus],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @let p = product();
    <article class="group relative overflow-hidden rounded-card bg-primary text-primary-contrast">
      <a [routerLink]="['/products', p.slug]" class="block" [attr.aria-label]="p.name | localize">
        <div class="relative">
          <app-product-image
            [src]="p.image?.url"
            [alt]="p.name | localize"
            ratio="portrait"
            [priority]="priority()"
            [sizes]="sizes()"
            boxClass="bg-primary"
            imgClass="transition-[transform,opacity] duration-[900ms] ease-out group-hover:scale-[1.03]"
          />
          @if (p.secondaryImage; as second) {
            <div class="absolute inset-0 opacity-0 transition-opacity duration-700 ease-out group-hover:opacity-100 group-focus-within:opacity-100" aria-hidden="true">
              <app-product-image [src]="second.url" alt="" ratio="fill" [sizes]="sizes()" boxClass="absolute inset-0 bg-primary" />
            </div>
          }
          <div class="pointer-events-none absolute inset-0 bg-gradient-to-t from-primary/90 via-primary/10 to-transparent" aria-hidden="true"></div>
        </div>
      </a>

      @if (p.discountPercent) {
        <span class="absolute left-3 top-3 rounded-btn bg-accent px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-accent-contrast">{{ 'storefront.product.percentOff' | translate: { percent: p.discountPercent } }}</span>
      } @else if (p.flags.new) {
        <span class="absolute left-3 top-3 rounded-btn bg-canvas px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-ink">{{ 'storefront.product.new' | translate }}</span>
      }

      <div class="absolute right-3 top-3 z-10">
        <app-wishlist-button
          [slug]="p.slug"
          [name]="p.name | localize"
          [size]="17"
          buttonClass="grid size-9 place-items-center rounded-btn border border-primary-contrast/25 bg-primary/60 text-primary-contrast backdrop-blur-sm transition-colors hover:bg-primary"
        />
      </div>

      <!-- Centred hover trigger -->
      <button
        type="button"
        class="absolute left-1/2 top-[46%] -translate-x-1/2 -translate-y-1/2 scale-95 rounded-btn border border-primary-contrast/25 bg-primary/75 px-4 py-2 text-xs font-semibold tracking-wide text-primary-contrast opacity-0 backdrop-blur-sm transition-all duration-300 hover:bg-primary focus-visible:scale-100 focus-visible:opacity-100 group-hover:scale-100 group-hover:opacity-100"
        (click)="openQuick()"
      >
        <span class="inline-flex items-center gap-1.5"><svg lucideEye [size]="14"></svg>{{ 'skinB.quickView' | translate }}</span>
      </button>

      <div class="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-4">
        <div class="min-w-0">
          <h3 class="truncate font-heading text-lg leading-tight">{{ p.name | localize }}</h3>
          @if (subtitle(); as sub) {
            <p class="mt-0.5 truncate text-xs text-primary-contrast/70">{{ sub | localize }}</p>
          }
          <p class="mt-1.5 flex items-baseline gap-2 text-sm font-semibold tabular-nums">
            {{ (p.defaultVariant?.price ?? p.price) | money }}
            @if (p.compareAtPrice && p.compareAtPrice > p.price) {
              <span class="text-xs font-normal text-primary-contrast/60 line-through">{{ p.compareAtPrice | money }}</span>
            }
          </p>
        </div>
        @if (p.variantCount > 1 || soldOut()) {
          <button type="button" class="pointer-events-auto shrink-0 rounded-btn border border-primary-contrast/25 bg-primary/60 px-3 py-1.5 text-xs font-semibold backdrop-blur-sm transition-colors hover:bg-primary" (click)="openQuick()">
            {{ 'skinB.quickView' | translate }}
          </button>
        } @else if (inCart() > 0) {
          <div class="pointer-events-auto inline-flex shrink-0 items-stretch overflow-hidden rounded-btn border border-primary-contrast/25 bg-primary/60 text-xs font-semibold backdrop-blur-sm" role="group" [attr.aria-label]="'storefront.product.quantityFor' | translate: { name: (p.name | localize) }">
            <button type="button" class="grid w-8 place-items-center hover:bg-primary disabled:opacity-40" [disabled]="busy()" [attr.aria-label]="'storefront.product.decrease' | translate" (click)="step(-1)"><svg lucideMinus [size]="13"></svg></button>
            <span class="grid min-w-16 place-items-center px-1 tabular-nums" aria-live="polite">
              @if (busy()) {
                <svg lucideLoaderCircle [size]="13" class="animate-spin"></svg>
              } @else {
                {{ 'storefront.product.inCartCount' | translate: { count: inCart() } }}
              }
            </span>
            <button type="button" class="grid w-8 place-items-center hover:bg-primary disabled:opacity-40" [disabled]="busy() || inCart() >= maxQty()" [attr.aria-label]="'storefront.product.increase' | translate" (click)="step(1)"><svg lucidePlus [size]="13"></svg></button>
          </div>
        } @else {
          <button
            type="button"
            class="pointer-events-auto inline-flex shrink-0 items-center gap-1.5 rounded-btn border border-primary-contrast/25 bg-primary/60 px-3 py-1.5 text-xs font-semibold backdrop-blur-sm transition-colors hover:bg-primary disabled:opacity-60"
            [disabled]="busy()"
            [attr.aria-label]="'storefront.product.addToCartNamed' | translate: { name: (p.name | localize) }"
            (click)="add()"
          >
            @if (busy()) {
              <svg lucideLoaderCircle [size]="13" class="animate-spin"></svg>
            } @else if (justAdded()) {
              <svg lucideCheck [size]="13"></svg>{{ 'storefront.product.added' | translate }}
            } @else {
              {{ 'storefront.product.addToCart' | translate }}
            }
          </button>
        }
      </div>
    </article>
  `,
})
export class BProductCardComponent {
  readonly product = input.required<ProductSummary>();
  readonly priority = input(false);
  readonly sizes = input('(min-width: 1024px) 400px, (min-width: 768px) 33vw, 100vw');
  readonly quickView = output<ProductSummary>();
  /** The host page shows the quick-view overlay; otherwise "Quick view" opens the product page. */
  readonly quickViewEnabled = input(false);

  private readonly cart = inject(CartStore);
  private readonly catalog = inject(CatalogStore);
  private readonly router = inject(Router);

  protected readonly subtitle = computed(() => this.catalog.categories().find((c) => c.id === this.product().categoryId)?.name ?? null);
  protected readonly soldOut = computed(() => !this.product().defaultVariant || this.product().defaultVariant!.stock.status === 'out_of_stock');
  protected readonly busy = computed(() => this.cart.busyVariantId() === this.product().defaultVariant?.id);
  protected readonly justAdded = computed(() => !!this.product().defaultVariant && this.cart.lastAdded()?.variantId === this.product().defaultVariant!.id);

  protected readonly inCart = computed(() => (this.product().variantCount > 1 ? 0 : this.cart.quantityOf(this.product().defaultVariant?.id)));
  protected readonly maxQty = computed(() => Math.min(Math.max(this.product().defaultVariant?.stock.quantity ?? 0, 0), 99));

  protected openQuick(): void {
    if (this.quickViewEnabled()) this.quickView.emit(this.product());
    else void this.router.navigate(['/products', this.product().slug]);
  }

  protected step(delta: number): void {
    const id = this.product().defaultVariant?.id;
    if (!id) return;
    void this.cart.setQuantity(id, Math.min(Math.max(this.inCart() + delta, 0), this.maxQty()));
  }

  protected async add(): Promise<void> {
    const result = await this.cart.quickAdd(this.product());
    if (result === 'needs_options') this.openQuick();
  }
}
