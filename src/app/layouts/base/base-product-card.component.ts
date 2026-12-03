import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideCheck, LucideLoaderCircle, LucidePlus } from '@lucide/angular';
import type { ProductSummary } from '../../core/models/catalog';
import { CartStore } from '../../core/stores/cart.store';
import { TenantConfigService } from '../../core/tenant/tenant-config.service';
import { ProductImageComponent } from '../../shared/components/product-image.component';
import { RatingStarsComponent } from '../../shared/components/rating-stars.component';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

/** Product tile for the base skin: photo, badges, name, rating, price, quick add. */
@Component({
  selector: 'app-base-product-card',
  imports: [RouterLink, TranslatePipe, LocalizePipe, MoneyPipe, ProductImageComponent, RatingStarsComponent, LucidePlus, LucideCheck, LucideLoaderCircle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @let p = product();
    <article class="group flex h-full flex-col overflow-hidden rounded-card border border-line bg-surface transition-shadow duration-300 hover:shadow-lg">
      <a [routerLink]="['/products', p.slug]" class="relative block" [attr.aria-label]="p.name | localize">
        <app-product-image
          [src]="p.image?.url"
          [alt]="p.name | localize"
          [priority]="priority()"
          sizes="(min-width: 1280px) 20vw, (min-width: 768px) 30vw, 50vw"
          imgClass="transition-transform duration-500 group-hover:scale-[1.04]"
        />
        <div class="pointer-events-none absolute left-2.5 top-2.5 flex flex-col items-start gap-1.5">
          @if (p.discountPercent) {
            <span class="rounded-btn bg-danger px-2 py-0.5 text-[11px] font-bold text-surface">{{ 'storefront.product.percentOff' | translate: { percent: p.discountPercent } }}</span>
          } @else if (p.flags.new) {
            <span class="rounded-btn bg-primary px-2 py-0.5 text-[11px] font-bold text-primary-contrast">{{ 'storefront.product.new' | translate }}</span>
          }
          @if (soldOut()) {
            <span class="rounded-btn bg-ink/80 px-2 py-0.5 text-[11px] font-semibold text-surface">{{ 'storefront.product.outOfStock' | translate }}</span>
          }
        </div>
      </a>
      <div class="flex flex-1 flex-col gap-2 p-3.5">
        <a [routerLink]="['/products', p.slug]" class="line-clamp-2 min-h-10 text-sm font-medium leading-5 text-ink hover:text-primary">{{ p.name | localize }}</a>
        @if (reviewsOn() && p.rating.count > 0) {
          <app-rating-stars [rating]="p.rating.average" [count]="p.rating.count" />
        }
        <div class="mt-auto flex items-end justify-between gap-2 pt-1">
          <!-- One baseline row so a struck-through price never makes this card taller than its neighbours. -->
          <div class="flex min-w-0 items-baseline gap-1.5 overflow-hidden whitespace-nowrap">
            <span class="text-base font-bold tabular-nums text-ink">{{ (p.defaultVariant?.price ?? p.price) | money }}</span>
            @if (p.compareAtPrice && p.compareAtPrice > p.price) {
              <span class="truncate text-xs tabular-nums text-muted line-through">{{ p.compareAtPrice | money }}</span>
            }
          </div>
          <button
            type="button"
            class="grid size-10 shrink-0 place-items-center rounded-btn bg-primary text-primary-contrast transition-[transform,opacity] hover:opacity-90 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
            [disabled]="soldOut() || busy()"
            [attr.aria-label]="(p.variantCount > 1 ? 'storefront.product.chooseOptions' : 'storefront.product.addToCartNamed') | translate: { name: (p.name | localize) }"
            (click)="add()"
          >
            @if (busy()) {
              <svg lucideLoaderCircle [size]="18" class="animate-spin"></svg>
            } @else if (justAdded()) {
              <svg lucideCheck [size]="18"></svg>
            } @else {
              <svg lucidePlus [size]="18"></svg>
            }
          </button>
        </div>
      </div>
    </article>
  `,
})
export class BaseProductCardComponent {
  readonly product = input.required<ProductSummary>();
  readonly priority = input(false);

  private readonly cart = inject(CartStore);
  private readonly router = inject(Router);
  private readonly tenant = inject(TenantConfigService);

  protected readonly reviewsOn = computed(() => this.tenant.features()?.enable_reviews ?? false);
  protected readonly soldOut = computed(() => !this.product().defaultVariant || this.product().defaultVariant!.stock.status === 'out_of_stock');
  protected readonly busy = computed(() => !!this.product().defaultVariant && this.cart.busyVariantId() === this.product().defaultVariant!.id);
  protected readonly justAdded = computed(() => {
    const id = this.product().defaultVariant?.id;
    return !!id && this.cart.lastAdded()?.variantId === id;
  });

  protected async add(): Promise<void> {
    const result = await this.cart.quickAdd(this.product());
    if (result === 'needs_options') void this.router.navigate(['/products', this.product().slug]);
  }
}
