import { ChangeDetectionStrategy, Component, afterNextRender, computed, inject, signal } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideArrowRight, LucideBike, LucideCircleCheck, LucideCircleX, LucideClock, LucideExternalLink, LucideMapPin, LucideSearch, LucideStore } from '@lucide/angular';
import { ShopConfigService } from '../../core/config/shop-config.service';
import { LanguageService } from '../../core/i18n/language.service';
import { CatalogStore } from '../../core/stores/catalog.store';
import { CheckoutStore } from '../../core/stores/checkout.store';
import { ProductImageComponent } from '../../shared/components/product-image.component';
import { RevealDirective } from '../../shared/motion/reveal.directive';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { BaseErrorComponent } from '../base/base-states.component';
import { createFData } from './f-data';
import { FQuickCardComponent } from './f-quick-card.component';

const ETA_TONES = ['bg-success/10 text-success ring-success/25', 'bg-warning/10 text-warning ring-warning/25', 'bg-primary/10 text-primary ring-primary/25'] as const;

/**
 * Layout F home (prototype F): centred "Deliver to your location" hero with a pin
 * pincode field + round orange search button (serviceability from the shop's
 * pincodes), round category bubbles, colour-coded ETA pills from the shop's
 * shipping options + the pincode status, a subtle map strip (OpenStreetMap, lazy),
 * then the popular items as quick-add cards.
 */
@Component({
  selector: 'app-f-home',
  imports: [
    RouterLink,
    TranslatePipe,
    LocalizePipe,
    ProductImageComponent,
    RevealDirective,
    BaseErrorComponent,
    FQuickCardComponent,
    LucideMapPin,
    LucideSearch,
    LucideClock,
    LucideCircleCheck,
    LucideCircleX,
    LucideArrowRight,
    LucideExternalLink,
    LucideBike,
    LucideStore,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- Hero -->
    <section class="relative overflow-hidden bg-gradient-to-b from-accent/15 via-surface to-surface">
      <div class="mx-auto max-w-3xl px-4 pb-8 pt-12 text-center sm:pb-10 sm:pt-16" appReveal>
        <h1 data-reveal class="font-heading text-3xl font-bold tracking-tight text-ink sm:text-5xl">{{ 'skinF.home.title' | translate }}</h1>
        <p data-reveal class="mx-auto mt-3 max-w-xl text-sm text-muted sm:text-base">{{ tagline() }}</p>

        <form data-reveal class="relative mx-auto mt-7 max-w-xl" (submit)="checkPincode($event, pin.value)">
          <label for="f-pincode" class="sr-only">{{ 'skinF.home.pincodeLabel' | translate }}</label>
          <svg lucideMapPin [size]="20" class="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-muted"></svg>
          <input
            #pin
            id="f-pincode"
            type="text"
            inputmode="numeric"
            autocomplete="postal-code"
            maxlength="6"
            [value]="ready() ? checkout.deliveryPincode() : ''"
            [placeholder]="'skinF.home.pincodePlaceholder' | translate"
            class="h-14 w-full rounded-full border border-line bg-surface pl-12 pr-16 text-base text-ink shadow-lg shadow-ink/5 placeholder:text-muted focus:border-primary focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/15"
          />
          <button
            type="submit"
            class="absolute right-2 top-2 grid size-10 place-items-center rounded-full bg-primary text-primary-contrast shadow-md shadow-primary/40 transition-transform hover:scale-105 active:scale-95"
            [attr.aria-label]="'skinF.home.check' | translate"
          >
            <svg lucideSearch [size]="18"></svg>
          </button>
        </form>
        <p class="mt-3 min-h-5 text-sm" aria-live="polite" [class]="statusTone()">
          @if (ready()) {
            @switch (checkout.deliveryPincodeStatus()) {
              @case ('serviceable') { {{ 'skinF.home.serviceable' | translate: { pincode: checkout.deliveryPincode() } }} }
              @case ('not_serviceable') { {{ 'skinF.home.notServiceable' | translate: { pincode: checkout.deliveryPincode() } }} }
              @case ('invalid') { {{ 'skinF.home.invalid' | translate }} }
              @default {
                @if (checkout.serviceablePincodes()) {
                  {{ 'skinF.home.hint' | translate }}
                }
              }
            }
          }
        </p>
      </div>
    </section>

    <div class="mx-auto max-w-5xl px-4 sm:px-6">
      @if (catalog.homeState() === 'error') {
        <div class="py-10"><app-base-error (retry)="catalog.loadHome()" /></div>
      }

      <!-- Category bubbles -->
      <nav class="no-scrollbar -mx-4 flex snap-x justify-start gap-5 overflow-x-auto px-4 pb-2 sm:justify-center sm:gap-7" [attr.aria-label]="'storefront.nav.categories' | translate">
        @for (c of catalog.topCategories(); track c.id) {
          <a routerLink="/products" [fragment]="'f-cat-' + c.slug" class="group flex w-20 shrink-0 snap-start flex-col items-center gap-2 text-center sm:w-24">
            <span class="block size-16 overflow-hidden rounded-full ring-4 ring-accent/25 transition-[transform,box-shadow] duration-300 group-hover:-translate-y-1 group-hover:ring-primary/40 sm:size-20">
              <app-product-image [src]="c.imageUrl" [alt]="''" sizes="80px" boxClass="rounded-full" />
            </span>
            <span class="line-clamp-2 text-xs font-semibold leading-tight text-ink sm:text-sm">{{ c.name | localize }}</span>
          </a>
        } @empty {
          @for (i of skeleton; track i) {
            <span class="flex w-20 shrink-0 flex-col items-center gap-2" aria-hidden="true"><span class="skeleton size-16 rounded-full sm:size-20"></span><span class="skeleton h-3 w-14 rounded"></span></span>
          }
        }
      </nav>

      <!-- ETA pills -->
      <ul class="mt-7 flex flex-wrap justify-center gap-2.5" [attr.aria-label]="'skinF.home.etaLabel' | translate">
        @for (pill of data.etaPills(); track pill.id; let i = $index) {
          <li class="inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold ring-1 sm:text-sm" [class]="tone(i)">
            @if (i === 0) {
              <svg lucideBike [size]="15"></svg>
            } @else {
              <svg lucideStore [size]="15"></svg>
            }
            {{ pill.label }}@if (pill.detail) {<span class="font-normal">· {{ pill.detail }}</span>}
          </li>
        }
        @if (ready() && checkout.serviceablePincodes()) {
          <li class="inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold ring-1 sm:text-sm" [class]="zonePillTone()">
            @switch (checkout.deliveryPincodeStatus()) {
              @case ('serviceable') { <svg lucideCircleCheck [size]="15"></svg>{{ 'skinF.home.zoneOk' | translate }} }
              @case ('not_serviceable') { <svg lucideCircleX [size]="15"></svg>{{ 'skinF.home.zoneNo' | translate }} }
              @default { <svg lucideClock [size]="15"></svg>{{ 'skinF.home.zoneUnknown' | translate }} }
            }
          </li>
        }
      </ul>

      <!-- Map strip -->
      @if (mapUrl(); as m) {
        <section class="relative mt-6 h-40 overflow-hidden rounded-card border border-line bg-canvas sm:h-48" [attr.aria-label]="'skinF.home.mapLabel' | translate">
          <iframe
            [src]="m.embed"
            [title]="'skinF.home.mapTitle' | translate"
            loading="lazy"
            referrerpolicy="no-referrer"
            tabindex="-1"
            class="pointer-events-none absolute inset-0 h-full w-full border-0 opacity-80 grayscale-[35%]"
          ></iframe>
          <div class="pointer-events-none absolute inset-0 bg-gradient-to-t from-surface/90 via-transparent to-surface/40" aria-hidden="true"></div>
          <a [href]="m.link" target="_blank" rel="noopener noreferrer" class="absolute bottom-3 right-3 inline-flex h-9 items-center gap-1.5 rounded-full bg-surface px-3.5 text-xs font-semibold text-ink shadow-md hover:text-primary">
            <svg lucideExternalLink [size]="14"></svg>{{ 'skinF.home.openMap' | translate }}
          </a>
        </section>
      }

      <!-- Popular -->
      <section class="mt-10" appReveal>
        <div class="flex items-end justify-between" data-reveal>
          <h2 class="font-heading text-xl font-bold text-ink sm:text-2xl">{{ 'skinF.home.popular' | translate }}</h2>
          <a routerLink="/products" class="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
            {{ 'skinF.home.fullMenu' | translate }}<svg lucideArrowRight [size]="14"></svg>
          </a>
        </div>
        <ul class="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          @for (p of popular(); track p.id; let i = $index) {
            <li data-reveal><app-f-quick-card [product]="p" [eta]="data.eta()" [priority]="i < 2" /></li>
          } @empty {
            @for (i of skeleton.slice(0, 4); track i) {
              <li class="skeleton h-28 rounded-card" aria-hidden="true"></li>
            }
          }
        </ul>
      </section>
    </div>
  `,
})
export class FHomeComponent {
  protected readonly catalog = inject(CatalogStore);
  protected readonly checkout = inject(CheckoutStore);
  protected readonly data = createFData();
  private readonly sanitizer = inject(DomSanitizer);
  private readonly language = inject(LanguageService);
  private readonly shopConfig = inject(ShopConfigService);

  /** Pincode UI depends on sessionStorage, so it renders only after hydration (identical SSR/first paint). */
  protected readonly ready = signal(false);
  protected readonly skeleton = [0, 1, 2, 3, 4, 5];

  protected readonly tagline = computed(() => this.language.text(this.shopConfig.config()?.tagline));
  protected readonly popular = computed(() => (this.catalog.featured().length ? this.catalog.featured() : this.catalog.newArrivals()).slice(0, 6));
  /** The embed URL is built only from numeric coordinates, so it is safe to trust. */
  protected readonly mapUrl = computed(() => {
    const m = this.data.map();
    return m ? { embed: this.sanitizer.bypassSecurityTrustResourceUrl(m.embed), link: m.link } : null;
  });
  protected readonly statusTone = computed(() => {
    switch (this.checkout.deliveryPincodeStatus()) {
      case 'serviceable':
        return 'text-success font-medium';
      case 'not_serviceable':
      case 'invalid':
        return 'text-danger font-medium';
      default:
        return 'text-muted';
    }
  });
  protected readonly zonePillTone = computed(() => {
    const s = this.checkout.deliveryPincodeStatus();
    return s === 'serviceable' ? ETA_TONES[0] : s === 'not_serviceable' ? 'bg-danger/10 text-danger ring-danger/25' : ETA_TONES[1];
  });

  constructor() {
    afterNextRender(() => this.ready.set(true));
  }

  protected tone(i: number): string {
    return ETA_TONES[i % ETA_TONES.length];
  }

  protected checkPincode(event: Event, value: string): void {
    event.preventDefault();
    this.checkout.setDeliveryPincode(value);
  }
}
