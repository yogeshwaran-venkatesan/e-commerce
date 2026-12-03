import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideCheck, LucideLoaderCircle, LucidePlus } from '@lucide/angular';
import type { ProductSummary } from '../../core/models/catalog';
import { CartStore } from '../../core/stores/cart.store';
import { ProductImageComponent } from '../../shared/components/product-image.component';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

/**
 * Layout D compact product card (accessories, beans, the "rest of the catalogue"):
 * rounded photo, serif name, price and a round add button. Multi-variant products
 * (e.g. coffee grinds) open the detail page to choose.
 */
@Component({
  selector: 'app-d-product-card',
  imports: [RouterLink, TranslatePipe, LocalizePipe, MoneyPipe, ProductImageComponent, LucidePlus, LucideCheck, LucideLoaderCircle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block h-full' },
  template: `
    @let p = product();
    <article class="group flex h-full flex-col">
      <a [routerLink]="['/products', p.slug]" class="relative block overflow-hidden rounded-card" tabindex="-1" aria-hidden="true">
        <app-product-image [src]="p.image?.url" [alt]="p.name | localize" ratio="portrait" sizes="(min-width: 1024px) 300px, 45vw" imgClass="transition-transform duration-700 ease-out group-hover:scale-105" />
        @if (p.discountPercent) {
          <span class="absolute left-3 top-3 rounded-btn bg-accent px-2.5 py-1 text-[11px] font-semibold text-accent-contrast">{{ 'storefront.product.percentOff' | translate: { percent: p.discountPercent } }}</span>
        } @else if (p.flags.new) {
          <span class="absolute left-3 top-3 rounded-btn bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-contrast">{{ 'storefront.product.new' | translate }}</span>
        }
      </a>
      <div class="mt-3 flex flex-1 items-start justify-between gap-3">
        <div class="min-w-0">
          <a [routerLink]="['/products', p.slug]" class="line-clamp-2 font-heading text-base font-semibold leading-snug" [class]="dark() ? 'text-primary-contrast' : 'text-ink'">{{ p.name | localize }}</a>
          <p class="mt-1 text-sm tabular-nums" [class]="dark() ? 'text-primary-contrast/75' : 'text-muted'">
            {{ (p.defaultVariant?.price ?? p.price) | money }}
            @if (p.compareAtPrice && p.compareAtPrice > p.price) {
              <span class="ml-1 text-xs line-through opacity-70">{{ p.compareAtPrice | money }}</span>
            }
          </p>
        </div>
        <button
          type="button"
          class="grid size-10 shrink-0 place-items-center rounded-full transition-[transform,opacity] hover:scale-105 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
          [class]="dark() ? 'bg-accent text-accent-contrast' : 'bg-primary text-primary-contrast'"
          [disabled]="soldOut() || busy()"
          [attr.aria-label]="(p.variantCount > 1 ? 'storefront.product.chooseOptions' : 'storefront.product.addToCartNamed') | translate: { name: (p.name | localize) }"
          (click)="add()"
        >
          @if (busy()) {
            <svg lucideLoaderCircle [size]="17" class="animate-spin"></svg>
          } @else if (justAdded()) {
            <svg lucideCheck [size]="17"></svg>
          } @else {
            <svg lucidePlus [size]="17"></svg>
          }
        </button>
      </div>
    </article>
  `,
})
export class DProductCardComponent {
  readonly product = input.required<ProductSummary>();
  /** Card sits on a dark (espresso) section. */
  readonly dark = input(false);
  private readonly cart = inject(CartStore);
  private readonly router = inject(Router);

  protected readonly soldOut = computed(() => !this.product().defaultVariant || this.product().defaultVariant!.stock.status === 'out_of_stock');
  protected readonly busy = computed(() => this.cart.busyVariantId() === this.product().defaultVariant?.id);
  protected readonly justAdded = computed(() => !!this.product().defaultVariant && this.cart.lastAdded()?.variantId === this.product().defaultVariant!.id);

  protected async add(): Promise<void> {
    const result = await this.cart.quickAdd(this.product());
    if (result === 'needs_options') void this.router.navigate(['/products', this.product().slug]);
  }
}
