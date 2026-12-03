import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideArrowRight, LucideChevronDown, LucideChevronLeft, LucideChevronRight } from '@lucide/angular';
import { LanguageService } from '../../core/i18n/language.service';
import { CatalogStore } from '../../core/stores/catalog.store';
import { toFeatureList } from '../../core/stores/product-facts';
import { TenantConfigService } from '../../core/tenant/tenant-config.service';
import { ProductImageComponent } from '../../shared/components/product-image.component';
import { RevealDirective } from '../../shared/motion/reveal.directive';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { BaseErrorComponent } from '../base/base-states.component';
import { createCarousel } from '../shared/carousel';
import { pickHero, uniqueProducts } from './d-data';
import { DProductCardComponent } from './d-product-card.component';

/** Where the numbered pins sit on the story photo (% of width / height). Layout, not content. */
const HOTSPOT_POSITIONS = [
  { x: 28, y: 36 },
  { x: 68, y: 28 },
  { x: 52, y: 70 },
] as const;

/**
 * Layout D home (prototype D, long-form landing): full-width dark cinematic hero
 * (banner photo as atmosphere, big serif headline, gold "Buy now" pill → hero
 * product, product photo right, chevrons + scroll cue), then a light-stone
 * "Interactive story" with numbered hotspot pins whose callouts come from the hero
 * product's description, then the collection.
 */
@Component({
  selector: 'app-d-home',
  imports: [
    RouterLink,
    TranslatePipe,
    LocalizePipe,
    MoneyPipe,
    RevealDirective,
    ProductImageComponent,
    BaseErrorComponent,
    DProductCardComponent,
    LucideArrowRight,
    LucideChevronDown,
    LucideChevronLeft,
    LucideChevronRight,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (catalog.homeState() === 'error') {
      <div class="px-4 py-20"><app-base-error (retry)="catalog.loadHome()" /></div>
    } @else {
      <!-- Cinematic hero -->
      <section
        class="relative isolate overflow-hidden bg-primary text-primary-contrast"
        [attr.aria-label]="'skinD.hero.label' | translate"
        (mouseenter)="carousel.pause()"
        (mouseleave)="carousel.resume()"
        (focusin)="carousel.pause()"
        (focusout)="carousel.resume()"
      >
        @for (banner of catalog.banners(); track banner.id; let i = $index) {
          <div class="absolute inset-0 -z-10 transition-opacity duration-1000 ease-out" [class]="i === carousel.current() ? 'opacity-100' : 'opacity-0'" aria-hidden="true">
            <app-product-image [src]="banner.imageUrl" alt="" ratio="fill" [priority]="i === 0" sizes="100vw" boxClass="absolute inset-0 bg-primary" imgClass="scale-105 opacity-35 blur-[2px]" />
          </div>
        }
        <div class="absolute inset-0 -z-10 bg-gradient-to-r from-primary via-primary/85 to-primary/40" aria-hidden="true"></div>
        <div class="absolute inset-x-0 bottom-0 -z-10 h-40 bg-gradient-to-t from-primary to-transparent" aria-hidden="true"></div>

        <div class="mx-auto grid min-h-[560px] max-w-7xl items-center gap-10 px-6 py-16 sm:px-10 lg:min-h-[620px] lg:grid-cols-[1.1fr_1fr] lg:px-16">
          <div>
            @if (hero(); as banner) {
              <p class="text-xs font-semibold uppercase tracking-[0.25em] text-accent">{{ tenant.config()?.tagline }}</p>
              <h1 class="mt-5 font-heading text-5xl font-semibold leading-[1.02] tracking-tight sm:text-6xl lg:text-7xl">{{ banner.title | localize }}</h1>
              @if (banner.subtitle) {
                <p class="mt-6 max-w-md text-base leading-relaxed text-primary-contrast/75 sm:text-lg">{{ banner.subtitle | localize }}</p>
              }
            } @else {
              <div class="space-y-5" aria-hidden="true">
                <div class="h-16 w-4/5 rounded-card bg-primary-contrast/10"></div>
                <div class="h-16 w-3/5 rounded-card bg-primary-contrast/10"></div>
                <div class="h-6 w-2/3 rounded bg-primary-contrast/10"></div>
              </div>
            }
            <div class="mt-9 flex flex-wrap items-center gap-4">
              @if (heroProduct(); as hp) {
                <a [routerLink]="['/products', hp.slug]" class="inline-flex h-12 items-center gap-2 rounded-btn bg-accent px-7 text-sm font-semibold text-accent-contrast shadow-lg shadow-black/20 transition-transform hover:-translate-y-0.5">
                  {{ 'skinD.hero.buyNow' | translate }}
                  <span class="tabular-nums opacity-70">· {{ (hp.defaultVariant?.price ?? hp.price) | money }}</span>
                </a>
              }
              <a routerLink="/products" class="inline-flex h-12 items-center gap-2 rounded-btn px-3 text-sm font-medium text-primary-contrast/85 transition-colors hover:text-primary-contrast">
                {{ 'skinD.hero.compare' | translate }}<svg lucideArrowRight [size]="16"></svg>
              </a>
            </div>
          </div>

          <div class="relative mx-auto w-full max-w-md lg:max-w-none">
            <div class="absolute -inset-10 -z-10 rounded-full bg-accent/15 blur-3xl" aria-hidden="true"></div>
            @if (heroProduct(); as hp) {
              <a [routerLink]="['/products', hp.slug]" class="block overflow-hidden rounded-[2rem] shadow-2xl shadow-black/50 ring-1 ring-primary-contrast/10 transition-transform duration-700 hover:scale-[1.01]">
                <app-product-image [src]="hp.image?.url" [alt]="hp.name | localize" ratio="portrait" [priority]="true" sizes="(min-width: 1024px) 480px, 90vw" />
              </a>
            } @else {
              <div class="skeleton aspect-[3/4] rounded-[2rem] opacity-20" aria-hidden="true"></div>
            }
          </div>
        </div>

        @if (catalog.banners().length > 1) {
          <button type="button" class="absolute left-3 top-1/2 hidden size-11 -translate-y-1/2 place-items-center rounded-full text-primary-contrast/70 transition-colors hover:bg-primary-contrast/10 hover:text-primary-contrast sm:grid" [attr.aria-label]="'skinD.hero.previous' | translate" (click)="carousel.prev()">
            <svg lucideChevronLeft [size]="26"></svg>
          </button>
          <button type="button" class="absolute right-3 top-1/2 hidden size-11 -translate-y-1/2 place-items-center rounded-full text-primary-contrast/70 transition-colors hover:bg-primary-contrast/10 hover:text-primary-contrast sm:grid" [attr.aria-label]="'skinD.hero.next' | translate" (click)="carousel.next()">
            <svg lucideChevronRight [size]="26"></svg>
          </button>
        }
        <a routerLink="/" fragment="story" class="absolute bottom-5 left-1/2 grid size-10 -translate-x-1/2 place-items-center rounded-full text-primary-contrast/70 hover:text-primary-contrast" [attr.aria-label]="'skinD.hero.scroll' | translate">
          <svg lucideChevronDown [size]="24" class="motion-safe:animate-bounce"></svg>
        </a>
      </section>

      <!-- Interactive story -->
      <section id="story" class="scroll-mt-16 bg-canvas py-20 sm:py-24" appReveal>
        <div class="mx-auto max-w-7xl px-6 sm:px-10 lg:px-16">
          <div class="max-w-2xl" data-reveal>
            <h2 class="font-heading text-4xl font-semibold tracking-tight text-ink sm:text-5xl">{{ 'skinD.story.title' | translate }}</h2>
            <p class="mt-3 text-muted">{{ 'skinD.story.intro' | translate }}</p>
          </div>

          <div class="mt-10 grid gap-8 lg:grid-cols-[1.55fr_1fr] lg:items-center" data-reveal>
            <div class="relative overflow-hidden rounded-[1.75rem] bg-primary shadow-xl">
              <app-product-image [src]="storyImage()" [alt]="heroName()" ratio="landscape" sizes="(min-width: 1024px) 760px, 100vw" boxClass="bg-primary" imgClass="opacity-90" />
              <div class="absolute inset-0 bg-gradient-to-t from-primary/50 via-transparent to-transparent" aria-hidden="true"></div>
              @for (spot of hotspots(); track $index; let i = $index) {
                <div class="absolute" [style.left.%]="spot.x" [style.top.%]="spot.y">
                  <button
                    type="button"
                    class="relative -translate-x-1/2 -translate-y-1/2 grid size-10 place-items-center rounded-full font-heading text-sm font-bold shadow-lg ring-4 transition-transform duration-300 hover:scale-110"
                    [class]="active() === i ? 'scale-110 bg-accent text-accent-contrast ring-accent/40' : 'bg-primary-contrast/90 text-ink ring-primary-contrast/30'"
                    [attr.aria-expanded]="active() === i"
                    [attr.aria-controls]="'d-callout-' + i"
                    [attr.aria-label]="'skinD.story.pin' | translate: { n: i + 1, text: spot.text }"
                    (click)="toggle(i)"
                  >
                    @if (active() !== i) {
                      <span class="absolute inset-0 rounded-full bg-primary-contrast/60 motion-safe:animate-ping" aria-hidden="true"></span>
                    }
                    <span class="relative">{{ i + 1 }}</span>
                  </button>
                  @if (active() === i) {
                    <div
                      [id]="'d-callout-' + i"
                      role="note"
                      class="absolute top-6 z-10 hidden w-60 rounded-card bg-surface p-4 text-left text-ink shadow-2xl motion-safe:animate-[angadi-pop-in_.25s_ease-out] sm:block"
                      [class]="spot.x > 55 ? 'right-2' : 'left-2'"
                    >
                      <p class="text-[11px] font-semibold uppercase tracking-widest text-muted">{{ 'skinD.story.feature' | translate: { n: i + 1 } }}</p>
                      <p class="mt-1 font-heading text-base font-semibold leading-snug">{{ spot.text }}</p>
                    </div>
                  }
                </div>
              }
            </div>

            <ol class="space-y-3">
              @for (spot of hotspots(); track $index; let i = $index) {
                <li>
                  <button
                    type="button"
                    class="flex w-full items-start gap-4 rounded-card border p-4 text-left transition-colors"
                    [class]="active() === i ? 'border-ink bg-surface shadow-sm' : 'border-line hover:border-ink/40'"
                    [attr.aria-pressed]="active() === i"
                    (click)="active.set(i)"
                  >
                    <span class="grid size-8 shrink-0 place-items-center rounded-full font-heading text-sm font-bold" [class]="active() === i ? 'bg-primary text-primary-contrast' : 'bg-accent/50 text-ink'">{{ i + 1 }}</span>
                    <span class="pt-1 text-sm leading-relaxed text-ink">{{ spot.text }}</span>
                  </button>
                </li>
              } @empty {
                @for (i of [0, 1, 2]; track i) {
                  <li class="skeleton h-16 rounded-card" aria-hidden="true"></li>
                }
              }
            </ol>
          </div>
        </div>
      </section>

      <!-- Collection -->
      @if (collection().length) {
        <section class="bg-surface py-20" appReveal>
          <div class="mx-auto max-w-7xl px-6 sm:px-10 lg:px-16">
            <div class="flex items-end justify-between gap-4" data-reveal>
              <div>
                <h2 class="font-heading text-3xl font-semibold tracking-tight text-ink sm:text-4xl">{{ 'skinD.collection.title' | translate }}</h2>
                <p class="mt-2 text-muted">{{ 'skinD.collection.intro' | translate }}</p>
              </div>
              <a routerLink="/products" class="hidden shrink-0 items-center gap-1.5 text-sm font-semibold text-ink hover:underline sm:inline-flex">
                {{ 'storefront.home.viewAll' | translate }}<svg lucideArrowRight [size]="16"></svg>
              </a>
            </div>
            <ul class="mt-10 grid grid-cols-2 gap-x-5 gap-y-10 lg:grid-cols-4">
              @for (p of collection(); track p.id) {
                <li data-reveal><app-d-product-card [product]="p" /></li>
              }
            </ul>
          </div>
        </section>
      }
    }
  `,
})
export class DHomeComponent {
  protected readonly catalog = inject(CatalogStore);
  protected readonly tenant = inject(TenantConfigService);
  private readonly language = inject(LanguageService);
  protected readonly carousel = createCarousel(computed(() => this.catalog.banners().length), 7000);

  protected readonly hero = computed(() => this.catalog.banners()[this.carousel.current()] ?? null);
  protected readonly heroProduct = computed(() => pickHero(this.catalog.featured(), this.catalog.newArrivals()));
  /** Full hero product (description + all photos), loaded through the store. */
  private readonly heroDetail = computed(() => {
    const hp = this.heroProduct();
    return hp ? (this.catalog.details()[hp.slug] ?? null) : null;
  });
  protected readonly heroName = computed(() => this.language.text(this.heroProduct()?.name));
  protected readonly storyImage = computed(() => {
    const d = this.heroDetail();
    return d?.images[1]?.url ?? d?.images[0]?.url ?? this.heroProduct()?.image?.url ?? null;
  });
  protected readonly hotspots = computed(() =>
    toFeatureList(this.language.text(this.heroDetail()?.description ?? undefined), HOTSPOT_POSITIONS.length).map((text, i) => ({ ...HOTSPOT_POSITIONS[i], text })),
  );
  protected readonly active = signal<number | null>(0);
  protected readonly collection = computed(() => {
    const heroId = this.heroProduct()?.id;
    return uniqueProducts(this.catalog.featured(), this.catalog.newArrivals())
      .filter((p) => p.id !== heroId)
      .slice(0, 4);
  });

  constructor() {
    // The hero product's full description feeds the hotspots (SSR-cached, restored on hydration).
    effect(() => {
      const hp = this.heroProduct();
      if (hp) void this.catalog.ensureProducts([hp.slug]);
    });
  }

  protected toggle(i: number): void {
    this.active.set(this.active() === i ? null : i);
  }
}
