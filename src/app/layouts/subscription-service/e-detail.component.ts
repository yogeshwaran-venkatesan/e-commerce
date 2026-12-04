import { ChangeDetectionStrategy, Component, afterNextRender, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  LucideCheck,
  LucideChevronDown,
  LucideChevronLeft,
  LucideChevronRight,
  LucideLoaderCircle,
  LucideMessageCircle,
  LucidePackage,
  LucideShieldCheck,
  LucideTruck,
} from '@lucide/angular';
import { ShopConfigService } from '../../core/config/shop-config.service';
import { LanguageService } from '../../core/i18n/language.service';
import { CatalogStore } from '../../core/stores/catalog.store';
import { createProductPurchase } from '../../core/stores/product-purchase';
import { ProductImageComponent } from '../../shared/components/product-image.component';
import { QuantityStepperComponent } from '../../shared/components/quantity-stepper.component';
import { RatingStarsComponent } from '../../shared/components/rating-stars.component';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { MoneyPipe, formatMoney } from '../../shared/pipes/money.pipe';
import { BaseErrorComponent } from '../base/base-states.component';
import { ProductNotFoundComponent } from '../shared/product-not-found.component';
import { ProductReviewsComponent } from '../shared/product-reviews.component';
import { ShareButtonComponent } from '../shared/share-button.component';
import { FREQUENCY_OPTION, cadenceOf, deliveryDates, isoDay, monthGrid } from './e-data';
import { StockAlertComponent } from '../shared/stock-alert.component';

interface Faq {
  id: string;
  question: string;
  answer: string;
  points: string[];
}

/**
 * Layout E product detail (prototype E): compact buy header (photo, name, price,
 * options, add to cart) → `md:grid-cols-[1.3fr_1fr]`: FAQ accordion (every answer
 * derived from product/shop data) + interactive "Delivery schedule" mini-calendar
 * (dates from the chosen frequency and the shop's delivery ETA) → indigo band with
 * three trust cards (secure payment, delivery, support — all from config).
 */
@Component({
  selector: 'app-e-detail',
  imports: [
    StockAlertComponent,
    RouterLink,
    TranslatePipe,
    LocalizePipe,
    MoneyPipe,
    ProductImageComponent,
    QuantityStepperComponent,
    RatingStarsComponent,
    BaseErrorComponent,
    ProductNotFoundComponent,
    ProductReviewsComponent,
    ShareButtonComponent,
    LucideChevronDown,
    LucideChevronLeft,
    LucideChevronRight,
    LucideCheck,
    LucideLoaderCircle,
    LucidePackage,
    LucideShieldCheck,
    LucideTruck,
    LucideMessageCircle,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (catalog.productState()) {
      @case ('not_found') {
        <app-product-not-found />
      }
      @case ('error') {
        <div class="px-4 py-16"><app-base-error (retry)="catalog.retryProduct()" /></div>
      }
      @default {
        @if (buy.product(); as p) {
          <div class="bg-primary px-4 pb-16 pt-8 sm:px-6">
            <div class="mx-auto max-w-5xl">
              <nav class="flex flex-wrap items-center gap-1 text-xs text-primary-contrast/70" [attr.aria-label]="'storefront.product.breadcrumb' | translate">
                <a routerLink="/" class="hover:text-primary-contrast">{{ 'storefront.nav.home' | translate }}</a>
                <svg lucideChevronRight [size]="12"></svg>
                <a routerLink="/products" class="hover:text-primary-contrast">{{ 'skinE.nav.build' | translate }}</a>
                <svg lucideChevronRight [size]="12"></svg>
                <span class="line-clamp-1 text-primary-contrast" aria-current="page">{{ p.name | localize }}</span>
              </nav>

              <!-- Buy header -->
              <section class="mt-4 grid gap-5 rounded-card bg-surface p-4 shadow-2xl shadow-ink/30 sm:grid-cols-[180px_1fr] sm:p-6">
                <app-product-image [src]="buy.images()[0]?.url" [alt]="p.name | localize" [priority]="true" sizes="180px" boxClass="rounded-card" />
                <div class="min-w-0">
                  <div class="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h1 class="font-heading text-2xl font-bold tracking-tight text-ink sm:text-3xl">{{ p.name | localize }}</h1>
                      @if (buy.reviewsOn() && p.rating.count > 0) {
                        <div class="mt-1"><app-rating-stars [rating]="p.rating.average" [count]="p.rating.count" /></div>
                      }
                    </div>
                    <div class="text-right">
                      <p class="font-heading text-3xl font-bold tabular-nums text-ink">{{ buy.price() | money }}</p>
                      @if (buy.compareAt(); as c) {
                        <p class="text-sm tabular-nums text-muted line-through">{{ c | money }}</p>
                      }
                      @if (isSubscription()) {
                        <p class="text-xs text-muted">{{ 'skinE.plans.perDelivery' | translate }}</p>
                      }
                    </div>
                  </div>

                  @for (group of p.optionGroups; track group.name) {
                    <fieldset class="mt-4">
                      <legend class="text-sm font-semibold text-ink">{{ buy.optionLabel(group.name) }}</legend>
                      <div class="mt-2 flex flex-wrap gap-2">
                        @for (value of group.values; track value) {
                          <button
                            type="button"
                            class="min-h-10 rounded-card border-2 px-4 text-sm font-semibold transition-colors"
                            [class]="buy.isSelected(group.name, value) ? 'border-primary bg-primary/10 text-primary' : buy.isAvailable(group.name, value) ? 'border-line text-ink hover:border-primary/50' : 'border-dashed border-line text-muted line-through'"
                            [attr.aria-pressed]="buy.isSelected(group.name, value)"
                            (click)="buy.choose(group.name, value)"
                          >
                            {{ value }}
                          </button>
                        }
                      </div>
                    </fieldset>
                  }

                  <div class="mt-5 flex flex-wrap items-center gap-3">
                    <span class="text-sm font-medium" [class]="'text-' + buy.stockTone()">{{ buy.stockText() }}</span>
                    <span class="flex-1"></span>
                    @if (!isSubscription()) {
                      <app-quantity-stepper [value]="buy.quantity()" [max]="buy.maxQuantity()" [disabled]="!buy.canBuy()" (change)="buy.setQuantity($event)" />
                    }
                    <button
                      type="button"
                      class="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-accent px-6 text-sm font-semibold text-accent-contrast shadow-md shadow-accent/30 transition-[opacity,transform] hover:opacity-95 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
                      [disabled]="!buy.canBuy() || buy.busy()"
                      (click)="buy.addToCart()"
                    >
                      @if (buy.busy()) {
                        <svg lucideLoaderCircle [size]="18" class="animate-spin"></svg>
                      } @else if (buy.justAdded()) {
                        <svg lucideCheck [size]="18"></svg>{{ 'storefront.product.added' | translate }}
                      } @else {
                        <svg lucidePackage [size]="18"></svg>{{ (isSubscription() ? 'skinE.detail.subscribe' : 'storefront.product.addToCart') | translate }}
                      }
                    </button>
                    <app-share-button
                      [name]="p.name | localize"
                      [path]="'/products/' + p.slug"
                      buttonClass="grid size-11 place-items-center rounded-full border border-line bg-surface text-ink transition-colors hover:border-primary hover:text-primary"
                    />
                  </div>
                  <app-stock-alert
                    class="mt-3"
                    [variant]="buy.variant()"
                    [productSlug]="p.slug"
                    [productName]="p.name | localize"
                    buttonClass="inline-flex h-11 items-center justify-center gap-2 rounded-full border-2 border-accent px-6 text-sm font-semibold text-ink transition-colors hover:bg-accent hover:text-accent-contrast disabled:opacity-50"
                  />
                  @if (isSubscription()) {
                    <p class="mt-3 text-xs text-muted">
                      <a routerLink="/products" [queryParams]="{ box: p.slug }" class="font-medium text-primary underline underline-offset-2">{{ 'skinE.detail.customise' | translate }}</a>
                    </p>
                  }
                </div>
              </section>

              <!-- FAQ + calendar (one white panel, as in the prototype) -->
              <div class="mt-10 flex items-center justify-between gap-3">
                <h2 id="e-faq-title" class="font-heading text-3xl font-bold text-primary-contrast">{{ 'skinE.faq.title' | translate }}</h2>
                <a routerLink="/products" [queryParams]="{ box: p.slug }" class="inline-flex h-9 items-center rounded-full bg-accent px-4 text-xs font-semibold text-accent-contrast hover:opacity-95">{{ 'skinE.nav.build' | translate }}</a>
              </div>
              <div class="mt-4 grid grid-cols-1 gap-6 rounded-card bg-surface p-4 shadow-2xl shadow-ink/30 sm:p-6 md:grid-cols-[1.3fr_1fr]">
                <section aria-labelledby="e-faq-title">
                  <ul class="divide-y divide-line">
                    @for (f of faqs(); track f.id) {
                      @let open = openFaq() === f.id;
                      <li>
                        <h3>
                          <button
                            type="button"
                            class="flex w-full items-center justify-between gap-3 py-3.5 text-left text-sm font-semibold text-ink hover:text-primary"
                            [attr.aria-expanded]="open"
                            [attr.aria-controls]="'e-faq-' + f.id"
                            [id]="'e-faq-btn-' + f.id"
                            (click)="openFaq.set(open ? null : f.id)"
                          >
                            {{ f.question }}
                            <svg lucideChevronDown [size]="18" class="shrink-0 text-muted transition-transform duration-300" [class.rotate-180]="open"></svg>
                          </button>
                        </h3>
                        <div
                          [id]="'e-faq-' + f.id"
                          role="region"
                          [attr.aria-labelledby]="'e-faq-btn-' + f.id"
                          class="grid transition-[grid-template-rows] duration-300 ease-out"
                          [class]="open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'"
                          [attr.inert]="open ? null : ''"
                        >
                          <div class="overflow-hidden">
                            @if (f.answer) {
                              <p class="pb-2 text-sm leading-relaxed text-muted">{{ f.answer }}</p>
                            }
                            @if (f.points.length) {
                              <ul class="space-y-1 pb-3">
                                @for (pt of f.points; track pt) {
                                  <li class="flex gap-2 text-sm text-muted"><svg lucideCheck [size]="15" class="mt-0.5 shrink-0 text-accent"></svg>{{ pt }}</li>
                                }
                              </ul>
                            }
                          </div>
                        </div>
                      </li>
                    }
                  </ul>
                </section>

                <section class="md:border-l md:border-line md:pl-6" aria-labelledby="e-cal-title">
                  <div class="flex items-center justify-between gap-2">
                    <h2 id="e-cal-title" class="font-heading text-lg font-bold text-ink">{{ 'skinE.calendar.title' | translate }}</h2>
                    <div class="flex items-center gap-1">
                      <button type="button" class="grid size-8 place-items-center rounded-full text-muted hover:bg-canvas hover:text-ink disabled:opacity-30" [disabled]="!canGoBack()" [attr.aria-label]="'skinE.calendar.previous' | translate" (click)="shiftMonth(-1)">
                        <svg lucideChevronLeft [size]="16"></svg>
                      </button>
                      <button type="button" class="grid size-8 place-items-center rounded-full text-muted hover:bg-canvas hover:text-ink" [attr.aria-label]="'skinE.calendar.next' | translate" (click)="shiftMonth(1)">
                        <svg lucideChevronRight [size]="16"></svg>
                      </button>
                    </div>
                  </div>
                  @if (month(); as m) {
                    <p class="mt-1 text-sm font-medium text-muted" aria-live="polite">{{ monthLabel() }}</p>
                    <table class="mt-3 w-full table-fixed text-center text-sm" [attr.aria-label]="'skinE.calendar.gridLabel' | translate: { month: monthLabel() }">
                      <thead>
                        <tr>
                          @for (d of weekdays(); track $index) {
                            <th scope="col" class="pb-1 text-xs font-semibold text-muted"><abbr [attr.title]="d.long" class="no-underline">{{ d.short }}</abbr></th>
                          }
                        </tr>
                      </thead>
                      <tbody>
                        @for (week of weeks(); track $index) {
                          <tr>
                            @for (day of week; track $index) {
                              <td class="p-0.5">
                                @if (day) {
                                  @let key = iso(day);
                                  @let isDelivery = deliveries().has(key);
                                  <span
                                    class="mx-auto grid size-8 place-items-center rounded-btn text-xs tabular-nums transition-colors sm:size-9"
                                    [class]="isDelivery ? 'bg-primary font-bold text-primary-contrast shadow-sm' : key === todayIso() ? 'font-bold text-accent ring-1 ring-accent' : 'bg-canvas text-ink'"
                                    [attr.aria-label]="isDelivery ? ('skinE.calendar.deliveryOn' | translate: { date: longDate(day) }) : null"
                                  >{{ day.getDate() }}</span>
                                }
                              </td>
                            }
                          </tr>
                        }
                      </tbody>
                    </table>
                    <ul class="mt-4 space-y-1.5 text-xs text-muted">
                      <li class="flex items-center gap-2"><span class="size-3 rounded-sm bg-primary" aria-hidden="true"></span>{{ legend() }}</li>
                      <li class="flex items-center gap-2"><span class="size-3 rounded-sm ring-1 ring-accent" aria-hidden="true"></span>{{ 'skinE.calendar.today' | translate }}</li>
                    </ul>
                  } @else {
                    <div class="skeleton mt-4 h-64 rounded-card" aria-hidden="true"></div>
                  }
                </section>
              </div>

              <!-- Trust cards -->
              <ul class="mt-10 grid gap-4 sm:grid-cols-3">
                @for (t of trust(); track t.id) {
                  <li class="flex flex-col items-center rounded-card bg-surface p-5 text-center shadow-lg shadow-ink/20">
                    <span class="grid size-12 place-items-center rounded-full bg-accent/10 text-accent">
                      @switch (t.id) {
                        @case ('payment') {
                          <svg lucideShieldCheck [size]="26"></svg>
                        }
                        @case ('delivery') {
                          <svg lucideTruck [size]="26"></svg>
                        }
                        @default {
                          <svg lucideMessageCircle [size]="26"></svg>
                        }
                      }
                    </span>
                    <h2 class="mt-3 font-heading text-base font-bold text-ink">{{ t.title }}</h2>
                    <p class="mt-1 text-xs leading-relaxed text-muted">{{ t.body }}</p>
                    @if (t.href) {
                      <a [href]="t.href" target="_blank" rel="noopener noreferrer" class="mt-2 text-xs font-semibold text-primary underline underline-offset-2">{{ 'storefront.footer.whatsapp' | translate }}</a>
                    }
                  </li>
                }
              </ul>

              <app-product-reviews
                [product]="p"
                sectionClass="mt-10 rounded-card bg-surface p-4 shadow-2xl shadow-ink/30 sm:p-6"
                headingClass="font-heading text-2xl font-bold text-ink"
              />
            </div>
          </div>
        } @else {
          <div class="bg-primary px-4 py-10 sm:px-6" aria-hidden="true">
            <div class="mx-auto max-w-5xl space-y-6">
              <div class="skeleton h-48 rounded-card"></div>
              <div class="grid gap-6 md:grid-cols-[1.3fr_1fr]"><div class="skeleton h-72 rounded-card"></div><div class="skeleton h-72 rounded-card"></div></div>
            </div>
          </div>
        }
      }
    }
  `,
})
export class EDetailComponent {
  protected readonly catalog = inject(CatalogStore);
  protected readonly buy = createProductPurchase(this.catalog.product);
  private readonly shop = inject(ShopConfigService);
  private readonly language = inject(LanguageService);
  private readonly translate = inject(TranslateService);

  protected readonly openFaq = signal<string | null>('inside');

  protected readonly isSubscription = computed(() => !!this.buy.product()?.optionGroups.some((g) => g.name === FREQUENCY_OPTION));
  private readonly cadence = computed(() => cadenceOf(this.buy.selection()[FREQUENCY_OPTION]));

  // ── data-derived FAQ ──────────────────────────────────────────────────────
  private readonly shippingOptions = computed(() => this.shop.config()?.shipping.options ?? []);
  private readonly eta = computed(() => {
    const opts = this.shippingOptions();
    if (!opts.length) return null;
    return { min: Math.min(...opts.map((o) => o.etaDays.min)), max: Math.max(...opts.map((o) => o.etaDays.max)) };
  });

  protected readonly faqs = computed<Faq[]>(() => {
    const lang = this.language.current();
    const p = this.buy.product();
    const cfg = this.shop.config();
    if (!p || !cfg) return [];
    const t = (k: string, params?: Record<string, unknown>): string => this.translate.instant(k, params);
    const name = this.language.text(p.name);
    const description = this.language.text(p.description ?? undefined);
    const money = (paise: number) => formatMoney(paise, lang);
    const faqs: Faq[] = [];

    faqs.push({ id: 'inside', question: t('skinE.faq.inside', { name }), answer: description, points: [] });

    faqs.push({
      id: 'options',
      question: t('skinE.faq.options'),
      answer: '',
      points: p.variants.map((v) => `${Object.values(v.options).join(' · ') || name} — ${money(v.price)}`),
    });

    const opts = this.shippingOptions();
    if (opts.length) {
      faqs.push({
        id: 'delivery',
        question: t('skinE.faq.delivery'),
        answer: '',
        points: opts.map((o) => {
          const label = this.language.text(o.label);
          const when = o.description ? this.language.text(o.description) : t('skinE.faq.etaDays', { min: o.etaDays.min, max: o.etaDays.max });
          return `${label}: ${when}`;
        }),
      });
      faqs.push({ id: 'charges', question: t('skinE.faq.charges'), answer: this.chargesText(money), points: [] });
    }

    faqs.push({ id: 'payment', question: t('skinE.faq.payment'), answer: t('skinE.faq.paymentAnswer'), points: [] });

    const hours = cfg.contact.hours ? this.language.text(cfg.contact.hours) : '';
    faqs.push({
      id: 'contact',
      question: t('skinE.faq.contact'),
      answer: t('skinE.faq.contactAnswer', { phone: cfg.contact.phone, email: cfg.contact.email }),
      points: hours ? [hours] : [],
    });
    return faqs;
  });

  // ── trust cards (from config only) ────────────────────────────────────────
  protected readonly trust = computed(() => {
    const lang = this.language.current();
    const cfg = this.shop.config();
    const t = (k: string, params?: Record<string, unknown>): string => this.translate.instant(k, params);
    const eta = this.eta();
    const cards: Array<{ id: string; title: string; body: string; href: string | null }> = [
      { id: 'payment', title: t('skinE.trust.paymentTitle'), body: t('skinE.trust.paymentBody'), href: null },
    ];
    if (eta) {
      const charges = this.chargesText((paise) => formatMoney(paise, lang));
      cards.push({ id: 'delivery', title: t('skinE.trust.deliveryTitle'), body: `${t('skinE.faq.etaDays', { min: eta.min, max: eta.max })} · ${charges}`, href: null });
    }
    if (cfg) {
      const hours = cfg.contact.hours ? this.language.text(cfg.contact.hours) : cfg.contact.phone;
      cards.push({ id: 'support', title: t('skinE.trust.supportTitle'), body: hours, href: cfg.contact.whatsapp ? `https://wa.me/${cfg.contact.whatsapp}` : null });
    }
    return cards;
  });

  // ── delivery calendar (browser only: depends on today's date) ────────────
  protected readonly today = signal<Date | null>(null);
  protected readonly month = signal<Date | null>(null);
  protected readonly todayIso = computed(() => (this.today() ? isoDay(this.today()!) : ''));
  private readonly firstDelivery = computed(() => {
    const today = this.today();
    if (!today) return null;
    return new Date(today.getFullYear(), today.getMonth(), today.getDate() + (this.eta()?.max ?? 0));
  });
  protected readonly deliveries = computed<ReadonlySet<string>>(() => {
    const first = this.firstDelivery();
    const month = this.month();
    if (!first || !month) return new Set();
    const from = new Date(month.getFullYear(), month.getMonth(), 1);
    const to = new Date(month.getFullYear(), month.getMonth() + 1, 0);
    if (this.isSubscription()) return deliveryDates(first, this.cadence(), from, to);
    // One-off purchase: highlight the delivery window.
    const today = this.today()!;
    const set = new Set<string>();
    const eta = this.eta() ?? { min: 0, max: 0 };
    for (let d = eta.min; d <= eta.max; d++) {
      const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() + d);
      if (day >= from && day <= to) set.add(isoDay(day));
    }
    return set;
  });
  protected readonly weeks = computed(() => {
    const m = this.month();
    if (!m) return [];
    const cells = monthGrid(m);
    return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
  });
  protected readonly monthLabel = computed(() => {
    const m = this.month();
    return m ? new Intl.DateTimeFormat(`${this.language.current()}-IN`, { month: 'long', year: 'numeric' }).format(m) : '';
  });
  protected readonly weekdays = computed(() => {
    const lang = `${this.language.current()}-IN`;
    const short = new Intl.DateTimeFormat(lang, { weekday: 'narrow' });
    const long = new Intl.DateTimeFormat(lang, { weekday: 'long' });
    // 2023-01-01 was a Sunday.
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(2023, 0, 1 + i);
      return { short: short.format(d), long: long.format(d) };
    });
  });
  protected readonly canGoBack = computed(() => {
    const m = this.month();
    const t = this.today();
    return !!m && !!t && (m.getFullYear() > t.getFullYear() || m.getMonth() > t.getMonth());
  });
  protected readonly legend = computed(() => {
    this.language.current();
    if (!this.isSubscription()) return this.translate.instant('skinE.calendar.window');
    return this.translate.instant(this.cadence() === 'weekly' ? 'skinE.calendar.weekly' : 'skinE.calendar.monthly');
  });

  constructor() {
    afterNextRender(() => {
      const now = new Date();
      this.today.set(new Date(now.getFullYear(), now.getMonth(), now.getDate()));
      const first = this.firstDelivery() ?? now;
      this.month.set(new Date(first.getFullYear(), first.getMonth(), 1));
    });
  }

  protected iso(d: Date): string {
    return isoDay(d);
  }

  protected longDate(d: Date): string {
    return new Intl.DateTimeFormat(`${this.language.current()}-IN`, { dateStyle: 'full' }).format(d);
  }

  protected shiftMonth(delta: number): void {
    const m = this.month();
    if (m) this.month.set(new Date(m.getFullYear(), m.getMonth() + delta, 1));
  }

  private chargesText(money: (paise: number) => string): string {
    const t = (k: string, params?: Record<string, unknown>): string => this.translate.instant(k, params);
    const opts = this.shippingOptions();
    const threshold = this.shop.config()?.shipping.freeShippingThreshold ?? null;
    const paid = opts.filter((o) => o.fee > 0);
    if (!paid.length || threshold === 0) return t('skinE.faq.chargesFree');
    const fee = Math.min(...paid.map((o) => o.fee));
    return threshold ? t('skinE.faq.chargesAbove', { amount: money(threshold), fee: money(fee) }) : t('skinE.faq.chargesFee', { fee: money(fee) });
  }
}
