import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, effect, inject, untracked, viewChild } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideArrowRight, LucideCheck } from '@lucide/angular';
import { LanguageService } from '../../core/i18n/language.service';
import { CatalogStore } from '../../core/stores/catalog.store';
import { firstSentence } from '../../core/stores/product-facts';
import { ProductImageComponent } from '../../shared/components/product-image.component';
import { RevealDirective } from '../../shared/motion/reveal.directive';
import { AppHrefDirective } from '../../shared/navigation/app-href.directive';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { BaseErrorComponent } from '../base/base-states.component';
import { cratesOf, variantFor } from './e-data';

/**
 * Layout E home (prototype E): lavender "How it works" 3-step stepper with large
 * coral numerals on a connecting line → coral plans band with three tier cards
 * (crates by price; the middle one elevated with an indigo "Recommended" header)
 * → lavender "Build your own box" call-to-action → indigo banner band.
 */
@Component({
  selector: 'app-e-home',
  imports: [RouterLink, TranslatePipe, LocalizePipe, MoneyPipe, AppHrefDirective, RevealDirective, ProductImageComponent, BaseErrorComponent, LucideArrowRight, LucideCheck],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (catalog.homeState() === 'error') {
      <div class="px-4 py-16"><app-base-error (retry)="catalog.loadHome()" /></div>
    } @else {
      <!-- How it works -->
      <section class="bg-primary/[0.06] px-4 pb-14 pt-12 sm:px-6" appReveal [attr.aria-labelledby]="'e-how'">
        <div class="mx-auto max-w-5xl text-center">
          <h1 id="e-how" data-reveal class="font-heading text-3xl font-bold tracking-tight text-ink sm:text-4xl">{{ 'skinE.how.title' | translate }}</h1>
          <ol class="relative mt-10 grid gap-8 sm:grid-cols-3 sm:gap-6">
            <span class="absolute left-[16.6%] right-[16.6%] top-7 hidden h-px bg-gradient-to-r from-accent/20 via-accent/60 to-accent/20 sm:block" aria-hidden="true"></span>
            @for (step of steps; track step; let i = $index) {
              <li data-reveal class="relative flex flex-col items-center">
                <span class="relative grid size-14 place-items-center rounded-full bg-canvas font-heading text-5xl font-bold leading-none text-accent" aria-hidden="true">{{ i + 1 }}</span>
                <h2 class="mt-3 font-heading text-lg font-semibold text-ink">
                  <span class="sr-only">{{ 'skinE.how.stepN' | translate: { n: i + 1 } }}: </span>{{ 'skinE.how.' + step + '.title' | translate }}
                </h2>
                <p class="mt-1 max-w-[16rem] text-sm leading-relaxed text-muted">{{ 'skinE.how.' + step + '.body' | translate }}</p>
              </li>
            }
          </ol>
        </div>
      </section>

      <!-- Plans -->
      <section #plans id="plans" class="scroll-mt-20 bg-accent px-4 py-14 sm:px-6" aria-labelledby="e-plans-title">
        <div class="mx-auto max-w-5xl">
          <div class="text-center text-accent-contrast">
            <h2 id="e-plans-title" class="font-heading text-3xl font-bold tracking-tight">{{ 'skinE.plans.title' | translate }}</h2>
            <p class="mt-2 text-sm text-accent-contrast/85">{{ 'skinE.plans.subtitle' | translate }}</p>
          </div>

          @if (crates().length) {
            <ul class="mt-12 grid items-center gap-6 md:grid-cols-3" appReveal>
              @for (c of crates(); track c.id; let i = $index) {
                @let featured = i === recommendedIndex();
                @let detail = catalog.details()[c.slug];
                <li data-reveal>
                  <article
                    class="relative flex flex-col overflow-hidden rounded-card bg-surface text-center shadow-xl shadow-ink/10 transition-transform duration-300 hover:-translate-y-1"
                    [class]="featured ? 'ring-4 ring-primary md:-my-4 md:scale-[1.04]' : ''"
                  >
                    @if (featured) {
                      <p class="bg-primary py-2 text-xs font-semibold uppercase tracking-widest text-primary-contrast">{{ 'skinE.plans.recommended' | translate }}</p>
                    }
                    <div class="flex flex-1 flex-col items-center px-6 pb-7 pt-6">
                      <h3 class="font-heading text-2xl font-bold text-ink">{{ c.name | localize }}</h3>
                      <p class="mt-1 min-h-10 text-xs leading-5 text-muted">{{ summary(detail?.description) }}</p>
                      <p class="mt-4 font-heading text-4xl font-bold tabular-nums text-ink">
                        {{ (monthly(c.slug) ?? c.price) | money }}
                      </p>
                      <p class="text-xs text-muted">{{ 'skinE.plans.perDelivery' | translate }}</p>
                      @if (weekly(c.slug); as w) {
                        <p class="mt-4 rounded-btn bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary">
                          {{ 'skinE.plans.weeklyChip' | translate: { price: (w | money) } }}
                        </p>
                      }
                      <a
                        routerLink="/products"
                        [queryParams]="{ box: c.slug }"
                        class="mt-6 inline-flex h-11 w-full max-w-[12rem] items-center justify-center rounded-full bg-accent text-sm font-semibold text-accent-contrast shadow-md shadow-accent/30 transition-[transform,opacity] hover:opacity-95 active:scale-95"
                        [attr.aria-label]="'skinE.plans.buyNamed' | translate: { name: (c.name | localize) }"
                      >
                        {{ 'skinE.plans.buy' | translate }}
                      </a>
                    </div>
                  </article>
                </li>
              }
            </ul>
          } @else if (catalog.homeState() !== 'ready') {
            <ul class="mt-12 grid gap-6 md:grid-cols-3" aria-hidden="true">
              @for (i of [0, 1, 2]; track i) {
                <li class="skeleton h-80 rounded-card"></li>
              }
            </ul>
          } @else {
            <p class="mt-10 text-center text-accent-contrast">{{ 'skinE.plans.none' | translate }}</p>
          }
        </div>
      </section>

      <!-- Build your own box CTA -->
      <section class="bg-primary/[0.06] px-4 py-14 text-center sm:px-6" appReveal>
        <h2 data-reveal class="font-heading text-3xl font-bold tracking-tight text-ink">{{ 'skinE.cta.title' | translate }}</h2>
        <p data-reveal class="mx-auto mt-2 max-w-xl text-sm text-muted">{{ 'skinE.cta.body' | translate }}</p>
        <ul data-reveal class="mx-auto mt-6 flex max-w-2xl flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-ink">
          @for (k of ctaPoints; track k) {
            <li class="inline-flex items-center gap-1.5"><svg lucideCheck [size]="16" class="text-accent"></svg>{{ 'skinE.cta.' + k | translate }}</li>
          }
        </ul>
        <a data-reveal routerLink="/products" class="mt-7 inline-flex h-12 items-center gap-2 rounded-full bg-primary px-7 text-sm font-semibold text-primary-contrast shadow-lg shadow-primary/25 transition-transform hover:-translate-y-0.5">
          {{ 'skinE.nav.build' | translate }}<svg lucideArrowRight [size]="16"></svg>
        </a>
      </section>

      <!-- Banner band -->
      @if (catalog.banners()[0]; as banner) {
        <section class="relative isolate overflow-hidden bg-primary px-4 py-16 text-primary-contrast sm:px-6">
          <app-product-image [src]="banner.imageUrl" alt="" ratio="fill" sizes="100vw" boxClass="absolute inset-0 -z-10 bg-transparent" imgClass="opacity-25" />
          <div class="absolute inset-0 -z-10 bg-gradient-to-b from-primary/70 to-primary" aria-hidden="true"></div>
          <div class="mx-auto max-w-3xl text-center" appReveal>
            <h2 data-reveal class="font-heading text-3xl font-bold tracking-tight sm:text-4xl">{{ banner.title | localize }}</h2>
            @if (banner.subtitle) {
              <p data-reveal class="mx-auto mt-3 max-w-xl text-primary-contrast/80">{{ banner.subtitle | localize }}</p>
            }
            <a data-reveal [appHref]="banner.linkUrl ?? '/products'" class="mt-8 inline-flex h-14 min-w-56 items-center justify-center rounded-card bg-accent px-8 text-base font-semibold text-accent-contrast shadow-xl shadow-ink/20 transition-transform hover:-translate-y-0.5">
              {{ 'storefront.home.shopNow' | translate }}
            </a>
          </div>
        </section>
      }
    }
  `,
})
export class EHomeComponent {
  protected readonly catalog = inject(CatalogStore);
  private readonly language = inject(LanguageService);
  private readonly plansEl = viewChild<ElementRef<HTMLElement>>('plans');

  protected readonly steps = ['choose', 'customise', 'receive'] as const;
  protected readonly ctaPoints = ['point1', 'point2', 'point3'] as const;

  /** Crates from the home lists (featured + new), cheapest first. */
  protected readonly crates = computed(() => cratesOf([...this.catalog.featured(), ...this.catalog.newArrivals()]).slice(0, 3));
  protected readonly recommendedIndex = computed(() => (this.crates().length === 3 ? 1 : -1));

  constructor() {
    // Full crate products (description + every frequency's price). SSR-cached like other loads.
    effect(() => {
      const slugs = this.crates().map((c) => c.slug);
      if (slugs.length) untracked(() => void this.catalog.ensureProducts(slugs));
    });
    // "Plans" link (/#plans): scroll to the section (router anchor scrolling is off app-wide).
    const fragment = inject(ActivatedRoute).fragment.pipe(takeUntilDestroyed());
    afterNextRender(() => {
      fragment.subscribe((f) => {
        if (f === 'plans') requestAnimationFrame(() => this.plansEl()?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      });
    });
  }

  protected summary(text: Parameters<LanguageService['text']>[0] | null | undefined): string {
    return firstSentence(this.language.text(text ?? undefined));
  }

  protected monthly(slug: string): number | null {
    return variantFor(this.catalog.details()[slug], 'monthly')?.price ?? null;
  }

  protected weekly(slug: string): number | null {
    return variantFor(this.catalog.details()[slug], 'weekly')?.price ?? null;
  }
}
