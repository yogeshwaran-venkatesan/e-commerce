import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideCheck, LucideLoaderCircle, LucidePlus, LucideX } from '@lucide/angular';
import type { ProductSummary } from '../../core/models/catalog';
import { CartStore, MAX_NOTE_LENGTH } from '../../core/stores/cart.store';
import { CatalogStore } from '../../core/stores/catalog.store';
import { createProductPurchase } from '../../core/stores/product-purchase';
import { ProductImageComponent } from '../../shared/components/product-image.component';
import { QuantityStepperComponent } from '../../shared/components/quantity-stepper.component';
import { RatingStarsComponent } from '../../shared/components/rating-stars.component';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { BaseErrorComponent } from '../base/base-states.component';
import { ProductNotFoundComponent } from '../shared/product-not-found.component';
import { ProductReviewsComponent } from '../shared/product-reviews.component';
import { RecentlyViewedComponent } from '../shared/recently-viewed.component';
import { ShareButtonComponent } from '../shared/share-button.component';
import { pickSides } from './f-data';
import { FListComponent } from './f-list.component';
import { StockAlertComponent } from '../shared/stock-alert.component';

type FTab = 'item' | 'sides';

/**
 * Layout F product detail = modifier drawer (prototype F, 3rd frame): the menu list
 * stays rendered, dimmed and inert, on the left; a right slide-over (w-full
 * max-w-md, orange → yellow) titled "Choose modifiers" with segmented tabs
 * (Customise | Sides): option pills (sizes), extra pills, special notes, side
 * dishes, quantity and a full-width dark "Add items · ₹total". Extras and sides
 * are real products added as their own cart lines; the note is stored on the main
 * line (CartStore.setNote). Closing returns to /products with the same filters.
 */
@Component({
  selector: 'app-f-detail',
  imports: [
    StockAlertComponent,
    TranslatePipe,
    LocalizePipe,
    MoneyPipe,
    ProductImageComponent,
    QuantityStepperComponent,
    RatingStarsComponent,
    BaseErrorComponent,
    ProductNotFoundComponent,
    ProductReviewsComponent,
    RecentlyViewedComponent,
    ShareButtonComponent,
    FListComponent,
    LucideX,
    LucideCheck,
    LucidePlus,
    LucideLoaderCircle,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'close()' },
  template: `
    @if (catalog.productState() === 'not_found') {
      <app-product-not-found />
    } @else {
      <app-f-list [dimmed]="true" />

      <div class="fixed inset-0 z-50" role="presentation">
        <button type="button" class="absolute inset-0 bg-ink/35 motion-safe:animate-[angadi-fade-in_.25s_ease-out]" [attr.aria-label]="'skinF.drawer.close' | translate" (click)="close()"></button>
        <aside
          #panel
          tabindex="-1"
          role="dialog"
          aria-modal="true"
          aria-labelledby="f-drawer-title"
          class="absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-gradient-to-b from-primary via-primary to-accent text-ink shadow-2xl outline-none motion-safe:animate-[angadi-slide-in_.32s_cubic-bezier(.22,1,.36,1)]"
        >
          <div class="flex items-center justify-between px-5 pb-3 pt-5">
            <h2 id="f-drawer-title" class="font-heading text-xl font-bold">{{ 'skinF.drawer.title' | translate }}</h2>
            @if (buy.product(); as sp) {
              <app-share-button
                class="ml-auto mr-2"
                [name]="sp.name | localize"
                [path]="'/products/' + sp.slug"
                buttonClass="grid size-9 place-items-center rounded-full bg-surface/25 transition-colors hover:bg-surface/50"
              />
            }
            <button type="button" class="grid size-9 place-items-center rounded-full bg-surface/25 transition-colors hover:bg-surface/50" [attr.aria-label]="'skinF.drawer.close' | translate" (click)="close()">
              <svg lucideX [size]="20"></svg>
            </button>
          </div>

          @switch (catalog.productState()) {
            @case ('error') {
              <div class="flex-1 px-5"><app-base-error (retry)="catalog.retryProduct()" /></div>
            }
            @default {
              @if (buy.product(); as p) {
                <!-- Segmented tabs -->
                <div class="px-5">
                  <div class="grid grid-cols-2 rounded-full bg-ink/10 p-1" role="tablist" [attr.aria-label]="'skinF.drawer.title' | translate">
                    @for (t of tabs; track t) {
                      <button
                        type="button"
                        role="tab"
                        [id]="'f-tab-' + t"
                        [attr.aria-selected]="tab() === t"
                        [attr.aria-controls]="'f-tabpanel'"
                        class="h-10 rounded-full text-sm font-semibold transition-all duration-200"
                        [class]="tab() === t ? 'bg-surface text-ink shadow-sm' : 'text-ink/75 hover:text-ink'"
                        (click)="tab.set(t)"
                      >
                        {{ 'skinF.drawer.tab.' + t | translate }}
                        @if (t === 'sides' && chosen().length) {
                          <span class="ml-1 rounded-full bg-ink px-1.5 text-[10px] text-surface tabular-nums">{{ chosen().length }}</span>
                        }
                      </button>
                    }
                  </div>
                </div>

                <div id="f-tabpanel" role="tabpanel" [attr.aria-labelledby]="'f-tab-' + tab()" class="min-h-0 flex-1 overflow-y-auto px-5 pb-4 pt-4">
                  @if (tab() === 'item') {
                    <!-- Product summary -->
                    <div class="flex gap-3 rounded-card bg-surface p-3 shadow-sm">
                      <div class="w-24 shrink-0 overflow-hidden rounded-card">
                        <app-product-image [src]="buy.images()[0]?.url" [alt]="p.name | localize" [priority]="true" sizes="96px" />
                      </div>
                      <div class="min-w-0">
                        <p class="font-heading text-base font-bold leading-snug">{{ p.name | localize }}</p>
                        @if (buy.reviewsOn() && p.rating.count > 0) {
                          <app-rating-stars class="mt-1" [rating]="p.rating.average" [count]="p.rating.count" [size]="12" tone="text-accent" />
                        }
                        @if (p.description) {
                          <p class="mt-1 line-clamp-2 text-xs text-muted">{{ p.description | localize }}</p>
                        }
                        <p class="mt-1 font-heading font-bold tabular-nums">{{ buy.price() | money }}</p>
                      </div>
                    </div>

                    @for (group of p.optionGroups; track group.name) {
                      <fieldset class="mt-5">
                        <legend class="text-sm font-bold">{{ buy.optionLabel(group.name) }}</legend>
                        <div class="mt-2 flex flex-wrap gap-2">
                          @for (value of group.values; track value) {
                            <button
                              type="button"
                              class="min-h-9 min-w-12 rounded-full px-4 text-sm font-semibold transition-all duration-200"
                              [class]="buy.isSelected(group.name, value) ? 'bg-ink text-surface shadow-md' : buy.isAvailable(group.name, value) ? 'bg-surface text-ink hover:-translate-y-px hover:shadow' : 'bg-surface/50 text-ink/50 line-through'"
                              [attr.aria-pressed]="buy.isSelected(group.name, value)"
                              (click)="buy.choose(group.name, value)"
                            >
                              {{ value }}
                            </button>
                          }
                        </div>
                      </fieldset>
                    }

                    @if (extras().length) {
                      <fieldset class="mt-5">
                        <legend class="text-sm font-bold">{{ 'skinF.drawer.extras' | translate }}</legend>
                        <div class="mt-2 flex flex-wrap gap-2">
                          @for (x of extras(); track x.id) {
                            <button
                              type="button"
                              class="inline-flex min-h-9 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-all duration-200"
                              [class]="isChosen(x.id) ? 'bg-ink text-surface shadow-md' : 'bg-surface text-ink hover:-translate-y-px hover:shadow'"
                              [attr.aria-pressed]="isChosen(x.id)"
                              (click)="toggle(x.id)"
                            >
                              @if (isChosen(x.id)) {
                                <svg lucideCheck [size]="14"></svg>
                              } @else {
                                <svg lucidePlus [size]="14"></svg>
                              }
                              {{ x.name | localize }} <span class="font-normal opacity-75 tabular-nums">{{ price(x) | money }}</span>
                            </button>
                          }
                        </div>
                      </fieldset>
                    }

                    <div class="mt-5">
                      <label for="f-note" class="text-sm font-bold">{{ 'skinF.drawer.notes' | translate }}</label>
                      <textarea
                        id="f-note"
                        rows="3"
                        [maxLength]="maxNote"
                        [value]="note()"
                        (input)="note.set($any($event.target).value)"
                        [placeholder]="'skinF.drawer.notesPlaceholder' | translate"
                        class="mt-2 w-full resize-none rounded-card border-0 bg-surface px-3.5 py-3 text-sm text-ink shadow-sm placeholder:text-muted focus:outline-none focus-visible:ring-4 focus-visible:ring-ink/15"
                      ></textarea>
                      <p class="mt-1 text-right text-[11px] tabular-nums text-ink/70">{{ note().length }}/{{ maxNote }}</p>
                    </div>

                    <app-product-reviews [product]="p" sectionClass="mt-5 rounded-card bg-surface p-4 shadow-sm" headingClass="font-heading text-base font-bold text-ink" starTone="text-accent" />
                    <app-recently-viewed
                      [exclude]="p.slug"
                      sectionClass="mt-5 rounded-card bg-surface p-4 shadow-sm"
                      headingClass="font-heading text-base font-bold text-ink"
                      listClass="grid grid-cols-2 gap-3"
                    />
                  } @else {
                    <!-- Sides -->
                    @if (sides().length) {
                      <ul class="grid grid-cols-2 gap-3">
                        @for (x of sides(); track x.id) {
                          <li>
                            <button
                              type="button"
                              class="group block w-full overflow-hidden rounded-card bg-surface text-left shadow-sm ring-2 transition-all duration-200 hover:-translate-y-0.5"
                              [class]="isChosen(x.id) ? 'ring-ink' : 'ring-transparent'"
                              [attr.aria-pressed]="isChosen(x.id)"
                              (click)="toggle(x.id)"
                            >
                              <span class="relative block">
                                <app-product-image [src]="x.image?.url" [alt]="''" ratio="landscape" sizes="180px" />
                                <span class="absolute right-2 top-2 grid size-7 place-items-center rounded-full shadow transition-colors" [class]="isChosen(x.id) ? 'bg-ink text-surface' : 'bg-surface text-ink'">
                                  @if (isChosen(x.id)) {
                                    <svg lucideCheck [size]="14"></svg>
                                  } @else {
                                    <svg lucidePlus [size]="14"></svg>
                                  }
                                </span>
                              </span>
                              <span class="block p-2.5">
                                <span class="line-clamp-1 text-sm font-semibold">{{ x.name | localize }}</span>
                                <span class="text-xs tabular-nums text-muted">{{ price(x) | money }}</span>
                              </span>
                            </button>
                          </li>
                        }
                      </ul>
                    } @else {
                      <p class="rounded-card bg-surface/70 p-4 text-sm">{{ 'skinF.drawer.noSides' | translate }}</p>
                    }
                  }
                </div>

                <!-- Footer -->
                <div class="space-y-3 border-t border-ink/10 bg-surface/30 px-5 pb-5 pt-4 backdrop-blur">
                  <div class="flex items-center justify-between gap-3">
                    <span class="text-sm font-bold">{{ 'storefront.product.quantity' | translate }}</span>
                    <app-quantity-stepper [value]="buy.quantity()" [max]="buy.maxQuantity()" [disabled]="!buy.canBuy()" (change)="buy.setQuantity($event)" />
                  </div>
                  @if (!buy.canBuy()) {
                    <p class="text-sm font-semibold text-ink">{{ buy.stockText() }}</p>
                  }
                  <app-stock-alert
                    [variant]="buy.variant()"
                    [productSlug]="p.slug"
                    [productName]="p.name | localize"
                    buttonClass="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full border-2 border-ink text-sm font-bold text-ink transition-opacity hover:opacity-80 disabled:opacity-50"
                  />
                  @if (error()) {
                    <p class="text-sm font-semibold text-ink" role="alert">{{ 'skinF.drawer.addFailed' | translate }}</p>
                  }
                  <button
                    type="button"
                    class="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink text-sm font-bold text-surface shadow-lg transition-[transform,opacity] hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                    [disabled]="!buy.canBuy() || adding()"
                    (click)="addItems()"
                  >
                    @if (adding()) {
                      <svg lucideLoaderCircle [size]="18" class="animate-spin"></svg>
                    }
                    @if (itemCount() > 1) {
                      {{ 'skinF.drawer.addItems' | translate: { count: itemCount(), total: (total() | money) } }}
                    } @else {
                      {{ 'skinF.drawer.addOne' | translate: { total: (total() | money) } }}
                    }
                  </button>
                </div>
              } @else {
                <div class="flex-1 space-y-4 px-5" aria-hidden="true">
                  <div class="h-10 rounded-full bg-surface/40"></div>
                  <div class="h-28 rounded-card bg-surface/40"></div>
                  <div class="h-20 rounded-card bg-surface/40"></div>
                </div>
              }
            }
          }
        </aside>
      </div>
    }
  `,
})
export class FDetailComponent {
  protected readonly catalog = inject(CatalogStore);
  protected readonly buy = createProductPurchase(this.catalog.product);
  private readonly cart = inject(CartStore);
  private readonly router = inject(Router);
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  protected readonly tabs: readonly FTab[] = ['item', 'sides'];
  protected readonly tab = signal<FTab>('item');
  protected readonly note = signal('');
  protected readonly selected = signal<ReadonlySet<string>>(new Set());
  protected readonly adding = signal(false);
  protected readonly error = signal(false);
  protected readonly maxNote = MAX_NOTE_LENGTH;

  protected readonly sides = computed(() => {
    const p = this.buy.product();
    return p ? pickSides(this.catalog.products(), p.id, p.categoryId, 6) : [];
  });
  protected readonly extras = computed(() => this.sides().slice(0, 3));
  protected readonly chosen = computed(() => this.sides().filter((s) => this.selected().has(s.id)));
  protected readonly itemCount = computed(() => this.buy.quantity() + this.chosen().length);
  protected readonly total = computed(() => this.buy.price() * this.buy.quantity() + this.chosen().reduce((sum, s) => sum + this.price(s), 0));

  constructor() {
    // New product → fresh drawer state (note pre-filled from an earlier add of the same item).
    effect(() => {
      const p = this.buy.product();
      untracked(() => {
        this.tab.set('item');
        this.selected.set(new Set());
        this.error.set(false);
        this.note.set(p?.defaultVariant ? this.cart.noteOf(p.defaultVariant.id) : '');
      });
    });
    // Move focus into the dialog when it opens.
    effect(() => this.panel()?.nativeElement.focus());
  }

  protected price(p: ProductSummary): number {
    return p.defaultVariant?.price ?? p.price;
  }

  protected isChosen(id: string): boolean {
    return this.selected().has(id);
  }

  protected toggle(id: string): void {
    this.selected.update((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  protected async addItems(): Promise<void> {
    this.adding.set(true);
    this.error.set(false);
    try {
      const ok = await this.buy.addToCart(this.note());
      if (!ok) {
        this.error.set(true);
        return;
      }
      for (const side of this.chosen()) {
        if (side.defaultVariant) await this.cart.add(side.defaultVariant.id, 1, side.name);
      }
      await this.close();
      this.cart.openDrawer();
    } finally {
      this.adding.set(false);
    }
  }

  protected close(): Promise<boolean> {
    return this.router.navigate(['/products'], { queryParamsHandling: 'preserve' });
  }
}
