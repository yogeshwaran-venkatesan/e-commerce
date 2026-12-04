import { ChangeDetectionStrategy, Component, DOCUMENT, PLATFORM_ID, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { LucidePencil, LucideStar, LucideTrash2 } from '@lucide/angular';
import { AuthService } from '../../core/auth/auth.service';
import { ShopConfigService } from '../../core/config/shop-config.service';
import { REVIEW_BODY_MAX, REVIEW_TITLE_MAX, ReviewService, toReviewEligibility, type MyReview } from '../../core/data/review.service';
import { CatalogStore } from '../../core/stores/catalog.store';
import { RatingStarsComponent } from '../../shared/components/rating-stars.component';

/** Colour classes per surface: `light` (normal page) or `inverse` (dark band, e.g. Layout B). */
const TONES = {
  light: {
    text: 'text-ink',
    muted: 'text-muted',
    box: 'border-line bg-surface',
    field: 'border-line bg-surface text-ink',
    primary: 'bg-primary text-primary-contrast',
    secondary: 'border-line text-ink hover:bg-canvas',
    star: 'text-warning',
    link: 'text-primary',
  },
  inverse: {
    text: 'text-primary-contrast',
    muted: 'text-primary-contrast/65',
    box: 'border-primary-contrast/20 bg-primary-contrast/5',
    field: 'border-primary-contrast/30 bg-transparent text-primary-contrast',
    primary: 'bg-primary-contrast text-primary',
    secondary: 'border-primary-contrast/30 text-primary-contrast hover:bg-primary-contrast/10',
    star: 'text-primary-contrast',
    link: 'text-primary-contrast underline',
  },
} as const;

/**
 * "Write a review" for the product page (every skin). Only verified buyers can write
 * (the database enforces it too: RLS reviews_insert_own uses has_purchased()); the author
 * can edit or delete their review. Guests get a sign-in link; signed-in shoppers who have
 * not bought the product see who can review. Nothing renders when `features.reviews` is off.
 * The rating is a native radio group (arrow keys work), shown as stars.
 * Opens straight into the form when the URL fragment is `#write-review` (link from orders).
 */
@Component({
  selector: 'app-review-composer',
  imports: [RouterLink, TranslatePipe, RatingStarsComponent, LucideStar, LucidePencil, LucideTrash2],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block scroll-mt-28', id: 'write-review' },
  template: `
    @let t = classes();
    @switch (eligibility()) {
      @case ('off') {
        <!-- reviews are off for this shop -->
      }
      @case ('sign_in') {
        <p class="text-sm" [class]="t.muted">
          {{ 'engage.reviews.signInHint' | translate }}
          <a routerLink="/account/login" [queryParams]="{ returnUrl: returnUrl() }" class="font-semibold hover:underline" [class]="t.link">{{ 'engage.reviews.signIn' | translate }}</a>
        </p>
      }
      @case ('checking') {
        <p class="text-sm" [class]="t.muted" aria-busy="true">{{ 'engage.reviews.checking' | translate }}</p>
      }
      @case ('not_purchased') {
        <p class="text-sm" [class]="t.muted">{{ 'engage.reviews.onlyBuyers' | translate }}</p>
      }
      @default {
        @if (editing()) {
          <form class="space-y-4 rounded-card border p-4 sm:p-5" [class]="t.box" (submit)="$event.preventDefault(); save()" novalidate>
            <h3 class="font-heading text-lg font-semibold" [class]="t.text">{{ (mine() ? 'engage.reviews.edit' : 'engage.reviews.write') | translate }}</h3>
            <fieldset>
              <legend class="text-sm font-semibold" [class]="t.text">{{ 'engage.reviews.ratingLegend' | translate }}</legend>
              <div class="mt-1.5 flex gap-1" (mouseleave)="hover.set(0)">
                @for (n of [1, 2, 3, 4, 5]; track n) {
                  <label class="cursor-pointer rounded-btn p-0.5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-primary" (mouseenter)="hover.set(n)">
                    <input type="radio" class="sr-only" name="review-rating" [value]="n" [checked]="rating() === n" (change)="rating.set(n)" [attr.aria-label]="'engage.reviews.star' | translate: { count: n }" />
                    <span class="inline-flex [&>svg]:fill-current" [class]="n <= (hover() || rating()) ? t.star : 'text-line'" aria-hidden="true">
                      <svg lucideStar [size]="28" [strokeWidth]="1.5"></svg>
                    </span>
                  </label>
                }
              </div>
            </fieldset>
            <label class="block">
              <span class="text-sm font-semibold" [class]="t.text">{{ 'engage.reviews.title' | translate }}</span>
              <input type="text" class="mt-1 block h-11 w-full rounded-btn border px-3 text-sm" [class]="t.field" [attr.maxlength]="titleMax" [value]="title()" (input)="title.set($any($event.target).value)" />
            </label>
            <label class="block">
              <span class="text-sm font-semibold" [class]="t.text">{{ 'engage.reviews.body' | translate }}</span>
              <textarea rows="4" class="mt-1 block w-full rounded-btn border px-3 py-2 text-sm" [class]="t.field" [attr.maxlength]="bodyMax" [value]="body()" (input)="body.set($any($event.target).value)"></textarea>
            </label>
            <div class="flex flex-wrap gap-2">
              <button type="submit" class="inline-flex h-11 items-center rounded-btn px-5 text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-50" [class]="t.primary" [disabled]="busy()">
                {{ (mine() ? 'engage.reviews.update' : 'engage.reviews.submit') | translate }}
              </button>
              <button type="button" class="inline-flex h-11 items-center rounded-btn border px-5 text-sm font-semibold" [class]="t.secondary" (click)="cancel()">{{ 'engage.reviews.cancel' | translate }}</button>
            </div>
          </form>
        } @else if (mine(); as m) {
          <div class="rounded-card border p-4" [class]="t.box">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <p class="text-sm font-semibold" [class]="t.text">{{ 'engage.reviews.yours' | translate }}</p>
              <div class="flex gap-2">
                <button type="button" class="inline-flex h-9 items-center gap-1.5 rounded-btn border px-3 text-xs font-semibold" [class]="t.secondary" (click)="startEdit()">
                  <svg lucidePencil [size]="14" aria-hidden="true"></svg>{{ 'engage.reviews.edit' | translate }}
                </button>
                <button type="button" class="inline-flex h-9 items-center gap-1.5 rounded-btn border px-3 text-xs font-semibold" [class]="t.secondary" [disabled]="busy()" (click)="remove()">
                  <svg lucideTrash2 [size]="14" aria-hidden="true"></svg>{{ 'engage.reviews.delete' | translate }}
                </button>
              </div>
            </div>
            <app-rating-stars class="mt-2" [rating]="m.rating" [showCount]="false" [tone]="t.star" />
            @if (m.title) {
              <p class="mt-1 font-semibold" [class]="t.text">{{ m.title }}</p>
            }
            @if (m.body) {
              <p class="mt-1 text-sm" [class]="t.muted">{{ m.body }}</p>
            }
            @if (!m.isPublished) {
              <p class="mt-2 text-xs" [class]="t.muted">{{ 'engage.reviews.hidden' | translate }}</p>
            }
          </div>
        } @else {
          <button type="button" class="inline-flex h-11 items-center gap-2 rounded-btn px-5 text-sm font-semibold transition-opacity hover:opacity-90" [class]="t.primary" (click)="startEdit()">
            <svg lucidePencil [size]="16" aria-hidden="true"></svg>{{ 'engage.reviews.write' | translate }}
          </button>
        }
      }
    }
    <p class="text-sm" [class.mt-2]="!!status()" [class]="status()?.error ? 'text-danger' : t.muted" aria-live="polite">{{ status() ? (status()!.key | translate) : '' }}</p>
  `,
})
export class ReviewComposerComponent {
  readonly productId = input.required<string>();
  readonly productSlug = input.required<string>();
  readonly tone = input<keyof typeof TONES>('light');

  private readonly auth = inject(AuthService);
  private readonly shop = inject(ShopConfigService);
  private readonly api = inject(ReviewService);
  private readonly catalog = inject(CatalogStore);
  private readonly doc = inject(DOCUMENT);
  private readonly translate = inject(TranslateService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly fragment = toSignal(inject(ActivatedRoute).fragment, { initialValue: null });

  protected readonly titleMax = REVIEW_TITLE_MAX;
  protected readonly bodyMax = REVIEW_BODY_MAX;
  protected readonly classes = computed(() => TONES[this.tone()]);
  protected readonly returnUrl = computed(() => `/products/${this.productSlug()}`);

  private readonly featureOn = computed(() => this.shop.config()?.features.reviews ?? false);
  private readonly purchased = signal(false);
  protected readonly mine = signal<MyReview | null>(null);
  /** Browser: eligibility has been checked for the current customer + product. */
  private readonly checked = signal(false);

  protected readonly eligibility = computed(() => {
    const signedIn = !!this.auth.customer();
    if (this.featureOn() && signedIn && !this.checked()) return 'checking';
    return toReviewEligibility({ featureOn: this.featureOn(), signedIn, purchased: this.purchased(), mine: this.mine() });
  });

  protected readonly editing = signal(false);
  protected readonly rating = signal(0);
  protected readonly hover = signal(0);
  protected readonly title = signal('');
  protected readonly body = signal('');
  protected readonly busy = signal(false);
  protected readonly status = signal<{ key: string; error: boolean } | null>(null);

  constructor() {
    if (!this.isBrowser) return;
    effect(() => {
      const customer = this.auth.customer();
      const productId = this.productId();
      const on = this.featureOn();
      untracked(() => void this.check(customer?.id ?? null, productId, on));
    });
  }

  private async check(customerId: string | null, productId: string, on: boolean): Promise<void> {
    this.checked.set(false);
    this.mine.set(null);
    this.purchased.set(false);
    this.editing.set(false);
    if (!customerId || !on) return;
    try {
      const [mine, purchased] = await Promise.all([this.api.getMine(customerId, productId), this.api.hasPurchased(productId)]);
      if (this.productId() !== productId) return;
      this.mine.set(mine);
      this.purchased.set(purchased);
    } catch (err) {
      console.error('[ReviewComposer] eligibility check failed', err);
    }
    this.checked.set(true);
    // Arrived from "Review" on an order: open the form and bring it into view.
    if (this.fragment() === 'write-review' && (this.mine() || this.purchased())) {
      this.startEdit();
      setTimeout(() => this.doc.getElementById('write-review')?.scrollIntoView({ block: 'start' }), 50);
    }
  }

  protected startEdit(): void {
    const m = this.mine();
    this.rating.set(m?.rating ?? 0);
    this.title.set(m?.title ?? '');
    this.body.set(m?.body ?? '');
    this.status.set(null);
    this.editing.set(true);
  }

  protected cancel(): void {
    this.editing.set(false);
    this.status.set(null);
  }

  protected async save(): Promise<void> {
    const customer = this.auth.customer();
    if (!customer) return;
    if (this.rating() < 1) {
      this.status.set({ key: 'engage.reviews.needRating', error: true });
      return;
    }
    this.busy.set(true);
    const r = await this.api.save(customer.id, this.productId(), { rating: this.rating(), title: this.title(), body: this.body() }, this.mine()?.id);
    this.busy.set(false);
    if (!r.ok) {
      this.status.set({ key: r.error === 'NOT_ALLOWED' ? 'engage.reviews.onlyBuyers' : 'engage.reviews.error', error: true });
      return;
    }
    this.mine.set(r.review);
    this.editing.set(false);
    this.status.set({ key: 'engage.reviews.saved', error: false });
    void this.catalog.refreshReviews();
  }

  protected async remove(): Promise<void> {
    const customer = this.auth.customer();
    const m = this.mine();
    if (!customer || !m) return;
    if (!this.doc.defaultView?.confirm(this.translate.instant('engage.reviews.deleteConfirm'))) return;
    this.busy.set(true);
    const r = await this.api.remove(customer.id, m.id);
    this.busy.set(false);
    if (!r.ok) {
      this.status.set({ key: 'engage.reviews.error', error: true });
      return;
    }
    this.mine.set(null);
    this.status.set({ key: 'engage.reviews.deleted', error: false });
    void this.catalog.refreshReviews();
  }
}
