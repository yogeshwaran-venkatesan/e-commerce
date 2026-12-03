import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideCheck, LucideClock, LucideLoaderCircle, LucidePlus } from '@lucide/angular';
import type { ProductSummary } from '../../core/models/catalog';
import { CartStore } from '../../core/stores/cart.store';
import { TenantConfigService } from '../../core/tenant/tenant-config.service';
import { ProductImageComponent } from '../../shared/components/product-image.component';
import { QuantityStepperComponent } from '../../shared/components/quantity-stepper.component';
import { RatingStarsComponent } from '../../shared/components/rating-stars.component';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

/**
 * Layout F horizontal quick-add card (prototype F "List-pane"): thumbnail left;
 * title, stars, ETA and price in the middle; orange "+ Add" pill right. Items with
 * options (sizes) open the modifier drawer (detail route) instead; single items
 * already in the cart show an inline stepper.
 */
@Component({
  selector: 'app-f-quick-card',
  imports: [RouterLink, TranslatePipe, LocalizePipe, MoneyPipe, ProductImageComponent, RatingStarsComponent, QuantityStepperComponent, LucidePlus, LucideClock, LucideLoaderCircle, LucideCheck],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @let p = product();
    <article class="group flex items-center gap-3 rounded-card border border-line bg-surface p-2.5 transition-[box-shadow,transform] duration-300 hover:-translate-y-px hover:shadow-md hover:shadow-ink/5 sm:gap-4 sm:p-3">
      <a [routerLink]="['/products', p.slug]" queryParamsHandling="preserve" class="w-20 shrink-0 overflow-hidden rounded-card sm:w-24" tabindex="-1" aria-hidden="true">
        <app-product-image [src]="p.image?.url" [alt]="p.name | localize" [priority]="priority()" sizes="96px" imgClass="transition-transform duration-500 group-hover:scale-105" />
      </a>
      <div class="min-w-0 flex-1">
        <a [routerLink]="['/products', p.slug]" queryParamsHandling="preserve" class="line-clamp-2 font-heading text-[15px] font-semibold leading-snug text-ink hover:text-primary">{{ p.name | localize }}</a>
        <div class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
          @if (reviewsOn() && p.rating.count > 0) {
            <app-rating-stars [rating]="p.rating.average" [count]="p.rating.count" [size]="12" tone="text-accent" />
          }
          @if (eta()) {
            <span class="inline-flex items-center gap-1"><svg lucideClock [size]="12"></svg>{{ eta() }}</span>
          }
        </div>
        <div class="mt-1.5 flex items-baseline gap-1.5">
          <span class="font-heading text-base font-bold tabular-nums text-ink">{{ (p.defaultVariant?.price ?? p.price) | money }}</span>
          @if (p.compareAtPrice && p.compareAtPrice > p.price) {
            <span class="text-xs tabular-nums text-muted line-through">{{ p.compareAtPrice | money }}</span>
          }
          @if (p.variantCount > 1) {
            <span class="text-xs text-muted">{{ 'skinF.card.options' | translate: { count: p.variantCount } }}</span>
          }
        </div>
      </div>

      @if (soldOut()) {
        <span class="shrink-0 rounded-full bg-canvas px-3 py-1.5 text-xs font-semibold text-muted">{{ 'storefront.product.outOfStock' | translate }}</span>
      } @else if (p.variantCount > 1) {
        <a
          [routerLink]="['/products', p.slug]"
          queryParamsHandling="preserve"
          class="inline-flex h-10 shrink-0 items-center gap-1 rounded-full bg-primary px-4 text-sm font-semibold text-primary-contrast shadow-sm shadow-primary/30 transition-[transform,opacity] hover:opacity-90 active:scale-95"
          [attr.aria-label]="'storefront.product.chooseOptions' | translate: { name: (p.name | localize) }"
        >
          <svg lucidePlus [size]="16"></svg>{{ 'skinF.card.add' | translate }}
        </a>
      } @else if (inCart() > 0) {
        <app-quantity-stepper
          class="shrink-0"
          [value]="inCart()"
          [min]="0"
          [max]="p.defaultVariant!.stock.quantity"
          [dense]="true"
          [disabled]="busy()"
          (change)="cart.setQuantity(p.defaultVariant!.id, $event)"
        />
      } @else {
        <button
          type="button"
          class="inline-flex h-10 shrink-0 items-center gap-1 rounded-full bg-primary px-4 text-sm font-semibold text-primary-contrast shadow-sm shadow-primary/30 transition-[transform,opacity] hover:opacity-90 active:scale-95 disabled:opacity-50"
          [disabled]="busy()"
          [attr.aria-label]="'storefront.product.addToCartNamed' | translate: { name: (p.name | localize) }"
          (click)="add()"
        >
          @if (busy()) {
            <svg lucideLoaderCircle [size]="16" class="animate-spin"></svg>
          } @else if (justAdded()) {
            <svg lucideCheck [size]="16"></svg>
          } @else {
            <svg lucidePlus [size]="16"></svg>
          }
          {{ 'skinF.card.add' | translate }}
        </button>
      }
    </article>
  `,
})
export class FQuickCardComponent {
  readonly product = input.required<ProductSummary>();
  /** Delivery-time text from the shop's shipping options (data, not code). */
  readonly eta = input<string | null>(null);
  readonly priority = input(false);

  protected readonly cart = inject(CartStore);
  private readonly router = inject(Router);
  private readonly tenant = inject(TenantConfigService);

  protected readonly reviewsOn = computed(() => this.tenant.features()?.enable_reviews ?? false);
  protected readonly soldOut = computed(() => !this.product().defaultVariant || this.product().defaultVariant!.stock.status === 'out_of_stock');
  protected readonly inCart = computed(() => this.cart.quantityOf(this.product().defaultVariant?.id));
  protected readonly busy = computed(() => this.cart.busyVariantId() === this.product().defaultVariant?.id);
  protected readonly justAdded = computed(() => this.cart.lastAdded()?.variantId === this.product().defaultVariant?.id);

  protected async add(): Promise<void> {
    const result = await this.cart.quickAdd(this.product());
    if (result === 'needs_options') void this.router.navigate(['/products', this.product().slug], { queryParamsHandling: 'preserve' });
  }
}
