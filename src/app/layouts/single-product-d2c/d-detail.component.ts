import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideCheck, LucideChevronRight, LucideLoaderCircle, LucideShoppingBag, LucideTruck, LucideZoomIn, LucideZoomOut } from '@lucide/angular';
import { LanguageService } from '../../core/i18n/language.service';
import { CatalogStore } from '../../core/stores/catalog.store';
import { firstSentence, toFeatureList } from '../../core/stores/product-facts';
import { createProductPurchase } from '../../core/stores/product-purchase';
import { ProductImageComponent } from '../../shared/components/product-image.component';
import { QuantityStepperComponent } from '../../shared/components/quantity-stepper.component';
import { RatingStarsComponent } from '../../shared/components/rating-stars.component';
import { RevealDirective } from '../../shared/motion/reveal.directive';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { BaseErrorComponent } from '../base/base-states.component';
import { ProductNotFoundComponent } from '../shared/product-not-found.component';
import { ReviewComposerComponent } from '../shared/review-composer.component';
import { ShareButtonComponent } from '../shared/share-button.component';
import { DProductCardComponent } from './d-product-card.component';
import { StockAlertComponent } from '../shared/stock-alert.component';

type GsapLike = { to: (target: Element, vars: Record<string, unknown>) => unknown };

/** Max tilt of the 3D viewer in degrees, and its zoom factor. */
const TILT = 10;
const ZOOM = 1.8;

/**
 * Layout D product detail (prototype D): a dark, cinematic buy section (gallery,
 * serif name, price, options, quantity, gold "Add to cart"), then a centred
 * "Product specification" header over a 3-column showcase of rounded dark image
 * cards (feature text from the product description), then the "3D zoom" viewer on
 * a warm sand/olive gradient: the photo tilts with the pointer and zooms on
 * click / button (GSAP, browser only, off for reduced motion).
 */
@Component({
  selector: 'app-d-detail',
  imports: [
    StockAlertComponent,
    RouterLink,
    DatePipe,
    TranslatePipe,
    LocalizePipe,
    MoneyPipe,
    RevealDirective,
    ProductImageComponent,
    QuantityStepperComponent,
    RatingStarsComponent,
    ShareButtonComponent,
    ReviewComposerComponent,
    BaseErrorComponent,
    ProductNotFoundComponent,
    DProductCardComponent,
    LucideChevronRight,
    LucideShoppingBag,
    LucideCheck,
    LucideLoaderCircle,
    LucideTruck,
    LucideZoomIn,
    LucideZoomOut,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (catalog.productState()) {
      @case ('not_found') {
        <app-product-not-found />
      }
      @case ('error') {
        <div class="px-4 py-20"><app-base-error (retry)="catalog.retryProduct()" /></div>
      }
      @default {
        @if (buy.product(); as p) {
          <!-- Cinematic buy section -->
          <section class="bg-primary text-primary-contrast">
            <div class="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 lg:px-8">
              <nav class="flex flex-wrap items-center gap-1 text-xs text-primary-contrast/60" [attr.aria-label]="'storefront.product.breadcrumb' | translate">
                <a routerLink="/" class="hover:text-primary-contrast">{{ 'storefront.nav.home' | translate }}</a>
                <svg lucideChevronRight [size]="12"></svg>
                <a routerLink="/products" class="hover:text-primary-contrast">{{ 'skinD.nav.products' | translate }}</a>
                <svg lucideChevronRight [size]="12"></svg>
                <span class="line-clamp-1 text-primary-contrast/90" aria-current="page">{{ p.name | localize }}</span>
              </nav>

              <div class="mt-8 grid gap-10 lg:grid-cols-[1.1fr_1fr] lg:gap-16">
                <div>
                  <div class="overflow-hidden rounded-[1.75rem] shadow-2xl shadow-black/40 ring-1 ring-primary-contrast/10">
                    <app-product-image [src]="buy.images()[buy.activeImage()]?.url" [alt]="p.name | localize" ratio="portrait" [priority]="true" sizes="(min-width: 1024px) 620px, 100vw" boxClass="bg-primary" />
                  </div>
                  @if (buy.images().length > 1) {
                    <ul class="mt-4 flex gap-3" role="list">
                      @for (img of buy.images(); track img.url; let i = $index) {
                        <li class="w-20">
                          <button
                            type="button"
                            class="block w-full overflow-hidden rounded-card ring-2 transition"
                            [class]="i === buy.activeImage() ? 'ring-accent' : 'opacity-60 ring-transparent hover:opacity-100'"
                            [attr.aria-label]="'storefront.product.showImage' | translate: { n: i + 1 }"
                            [attr.aria-pressed]="i === buy.activeImage()"
                            (click)="buy.activeImage.set(i)"
                          >
                            <app-product-image [src]="img.url" alt="" sizes="80px" boxClass="bg-primary" />
                          </button>
                        </li>
                      }
                    </ul>
                  }
                </div>

                <div class="lg:pt-6">
                  @if (p.category; as c) {
                    <p class="text-xs font-semibold uppercase tracking-[0.25em] text-accent">{{ c.name | localize }}</p>
                  }
                  <h1 class="mt-3 font-heading text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">{{ p.name | localize }}</h1>
                  @if (buy.reviewsOn() && p.rating.count > 0) {
                    <div class="mt-3"><app-rating-stars [rating]="p.rating.average" [count]="p.rating.count" [size]="15" tone="text-accent" /></div>
                  }
                  @if (pitch(); as text) {
                    <p class="mt-5 max-w-lg text-base leading-relaxed text-primary-contrast/75">{{ text }}</p>
                  }

                  <div class="mt-7 flex flex-wrap items-baseline gap-3">
                    <span class="font-heading text-4xl font-semibold tabular-nums">{{ buy.price() | money }}</span>
                    @if (buy.compareAt(); as c) {
                      <span class="text-lg tabular-nums text-primary-contrast/50 line-through">{{ c | money }}</span>
                      <span class="rounded-btn bg-accent px-2.5 py-0.5 text-xs font-semibold text-accent-contrast">{{ 'storefront.product.percentOff' | translate: { percent: buy.discountPercent() } }}</span>
                    }
                  </div>
                  <p class="mt-1 text-xs text-primary-contrast/50">{{ 'storefront.product.taxIncluded' | translate }}</p>

                  @for (group of p.optionGroups; track group.name) {
                    @if (group.values.length === 1) {
                      <p class="mt-6 text-sm text-primary-contrast/85">{{ buy.optionLabel(group.name) }}: <span class="text-primary-contrast/55">{{ group.values[0] }}</span></p>
                    } @else {
                    <fieldset class="mt-6">
                      <legend class="text-sm font-medium text-primary-contrast/85">{{ buy.optionLabel(group.name) }}: <span class="text-primary-contrast/55">{{ buy.selection()[group.name] }}</span></legend>
                      <div class="mt-2.5 flex flex-wrap gap-2">
                        @for (value of group.values; track value) {
                          <button
                            type="button"
                            class="min-h-10 rounded-btn border px-5 text-sm font-medium transition-colors"
                            [class]="buy.isSelected(group.name, value) ? 'border-accent bg-accent text-accent-contrast' : buy.isAvailable(group.name, value) ? 'border-primary-contrast/25 text-primary-contrast hover:border-accent' : 'border-dashed border-primary-contrast/20 text-primary-contrast/40 line-through'"
                            [attr.aria-pressed]="buy.isSelected(group.name, value)"
                            (click)="buy.choose(group.name, value)"
                          >
                            {{ value }}
                          </button>
                        }
                      </div>
                    </fieldset>
                    }
                  }

                  <p class="mt-6 text-sm font-medium" [class]="buy.stockTone() === 'danger' ? 'text-danger' : 'text-accent'">{{ buy.stockText() }}</p>

                  <div class="mt-4 flex flex-wrap items-center gap-3">
                    <app-quantity-stepper [value]="buy.quantity()" [max]="buy.maxQuantity()" [disabled]="!buy.canBuy()" (change)="buy.setQuantity($event)" />
                    <button
                      type="button"
                      class="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-btn bg-accent px-8 text-sm font-semibold text-accent-contrast shadow-lg shadow-black/20 transition-[opacity,transform] hover:-translate-y-0.5 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none sm:min-w-60"
                      [disabled]="!buy.canBuy() || buy.busy()"
                      (click)="buy.addToCart()"
                    >
                      @if (buy.busy()) {
                        <svg lucideLoaderCircle [size]="18" class="animate-spin"></svg>
                      } @else if (buy.justAdded()) {
                        <svg lucideCheck [size]="18"></svg>{{ 'storefront.product.added' | translate }}
                      } @else {
                        <svg lucideShoppingBag [size]="18"></svg>{{ 'storefront.product.addToCart' | translate }}
                      }
                    </button>
                    <app-share-button
                      [name]="p.name | localize"
                      [path]="'/products/' + p.slug"
                      [size]="20"
                      buttonClass="grid size-12 place-items-center rounded-btn border border-primary-contrast/30 text-primary-contrast transition-colors hover:border-primary-contrast hover:bg-primary-contrast/10"
                    />
                  </div>
                  <app-stock-alert
                    class="mt-4"
                    tone="inverse"
                    [variant]="buy.variant()"
                    [productSlug]="p.slug"
                    [productName]="p.name | localize"
                    buttonClass="inline-flex h-12 items-center justify-center gap-2 rounded-btn bg-accent px-8 text-sm font-semibold text-accent-contrast shadow-lg shadow-black/20 transition-[opacity,transform] hover:-translate-y-0.5 disabled:opacity-50"
                  />
                  @if (buy.shippingNote(); as note) {
                    <p class="mt-6 flex items-center gap-2 text-sm text-primary-contrast/65"><svg lucideTruck [size]="18" class="text-accent"></svg>{{ note }}</p>
                  }
                </div>
              </div>
            </div>
          </section>

          <!-- Product specification showcase -->
          <section class="bg-surface py-16 sm:py-20" appReveal>
            <div class="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <div class="mx-auto max-w-2xl text-center" data-reveal>
                <h2 class="font-heading text-3xl font-semibold tracking-tight text-ink sm:text-4xl">{{ 'skinD.spec.title' | translate }}</h2>
                @if (p.description) {
                  <p class="mt-3 leading-relaxed text-muted">{{ p.description | localize }}</p>
                }
              </div>
              <ul class="mt-12 grid gap-5 md:grid-cols-3">
                @for (card of showcase(); track $index; let i = $index) {
                  <li data-reveal class="group relative isolate overflow-hidden rounded-[1.5rem] bg-primary text-primary-contrast">
                    <app-product-image [src]="card.image" alt="" ratio="portrait" sizes="(min-width: 768px) 400px, 100vw" boxClass="bg-primary" imgClass="opacity-70 transition-transform duration-700 ease-out group-hover:scale-105" />
                    <div class="absolute inset-0 bg-gradient-to-t from-primary via-primary/55 to-transparent" aria-hidden="true"></div>
                    <div class="absolute inset-x-0 bottom-0 p-6">
                      <p class="font-heading text-sm text-accent">{{ (i + 1).toString().padStart(2, '0') }}</p>
                      <p class="mt-2 font-heading text-xl font-semibold leading-snug">{{ card.title }}</p>
                      @if (card.text) {
                        <p class="mt-1.5 text-sm text-primary-contrast/70">{{ card.text }}</p>
                      }
                    </div>
                  </li>
                }
              </ul>
            </div>
          </section>

          <!-- 3D zoom viewer -->
          <section class="bg-[linear-gradient(135deg,var(--accent),color-mix(in_oklab,var(--accent)_62%,var(--success)))] py-16 text-accent-contrast sm:py-20" [attr.aria-labelledby]="'d-zoom-title'">
            <div class="mx-auto grid max-w-7xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-[1fr_1.1fr] lg:px-8">
              <div>
                <p class="font-heading text-[5.5rem] font-semibold leading-[0.85] tracking-tighter opacity-80 sm:text-[8rem]" aria-hidden="true">
                  {{ 'skinD.zoom.big1' | translate }}<br />{{ 'skinD.zoom.big2' | translate }}
                </p>
                <h2 id="d-zoom-title" class="mt-8 max-w-sm font-heading text-3xl font-semibold leading-tight">{{ 'skinD.zoom.title' | translate }}</h2>
                <p class="mt-3 max-w-sm text-sm opacity-75">{{ 'skinD.zoom.hint' | translate }}</p>
                <button
                  type="button"
                  class="mt-6 inline-flex h-11 items-center gap-2 rounded-btn bg-primary px-5 text-sm font-semibold text-primary-contrast transition-transform hover:-translate-y-0.5"
                  [attr.aria-pressed]="zoomed()"
                  aria-controls="d-zoom-stage"
                  (click)="toggleZoom()"
                >
                  @if (zoomed()) {
                    <svg lucideZoomOut [size]="18"></svg>{{ 'skinD.zoom.out' | translate }}
                  } @else {
                    <svg lucideZoomIn [size]="18"></svg>{{ 'skinD.zoom.in' | translate }}
                  }
                </button>
              </div>

              <div class="[perspective:1100px]">
                <div
                  #tilt
                  id="d-zoom-stage"
                  class="relative overflow-hidden rounded-[1.75rem] bg-primary shadow-2xl shadow-black/30 [transform-style:preserve-3d]"
                  [class]="zoomed() ? 'cursor-zoom-out' : 'cursor-zoom-in'"
                  (pointermove)="onPointerMove($event)"
                  (pointerleave)="onPointerLeave()"
                  (click)="toggleZoom($event)"
                >
                  <div #zoomTarget class="origin-center">
                    <app-product-image [src]="zoomImage()" [alt]="'skinD.zoom.alt' | translate: { name: (p.name | localize) }" ratio="square" sizes="(min-width: 1024px) 620px, 100vw" boxClass="bg-primary" />
                  </div>
                  <span class="pointer-events-none absolute bottom-4 right-4 rounded-btn bg-primary/80 px-3 py-1 text-xs font-medium text-primary-contrast backdrop-blur">
                    {{ (zoomed() ? 'skinD.zoom.zoomedBadge' : 'skinD.zoom.badge') | translate }}
                  </span>
                </div>
              </div>
            </div>
          </section>

          @if (buy.reviewsOn()) {
            <section class="bg-canvas py-16">
              <div class="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                <h2 class="font-heading text-3xl font-semibold tracking-tight text-ink">{{ 'storefront.product.reviews' | translate }}</h2>
                @if (catalog.reviews().length) {
                  <ul class="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    @for (r of catalog.reviews(); track r.id) {
                      <li class="rounded-card bg-surface p-5 shadow-sm">
                        <app-rating-stars [rating]="r.rating" [showCount]="false" tone="text-warning" />
                        @if (r.title) {
                          <p class="mt-2 font-heading font-semibold text-ink">{{ r.title }}</p>
                        }
                        @if (r.body) {
                          <p class="mt-1 text-sm leading-relaxed text-muted">{{ r.body }}</p>
                        }
                        <p class="mt-3 text-xs text-muted">{{ r.createdAt | date: 'mediumDate' }}</p>
                      </li>
                    }
                  </ul>
                } @else {
                  <p class="mt-3 text-sm text-muted">{{ 'storefront.product.noReviews' | translate }}</p>
                }
                <app-review-composer class="mt-8 max-w-2xl" [productId]="p.id" [productSlug]="p.slug" />
              </div>
            </section>
          }

          @if (catalog.related().length) {
            <section class="bg-surface py-16">
              <div class="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                <h2 class="font-heading text-3xl font-semibold tracking-tight text-ink">{{ 'storefront.product.related' | translate }}</h2>
                <ul class="mt-8 grid grid-cols-2 gap-x-5 gap-y-10 lg:grid-cols-4">
                  @for (r of catalog.related(); track r.id) {
                    <li><app-d-product-card [product]="r" /></li>
                  }
                </ul>
              </div>
            </section>
          }
        } @else {
          <div class="bg-primary px-4 py-16" aria-hidden="true">
            <div class="mx-auto grid max-w-7xl gap-10 lg:grid-cols-2">
              <div class="aspect-[3/4] rounded-[1.75rem] bg-primary-contrast/10"></div>
              <div class="space-y-5 pt-6">
                <div class="h-12 w-4/5 rounded bg-primary-contrast/10"></div>
                <div class="h-20 w-full rounded bg-primary-contrast/10"></div>
                <div class="h-12 w-1/2 rounded bg-primary-contrast/10"></div>
              </div>
            </div>
          </div>
        }
      }
    }
  `,
})
export class DDetailComponent {
  protected readonly catalog = inject(CatalogStore);
  protected readonly buy = createProductPurchase(this.catalog.product);
  private readonly language = inject(LanguageService);

  private readonly tilt = viewChild<ElementRef<HTMLElement>>('tilt');
  private readonly zoomTarget = viewChild<ElementRef<HTMLElement>>('zoomTarget');
  protected readonly zoomed = signal(false);
  private gsap: GsapLike | null = null;
  private reducedMotion = true;

  protected readonly pitch = computed(() => firstSentence(this.language.text(this.buy.product()?.description ?? undefined)));
  private readonly features = computed(() => toFeatureList(this.language.text(this.buy.product()?.description ?? undefined), 6));

  /** Three showcase cards: features first, then option ranges, then delivery — all product data. */
  protected readonly showcase = computed(() => {
    const p = this.buy.product();
    if (!p) return [];
    const photos = [...p.images.map((i) => i.url), ...this.catalog.related().map((r) => r.image?.url ?? null)].filter((u): u is string => !!u);
    const cards: Array<{ title: string; text: string | null }> = this.features().map((f) => ({ title: f, text: null }));
    for (const g of p.optionGroups) cards.push({ title: this.buy.optionLabel(g.name), text: g.values.join(' · ') });
    const ship = this.buy.shippingNote();
    if (ship) cards.push({ title: ship, text: null });
    return cards.slice(0, 3).map((c, i) => ({ ...c, image: photos.length ? photos[i % photos.length] : null }));
  });
  protected readonly zoomImage = computed(() => {
    const imgs = this.buy.images();
    return imgs[1]?.url ?? imgs[0]?.url ?? null;
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      void import('gsap').then((m) => {
        if (!destroyRef.destroyed) this.gsap = (m.gsap ?? m.default) as unknown as GsapLike;
      });
    });
  }

  protected onPointerMove(event: PointerEvent): void {
    const el = this.tilt()?.nativeElement;
    if (!el || !this.gsap || event.pointerType === 'touch') return;
    const r = el.getBoundingClientRect();
    const x = (event.clientX - r.left) / r.width; // 0..1
    const y = (event.clientY - r.top) / r.height;
    if (!this.reducedMotion) {
      this.gsap.to(el, { rotationY: (x - 0.5) * 2 * TILT, rotationX: (0.5 - y) * 2 * TILT, transformPerspective: 1100, duration: 0.6, ease: 'power3.out' });
    }
    const target = this.zoomTarget()?.nativeElement;
    if (target && this.zoomed()) target.style.transformOrigin = `${x * 100}% ${y * 100}%`;
  }

  protected onPointerLeave(): void {
    const el = this.tilt()?.nativeElement;
    if (el && this.gsap && !this.reducedMotion) this.gsap.to(el, { rotationX: 0, rotationY: 0, duration: 0.8, ease: 'power3.out' });
  }

  /** Click on the photo zooms at the pointer; the button zooms at the centre (keyboard). */
  protected toggleZoom(event?: MouseEvent): void {
    const next = !this.zoomed();
    this.zoomed.set(next);
    const target = this.zoomTarget()?.nativeElement;
    if (!target) return;
    if (event && next) {
      const r = target.getBoundingClientRect();
      target.style.transformOrigin = `${((event.clientX - r.left) / r.width) * 100}% ${((event.clientY - r.top) / r.height) * 100}%`;
    } else if (!event) {
      target.style.transformOrigin = '50% 50%';
    }
    const scale = next ? ZOOM : 1;
    if (this.gsap) this.gsap.to(target, { scale, duration: this.reducedMotion ? 0 : 0.6, ease: 'power3.out' });
    else target.style.transform = `scale(${scale})`;
  }
}
