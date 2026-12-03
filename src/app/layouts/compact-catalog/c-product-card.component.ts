import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideSlidersHorizontal } from '@lucide/angular';
import type { ProductSummary } from '../../core/models/catalog';
import { CartStore } from '../../core/stores/cart.store';
import { ProductImageComponent } from '../../shared/components/product-image.component';
import { QuantityStepperComponent } from '../../shared/components/quantity-stepper.component';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { WishlistButtonComponent } from '../shared/wishlist-button.component';

/**
 * Layout C compact card (prototype C, "Product List"): small square photo, 2-line
 * title, wishlist heart on the photo, red/amber "Stock alert" when stock is low or gone, bold price, and an
 * inline "Qty [ − ] n [ + ]" stepper bound straight to the cart quantity of the
 * product's default variant (0 = not in cart). Multi-variant products show an
 * "Options" link to the detail page instead.
 */
@Component({
  selector: 'app-c-product-card',
  imports: [RouterLink, TranslatePipe, LocalizePipe, MoneyPipe, ProductImageComponent, QuantityStepperComponent, WishlistButtonComponent, LucideSlidersHorizontal],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block h-full' },
  template: `
    @let p = product();
    <article class="group flex h-full flex-col rounded-card border border-line bg-surface p-2.5 transition-[border-color,box-shadow] duration-200 hover:border-primary/40 hover:shadow-md">
      <div class="relative">
        <a [routerLink]="['/products', p.slug]" class="relative block overflow-hidden rounded-card bg-canvas" tabindex="-1" aria-hidden="true">
          <app-product-image
            [src]="p.image?.url"
            [alt]="p.name | localize"
            [priority]="priority()"
            sizes="(min-width: 1024px) 220px, (min-width: 768px) 30vw, 45vw"
            imgClass="transition-transform duration-500 ease-out group-hover:scale-105"
            boxClass="bg-transparent"
          />
          @if (p.discountPercent) {
            <span class="absolute left-1.5 top-1.5 rounded-btn bg-accent px-1.5 py-0.5 text-[10px] font-bold text-accent-contrast">-{{ p.discountPercent }}%</span>
          }
        </a>
        <div class="absolute right-1.5 top-1.5">
          <app-wishlist-button
            [slug]="p.slug"
            [name]="p.name | localize"
            [size]="15"
            buttonClass="grid size-8 place-items-center rounded-full bg-surface/90 text-ink shadow-sm transition-colors hover:bg-surface hover:text-primary"
          />
        </div>
      </div>
      <a [routerLink]="['/products', p.slug]" class="mt-2 line-clamp-2 min-h-9 text-[13px] font-medium leading-[18px] text-ink hover:text-primary">{{ p.name | localize }}</a>
      <p class="mt-1 min-h-[18px] text-xs font-semibold" [class]="alert()?.tone ?? ''">
        @if (alert(); as a) {
          {{ a.key | translate: { count: a.count } }}
        }
      </p>
      <div class="flex items-baseline gap-1.5 overflow-hidden whitespace-nowrap">
        <span class="text-base font-bold tabular-nums text-ink">{{ (p.defaultVariant?.price ?? p.price) | money }}</span>
        @if (p.compareAtPrice && p.compareAtPrice > p.price) {
          <span class="truncate text-[11px] tabular-nums text-muted line-through">{{ p.compareAtPrice | money }}</span>
        }
      </div>
      <div class="mt-auto flex items-center justify-between gap-2 pt-2">
        @if (p.variantCount > 1) {
          <span class="text-xs text-muted">{{ 'skinC.variants' | translate: { count: p.variantCount } }}</span>
          <a [routerLink]="['/products', p.slug]" class="inline-flex h-8 items-center gap-1 rounded-btn border border-line px-2.5 text-xs font-semibold text-ink transition-colors hover:border-primary hover:text-primary">
            <svg lucideSlidersHorizontal [size]="13"></svg>{{ 'skinC.options' | translate }}
          </a>
        } @else {
          <span class="text-xs text-muted" [id]="'c-qty-' + p.id">{{ 'skinC.qty' | translate }}</span>
          <app-quantity-stepper
            [attr.aria-describedby]="'c-qty-' + p.id"
            [value]="inCart()"
            [min]="0"
            [max]="maxQuantity()"
            [dense]="true"
            [disabled]="soldOut() || busy()"
            (change)="setQuantity($event)"
          />
        }
      </div>
    </article>
  `,
})
export class CProductCardComponent {
  readonly product = input.required<ProductSummary>();
  readonly priority = input(false);
  private readonly cart = inject(CartStore);

  private readonly variant = computed(() => this.product().defaultVariant);
  protected readonly inCart = computed(() => this.cart.quantityOf(this.variant()?.id));
  protected readonly soldOut = computed(() => !this.variant() || this.variant()!.stock.status === 'out_of_stock');
  protected readonly busy = computed(() => this.cart.busyVariantId() === this.variant()?.id);
  protected readonly maxQuantity = computed(() => Math.max(1, Math.min(this.variant()?.stock.quantity ?? 1, 99)));
  /** Red when sold out, amber when only a few are left; nothing otherwise. */
  protected readonly alert = computed(() => {
    const v = this.variant();
    if (!v || v.stock.status === 'out_of_stock') return { key: 'skinC.stockOut', count: 0, tone: 'text-danger' };
    if (v.stock.status === 'low_stock') return { key: 'skinC.stockLow', count: v.stock.quantity, tone: 'text-warning' };
    return null;
  });

  protected async setQuantity(next: number): Promise<void> {
    const v = this.variant();
    if (!v) return;
    const current = this.inCart();
    if (current === 0 && next > 0) await this.cart.add(v.id, next, this.product().name);
    else await this.cart.setQuantity(v.id, next);
  }
}
