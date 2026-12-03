import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { LucideCheck, LucideLoaderCircle, LucidePackage } from '@lucide/angular';
import { LanguageService } from '../../core/i18n/language.service';
import { CartStore } from '../../core/stores/cart.store';
import { CatalogStore } from '../../core/stores/catalog.store';
import { ProductImageComponent } from '../../shared/components/product-image.component';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { BaseErrorComponent } from '../base/base-states.component';
import { FREQUENCY_OPTION, cadenceOf, cratesOf, isCrate, type Cadence } from './e-data';

/**
 * Layout E product list → "Build your box" configurator (prototype E):
 *  (1) Box size — segmented radio group of the crates,
 *  (2) Delivery frequency — the chosen crate's frequency values (Weekly | Monthly)
 *      with the matching price,
 *  (3) Item preferences — multi-column checklist of the shop's other products.
 * "Add box to cart" adds the chosen crate variant and stores the preferences as
 * that cart line's note (CartStore.setNote), then opens the cart drawer.
 * `?box=<slug>` (from the home plan cards) preselects a crate.
 */
@Component({
  selector: 'app-e-list',
  imports: [RouterLink, TranslatePipe, LocalizePipe, MoneyPipe, ProductImageComponent, BaseErrorComponent, LucideCheck, LucideLoaderCircle, LucidePackage],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bg-primary px-4 py-10 sm:px-6 sm:py-14">
      @switch (catalog.listState()) {
        @case ('error') {
          <app-base-error (retry)="catalog.retryList()" />
        }
        @case ('ready') {
          @if (crates().length) {
            <section class="relative mx-auto max-w-3xl overflow-hidden rounded-card bg-surface shadow-2xl shadow-ink/30" aria-labelledby="e-build-title">
              <div class="h-2 bg-accent" aria-hidden="true"></div>
              <div class="p-5 sm:p-8">
                <h1 id="e-build-title" class="text-center font-heading text-3xl font-bold tracking-tight text-ink sm:text-4xl">{{ 'skinE.build.title' | translate }}</h1>
                <p class="mt-1 text-center text-sm text-muted">{{ 'skinE.build.subtitle' | translate }}</p>

                <!-- (1) Box size -->
                <fieldset class="mt-7">
                  <legend class="font-heading text-base font-semibold text-ink">{{ 'skinE.build.boxSize' | translate }}</legend>
                  <div class="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3" role="radiogroup" [attr.aria-label]="'skinE.build.boxSize' | translate">
                    @for (c of crates(); track c.id) {
                      @let on = c.slug === box()?.slug;
                      <label
                        class="relative flex cursor-pointer flex-col items-center rounded-card border-2 px-3 py-3 text-center transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary"
                        [class]="on ? 'border-primary bg-primary/10' : 'border-line bg-canvas hover:border-primary/50'"
                      >
                        <input type="radio" name="e-box" class="sr-only" [value]="c.slug" [checked]="on" (change)="chooseBox(c.slug)" />
                        <span class="font-heading text-base font-semibold text-ink">{{ c.name | localize }}</span>
                        <span class="mt-0.5 text-xs tabular-nums text-muted">{{ 'skinE.build.from' | translate: { price: (c.price | money) } }}</span>
                        @if (on) {
                          <span class="absolute right-2 top-2 grid size-5 place-items-center rounded-full bg-primary text-primary-contrast" aria-hidden="true"><svg lucideCheck [size]="12"></svg></span>
                        }
                      </label>
                    }
                  </div>
                </fieldset>

                <!-- (2) Frequency -->
                <fieldset class="mt-6">
                  <legend class="font-heading text-base font-semibold text-ink">{{ 'skinE.build.frequency' | translate }}</legend>
                  @if (boxDetail(); as d) {
                    <div class="mt-2.5 flex flex-wrap gap-2" role="radiogroup" [attr.aria-label]="'skinE.build.frequency' | translate">
                      @for (v of frequencyVariants(); track v.id) {
                        @let on = v.id === variant()?.id;
                        <label
                          class="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-card border-2 px-4 text-sm font-semibold transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary"
                          [class]="on ? 'border-primary bg-primary/10 text-primary' : 'border-line bg-surface text-ink hover:border-primary/50'"
                          [class.opacity-50]="v.stock.status === 'out_of_stock'"
                        >
                          <input type="radio" name="e-frequency" class="sr-only" [checked]="on" [disabled]="v.stock.status === 'out_of_stock'" (change)="chooseVariant(v.id)" />
                          {{ v.options[frequencyKey] }}
                          <span class="font-normal tabular-nums text-muted">{{ v.price | money }}</span>
                        </label>
                      }
                    </div>
                  } @else {
                    <div class="mt-2.5 flex gap-2" aria-hidden="true">
                      <div class="skeleton h-11 w-32 rounded-card"></div>
                      <div class="skeleton h-11 w-32 rounded-card"></div>
                    </div>
                  }
                </fieldset>

                <!-- (3) Preferences -->
                @if (choices().length) {
                  <fieldset class="mt-6">
                    <legend class="font-heading text-base font-semibold text-ink">{{ 'skinE.build.preferences' | translate }}</legend>
                    <p class="text-xs text-muted">{{ 'skinE.build.preferencesHint' | translate }}</p>
                    <ul class="mt-3 grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 lg:grid-cols-3">
                      @for (item of choices(); track item.id) {
                        @let on = picked().has(item.id);
                        <li>
                          <label
                            class="flex h-full cursor-pointer items-center gap-3 rounded-card border p-2 pr-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary"
                            [class]="on ? 'border-accent bg-accent/10' : 'border-line bg-surface hover:border-accent/60'"
                          >
                            <input type="checkbox" class="peer sr-only" [checked]="on" (change)="toggle(item.id)" />
                            <span class="grid size-5 shrink-0 place-items-center rounded border-2 transition-colors" [class]="on ? 'border-accent bg-accent text-accent-contrast' : 'border-line bg-surface'" aria-hidden="true">
                              @if (on) {
                                <svg lucideCheck [size]="12" [strokeWidth]="3"></svg>
                              }
                            </span>
                            <span class="w-11 shrink-0"><app-product-image [src]="item.image?.url" alt="" sizes="44px" boxClass="rounded-btn" /></span>
                            <span class="min-w-0 text-sm leading-tight text-ink">{{ item.name | localize }}</span>
                          </label>
                        </li>
                      }
                    </ul>
                  </fieldset>
                }

                <!-- Summary -->
                <div class="mt-7 flex flex-col gap-4 rounded-card bg-canvas p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div class="min-w-0">
                    <p class="text-xs uppercase tracking-wider text-muted">{{ 'skinE.build.yourBox' | translate }}</p>
                    <p class="truncate font-heading text-lg font-semibold text-ink">
                      @if (box(); as b) {
                        {{ b.name | localize }}
                      }
                      @if (variant(); as v) {
                        · {{ v.options[frequencyKey] }}
                      }
                    </p>
                    <p class="text-xs text-muted">{{ 'skinE.build.picked' | translate: { count: picked().size } }}</p>
                  </div>
                  <div class="flex items-center gap-4">
                    <span class="font-heading text-2xl font-bold tabular-nums text-ink">{{ (variant()?.price ?? box()?.price ?? 0) | money }}</span>
                    <button
                      type="button"
                      class="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-accent px-6 text-sm font-semibold text-accent-contrast shadow-md shadow-accent/30 transition-[opacity,transform] hover:opacity-95 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
                      [disabled]="!canAdd() || busy()"
                      (click)="addBox()"
                    >
                      @if (busy()) {
                        <svg lucideLoaderCircle [size]="18" class="animate-spin"></svg>
                      } @else if (justAdded()) {
                        <svg lucideCheck [size]="18"></svg>{{ 'storefront.product.added' | translate }}
                      } @else {
                        <svg lucidePackage [size]="18"></svg>{{ 'skinE.build.add' | translate }}
                      }
                    </button>
                  </div>
                </div>
                @if (box(); as b) {
                  <p class="mt-3 text-center text-xs text-muted">
                    <a [routerLink]="['/products', b.slug]" class="underline underline-offset-2 hover:text-ink">{{ 'skinE.build.details' | translate: { name: (b.name | localize) } }}</a>
                  </p>
                }
              </div>
            </section>
          } @else {
            <div class="mx-auto max-w-md rounded-card bg-surface p-8 text-center">
              <p class="font-medium text-ink">{{ 'skinE.plans.none' | translate }}</p>
              <a routerLink="/" class="mt-4 inline-flex h-10 items-center rounded-full bg-accent px-5 text-sm font-semibold text-accent-contrast">{{ 'storefront.nav.home' | translate }}</a>
            </div>
          }
        }
        @default {
          <div class="mx-auto max-w-3xl space-y-4 rounded-card bg-surface p-8" aria-hidden="true">
            <div class="skeleton mx-auto h-9 w-2/3 rounded"></div>
            <div class="grid grid-cols-3 gap-2"><div class="skeleton h-16 rounded-card"></div><div class="skeleton h-16 rounded-card"></div><div class="skeleton h-16 rounded-card"></div></div>
            <div class="skeleton h-11 w-1/2 rounded-card"></div>
            <div class="grid grid-cols-3 gap-2">
              @for (i of [0, 1, 2, 3, 4, 5]; track i) {
                <div class="skeleton h-14 rounded-card"></div>
              }
            </div>
          </div>
        }
      }
    </div>
  `,
})
export class EListComponent {
  protected readonly catalog = inject(CatalogStore);
  private readonly cart = inject(CartStore);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);
  protected readonly frequencyKey = FREQUENCY_OPTION;

  protected readonly crates = computed(() => cratesOf(this.catalog.products()));
  protected readonly choices = computed(() => this.catalog.products().filter((p) => !isCrate(p)));

  /** Crate asked for in the URL (?box=slug), else the middle (recommended) crate. */
  private readonly requestedBox = signal<string | null>(null);
  private readonly chosenBox = signal<string | null>(null);
  protected readonly box = computed(() => {
    const list = this.crates();
    const want = this.chosenBox() ?? this.requestedBox();
    return list.find((c) => c.slug === want) ?? list[Math.min(1, list.length - 1)] ?? null;
  });
  protected readonly boxDetail = computed(() => {
    const b = this.box();
    return b ? (this.catalog.details()[b.slug] ?? null) : null;
  });
  protected readonly frequencyVariants = computed(() => (this.boxDetail()?.variants ?? []).filter((v) => FREQUENCY_OPTION in v.options));

  private readonly chosenVariantId = signal<string | null>(null);
  private readonly preferredCadence = signal<Cadence>('monthly');
  protected readonly variant = computed(() => {
    const vs = this.frequencyVariants();
    return (
      vs.find((v) => v.id === this.chosenVariantId()) ??
      vs.find((v) => cadenceOf(v.options[FREQUENCY_OPTION]) === this.preferredCadence() && v.stock.status !== 'out_of_stock') ??
      vs.find((v) => v.stock.status !== 'out_of_stock') ??
      null
    );
  });

  protected readonly picked = signal<ReadonlySet<string>>(new Set());
  protected readonly canAdd = computed(() => !!this.variant() && this.variant()!.stock.status !== 'out_of_stock');
  protected readonly busy = computed(() => !!this.variant() && this.cart.busyVariantId() === this.variant()!.id);
  protected readonly justAdded = computed(() => !!this.variant() && this.cart.lastAdded()?.variantId === this.variant()!.id);

  constructor() {
    inject(ActivatedRoute)
      .queryParamMap.pipe(takeUntilDestroyed())
      .subscribe((q) => {
        this.requestedBox.set(q.get('box'));
        this.chosenBox.set(null);
      });
    // Full crate products carry every frequency variant and its price.
    effect(() => {
      const slugs = this.crates().map((c) => c.slug);
      if (slugs.length) untracked(() => void this.catalog.ensureProducts(slugs));
    });
  }

  protected chooseBox(slug: string): void {
    // Keep the shopper's cadence when switching crates.
    const v = this.variant();
    if (v) this.preferredCadence.set(cadenceOf(v.options[FREQUENCY_OPTION]));
    this.chosenVariantId.set(null);
    this.chosenBox.set(slug);
  }

  protected chooseVariant(id: string): void {
    this.chosenVariantId.set(id);
    const v = this.frequencyVariants().find((x) => x.id === id);
    if (v) this.preferredCadence.set(cadenceOf(v.options[FREQUENCY_OPTION]));
  }

  protected toggle(id: string): void {
    this.picked.update((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  protected async addBox(): Promise<void> {
    const v = this.variant();
    const b = this.box();
    if (!v || !b) return;
    const names = this.choices()
      .filter((p) => this.picked().has(p.id))
      .map((p) => this.language.text(p.name));
    const ok = await this.cart.add(v.id, 1, b.name);
    if (!ok) return;
    this.cart.setNote(v.id, names.length ? this.translate.instant('skinE.build.note', { items: names.join(', ') }) : '');
    this.cart.openDrawer();
  }
}
