import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, output, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideArrowRight, LucideCheck, LucideLoaderCircle, LucideX } from '@lucide/angular';
import { CatalogStore } from '../../core/stores/catalog.store';
import { createProductPurchase } from '../../core/stores/product-purchase';
import { firstSentence } from '../../core/stores/product-facts';
import { LanguageService } from '../../core/i18n/language.service';
import { ProductImageComponent } from '../../shared/components/product-image.component';
import { QuantityStepperComponent } from '../../shared/components/quantity-stepper.component';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

/**
 * Layout B "Quick view": a modal with the product's photos, price, options and
 * add-to-cart, without leaving the list. The full product (all variants) is loaded
 * through CatalogStore.ensureProducts — the skin never fetches by itself.
 */
@Component({
  selector: 'app-b-quick-view',
  imports: [RouterLink, TranslatePipe, LocalizePipe, MoneyPipe, ProductImageComponent, QuantityStepperComponent, LucideX, LucideArrowRight, LucideCheck, LucideLoaderCircle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'close.emit()' },
  template: `
    @if (slug()) {
      <div class="fixed inset-0 z-50 grid place-items-center p-0 sm:p-6" role="presentation">
        <button type="button" class="absolute inset-0 bg-ink/50 backdrop-blur-[2px] motion-safe:animate-[angadi-fade-in_.2s_ease-out]" [attr.aria-label]="'skinB.close' | translate" (click)="close.emit()"></button>
        <section
          #panel
          tabindex="-1"
          role="dialog"
          aria-modal="true"
          aria-labelledby="b-qv-title"
          class="relative grid max-h-dvh w-full max-w-4xl overflow-y-auto bg-canvas shadow-2xl outline-none motion-safe:animate-[angadi-pop-in_.28s_ease-out] sm:max-h-[90dvh] sm:rounded-card md:grid-cols-2"
        >
          <button type="button" class="absolute right-3 top-3 z-10 grid size-10 place-items-center bg-canvas/80 text-ink backdrop-blur hover:bg-canvas" [attr.aria-label]="'skinB.close' | translate" (click)="close.emit()">
            <svg lucideX [size]="20" [strokeWidth]="1.5"></svg>
          </button>

          @if (buy.product(); as p) {
            <div class="bg-surface">
              <app-product-image [src]="buy.images()[buy.activeImage()]?.url" [alt]="p.name | localize" ratio="portrait" sizes="(min-width: 768px) 450px, 100vw" />
              @if (buy.images().length > 1) {
                <div class="flex gap-2 p-3">
                  @for (img of buy.images(); track img.url; let i = $index) {
                    <button type="button" class="w-14 border transition-colors" [class]="i === buy.activeImage() ? 'border-ink' : 'border-transparent opacity-70 hover:opacity-100'" [attr.aria-label]="'storefront.product.showImage' | translate: { n: i + 1 }" [attr.aria-pressed]="i === buy.activeImage()" (click)="buy.activeImage.set(i)">
                      <app-product-image [src]="img.url" alt="" ratio="portrait" sizes="56px" />
                    </button>
                  }
                </div>
              }
            </div>
            <div class="flex flex-col p-6 sm:p-8">
              <h2 id="b-qv-title" class="pr-10 font-heading text-3xl leading-tight text-ink">{{ p.name | localize }}</h2>
              <p class="mt-3 flex items-baseline gap-3 text-lg tabular-nums text-ink">
                {{ buy.price() | money }}
                @if (buy.compareAt(); as c) {
                  <span class="text-sm text-muted line-through">{{ c | money }}</span>
                }
              </p>
              @if (summary()) {
                <p class="mt-4 text-sm leading-relaxed text-muted">{{ summary() }}</p>
              }

              @for (group of p.optionGroups; track group.name) {
                <fieldset class="mt-6">
                  <legend class="text-xs font-semibold uppercase tracking-[0.15em] text-ink">{{ buy.optionLabel(group.name) }}</legend>
                  <div class="mt-2.5 flex flex-wrap gap-2">
                    @for (value of group.values; track value) {
                      <button
                        type="button"
                        class="min-h-10 min-w-12 rounded-btn border px-3 text-sm transition-colors"
                        [class]="buy.isSelected(group.name, value) ? 'border-ink bg-primary text-primary-contrast' : buy.isAvailable(group.name, value) ? 'border-line text-ink hover:border-ink' : 'border-dashed border-line text-muted line-through'"
                        [attr.aria-pressed]="buy.isSelected(group.name, value)"
                        (click)="buy.choose(group.name, value)"
                      >
                        {{ value }}
                      </button>
                    }
                  </div>
                </fieldset>
              }

              <p class="mt-5 text-sm" [class]="'text-' + buy.stockTone()">{{ buy.stockText() }}</p>

              <div class="mt-4 flex flex-wrap items-center gap-3">
                <app-quantity-stepper [value]="buy.quantity()" [max]="buy.maxQuantity()" [disabled]="!buy.canBuy()" (change)="buy.setQuantity($event)" />
                <button
                  type="button"
                  class="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-btn bg-primary px-6 text-sm font-semibold uppercase tracking-[0.12em] text-primary-contrast transition-opacity hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-50"
                  [disabled]="!buy.canBuy() || buy.busy()"
                  (click)="buy.addToCart()"
                >
                  @if (buy.busy()) {
                    <svg lucideLoaderCircle [size]="16" class="animate-spin"></svg>
                  } @else if (buy.justAdded()) {
                    <svg lucideCheck [size]="16"></svg>{{ 'storefront.product.added' | translate }}
                  } @else {
                    {{ 'storefront.product.addToCart' | translate }}
                  }
                </button>
              </div>

              <a [routerLink]="['/products', p.slug]" (click)="close.emit()" class="mt-auto inline-flex items-center gap-2 pt-8 text-sm font-semibold text-ink underline-offset-4 hover:underline">
                {{ 'skinB.viewDetails' | translate }}<svg lucideArrowRight [size]="16"></svg>
              </a>
            </div>
          } @else {
            <div class="skeleton aspect-[3/4]" aria-hidden="true"></div>
            <div class="space-y-4 p-8" aria-hidden="true">
              <div class="skeleton h-8 w-3/4"></div>
              <div class="skeleton h-5 w-1/4"></div>
              <div class="skeleton h-20 w-full"></div>
              <div class="skeleton h-11 w-full"></div>
            </div>
            <p class="sr-only" role="status">{{ 'skinB.loading' | translate }}</p>
          }
        </section>
      </div>
    }
  `,
})
export class BQuickViewComponent {
  /** Slug of the product to show; null = closed. */
  readonly slug = input<string | null>(null);
  readonly close = output<void>();

  private readonly catalog = inject(CatalogStore);
  private readonly language = inject(LanguageService);
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  private readonly product = computed(() => {
    const s = this.slug();
    return s ? (this.catalog.details()[s] ?? null) : null;
  });
  protected readonly buy = createProductPurchase(this.product);
  protected readonly summary = computed(() => firstSentence(this.language.text(this.buy.product()?.description ?? undefined)));

  constructor() {
    effect(() => {
      const s = this.slug();
      if (s) void this.catalog.ensureProducts([s]);
    });
    effect(() => this.panel()?.nativeElement.focus());
  }
}
