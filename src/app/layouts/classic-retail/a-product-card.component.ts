import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideCheck, LucideLoaderCircle, LucideMinus, LucidePlus, LucideShoppingCart } from '@lucide/angular';
import type { ProductSummary } from '../../core/models/catalog';
import { CartStore } from '../../core/stores/cart.store';
import { TenantConfigService } from '../../core/tenant/tenant-config.service';
import { ProductImageComponent } from '../../shared/components/product-image.component';
import { RatingStarsComponent } from '../../shared/components/rating-stars.component';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { WishlistButtonComponent } from '../shared/wishlist-button.component';

/**
 * Layout A product card (prototype A, "Product List"): white bordered card, centred
 * square photo on a light panel, 2-line title, gold stars + review count, bold
 * price, full-width navy "Add to Cart". Multi-variant products go to the detail page.
 * Once a single-variant product is in the cart the button becomes a − qty + stepper
 * (capped at stock); the heart saves it to the wishlist.
 */
@Component({
  selector: 'app-a-product-card',
  imports: [RouterLink, TranslatePipe, LocalizePipe, MoneyPipe, ProductImageComponent, RatingStarsComponent, WishlistButtonComponent, LucideShoppingCart, LucideLoaderCircle, LucideCheck, LucideMinus, LucidePlus],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block h-full' },
  template: `
    @let p = product();
    <article class="group flex h-full flex-col overflow-hidden rounded-card border border-line bg-surface transition-shadow duration-300 hover:shadow-lg hover:shadow-primary/5">
      <div class="relative">
      <a [routerLink]="['/products', p.slug]" class="block overflow-hidden bg-canvas" tabindex="-1" aria-hidden="true">
        <app-product-image
          [src]="p.image?.url"
          [alt]="p.name | localize"
          [priority]="priority()"
          sizes="(min-width: 1536px) 300px, (min-width: 1024px) 24vw, (min-width: 640px) 45vw, 90vw"
          imgClass="transition-transform duration-500 ease-out group-hover:scale-[1.04]"
          boxClass="bg-transparent"
        />
        @if (p.discountPercent) {
          <span class="absolute left-2.5 top-2.5 rounded-btn bg-danger px-2 py-0.5 text-[11px] font-bold text-surface">{{ 'storefront.product.percentOff' | translate: { percent: p.discountPercent } }}</span>
        } @else if (p.flags.new) {
          <span class="absolute left-2.5 top-2.5 rounded-btn bg-accent px-2 py-0.5 text-[11px] font-bold text-accent-contrast">{{ 'storefront.product.new' | translate }}</span>
        }
      </a>
      <div class="absolute right-2.5 top-2.5"><app-wishlist-button [slug]="p.slug" [name]="p.name | localize" /></div>
      </div>
      <div class="flex flex-1 flex-col p-3.5">
        <a [routerLink]="['/products', p.slug]" class="line-clamp-2 min-h-10 text-sm font-medium leading-5 text-ink hover:text-accent">{{ p.name | localize }}</a>
        @if (reviewsOn()) {
          <!-- Fixed-height row keeps cards aligned whether or not a product has reviews yet. -->
          <div class="mt-1.5 h-4">
            @if (p.rating.count > 0) {
              <app-rating-stars [rating]="p.rating.average" [count]="p.rating.count" [size]="13" tone="text-warning" />
            }
          </div>
        }
        <div class="mt-2 flex items-baseline gap-1.5 overflow-hidden whitespace-nowrap">
          <span class="text-lg font-extrabold tabular-nums text-ink">{{ (p.defaultVariant?.price ?? p.price) | money }}</span>
          @if (p.compareAtPrice && p.compareAtPrice > p.price) {
            <span class="truncate text-xs tabular-nums text-muted line-through">{{ p.compareAtPrice | money }}</span>
          }
        </div>
        @if (inCart() > 0) {
          <div class="mt-3 flex h-10 items-stretch overflow-hidden rounded-btn bg-primary text-primary-contrast" role="group" [attr.aria-label]="'storefront.product.quantityFor' | translate: { name: (p.name | localize) }">
            <button type="button" class="grid w-11 place-items-center transition-colors hover:bg-primary-contrast/10 disabled:opacity-40" [disabled]="busy()" [attr.aria-label]="'storefront.product.decrease' | translate" (click)="step(-1)">
              <svg lucideMinus [size]="16"></svg>
            </button>
            <span class="grid flex-1 place-items-center text-sm font-semibold tabular-nums" aria-live="polite">
              @if (busy()) {
                <svg lucideLoaderCircle [size]="16" class="animate-spin"></svg>
              } @else {
                {{ 'storefront.product.inCartCount' | translate: { count: inCart() } }}
              }
            </span>
            <button type="button" class="grid w-11 place-items-center transition-colors hover:bg-primary-contrast/10 disabled:opacity-40" [disabled]="busy() || inCart() >= maxQty()" [attr.aria-label]="'storefront.product.increase' | translate" (click)="step(1)">
              <svg lucidePlus [size]="16"></svg>
            </button>
          </div>
        } @else {
        <button
          type="button"
          class="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-btn bg-primary text-sm font-semibold text-primary-contrast transition-[opacity,transform] hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
          [disabled]="soldOut() || busy()"
          [attr.aria-label]="(p.variantCount > 1 ? 'storefront.product.chooseOptions' : 'storefront.product.addToCartNamed') | translate: { name: (p.name | localize) }"
          (click)="add()"
        >
          @if (busy()) {
            <svg lucideLoaderCircle [size]="16" class="animate-spin"></svg>
          } @else if (justAdded()) {
            <svg lucideCheck [size]="16"></svg>{{ 'storefront.product.added' | translate }}
          } @else if (soldOut()) {
            {{ 'storefront.product.outOfStock' | translate }}
          } @else if (p.variantCount > 1) {
            {{ 'storefront.product.selectOptions' | translate }}
          } @else {
            <svg lucideShoppingCart [size]="16"></svg>{{ 'storefront.product.addToCart' | translate }}
          }
        </button>
        }
      </div>
    </article>
  `,
})
export class AProductCardComponent {
  readonly product = input.required<ProductSummary>();
  readonly priority = input(false);
  private readonly cart = inject(CartStore);
  private readonly router = inject(Router);
  private readonly tenant = inject(TenantConfigService);

  protected readonly reviewsOn = computed(() => this.tenant.features()?.enable_reviews ?? false);
  protected readonly soldOut = computed(() => !this.product().defaultVariant || this.product().defaultVariant!.stock.status === 'out_of_stock');
  protected readonly busy = computed(() => this.cart.busyVariantId() === this.product().defaultVariant?.id);
  protected readonly justAdded = computed(() => !!this.product().defaultVariant && this.cart.lastAdded()?.variantId === this.product().defaultVariant!.id);

  /** How many of this card's (single) variant are in the cart; 0 for multi-variant products. */
  protected readonly inCart = computed(() => (this.product().variantCount > 1 ? 0 : this.cart.quantityOf(this.product().defaultVariant?.id)));
  protected readonly maxQty = computed(() => Math.min(Math.max(this.product().defaultVariant?.stock.quantity ?? 0, 0), 99));

  protected step(delta: number): void {
    const id = this.product().defaultVariant?.id;
    if (!id) return;
    const next = Math.min(Math.max(this.inCart() + delta, 0), this.maxQty());
    void this.cart.setQuantity(id, next);
  }

  protected async add(): Promise<void> {
    const result = await this.cart.quickAdd(this.product());
    if (result === 'needs_options') void this.router.navigate(['/products', this.product().slug]);
  }
}
