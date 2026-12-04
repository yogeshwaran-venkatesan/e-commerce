import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideEye, LucideEyeOff, LucideMessageSquare, LucideStar, LucideTrash2 } from '@lucide/angular';
import { LanguageService } from '../../../core/i18n/language.service';
import { AdminMarketing, type AdminReview, type ReviewFilter } from '../data/admin-marketing';
import { AdminPageHeader } from '../ui/admin-ui';

const PAGE_SIZE = 20;

/**
 * Route "/admin/reviews" (owner and staff; RLS reviews_admin_moderate / reviews_admin_delete).
 * Newest reviews first with product, customer, star rating and text; filter by published /
 * hidden; publish or hide a review, or delete it.
 */
@Component({
  selector: 'app-reviews-page',
  imports: [DatePipe, TranslatePipe, AdminPageHeader, LucideEye, LucideEyeOff, LucideMessageSquare, LucideStar, LucideTrash2],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <adm-page-header [title]="'adminMarketing.reviews.title' | translate" [subtitle]="'adminMarketing.reviews.subtitle' | translate" />

    <div class="mb-4 flex flex-wrap gap-2" role="group" [attr.aria-label]="'adminMarketing.reviews.filterLabel' | translate">
      @for (f of filters; track f) {
        <button type="button" class="adm-btn adm-btn-sm" [class.adm-btn-primary]="filter() === f" [attr.aria-pressed]="filter() === f" (click)="setFilter(f)">
          {{ 'adminMarketing.reviews.filters.' + f | translate }}
        </button>
      }
    </div>

    <div aria-live="polite">
      @if (notice(); as n) {
        <p class="adm-alert adm-alert-success mb-4" role="status">{{ n | translate }}</p>
      }
    </div>
    @if (actionError(); as e) {
      <p class="adm-alert adm-alert-danger mb-4" role="alert">{{ 'admin.errors.' + e | translate }}</p>
    }

    @switch (state()) {
      @case ('loading') {
        <div class="grid gap-3" role="status" [attr.aria-label]="'admin.common.loading' | translate">
          @for (i of [0, 1, 2]; track i) { <div class="adm-skeleton h-28"></div> }
        </div>
      }
      @case ('error') {
        <div class="adm-alert adm-alert-danger" role="alert">
          <p class="flex-1">{{ 'admin.errors.' + loadError() | translate }}</p>
          <button type="button" class="adm-btn adm-btn-sm" (click)="load()">{{ 'admin.common.retry' | translate }}</button>
        </div>
      }
      @default {
        @if (!reviews().length) {
          <div class="adm-card text-center text-sm text-muted">
            <svg lucideMessageSquare [size]="28" class="mx-auto mb-2 text-muted"></svg>
            {{ 'adminMarketing.reviews.empty' | translate }}
          </div>
        } @else {
          <ul class="grid gap-3">
            @for (r of reviews(); track r.id) {
              <li class="adm-card">
                <article [attr.aria-labelledby]="'rv-' + r.id">
                  <div class="flex flex-wrap items-start justify-between gap-2">
                    <div class="min-w-0">
                      <h2 [id]="'rv-' + r.id" class="truncate font-semibold text-ink">
                        {{ r.productName ? lang.text(r.productName) : ('adminMarketing.reviews.unknownProduct' | translate) }}
                      </h2>
                      <p class="text-xs text-muted">
                        {{ r.customerName || ('adminMarketing.reviews.anonymous' | translate) }} · {{ r.createdAt | date: 'mediumDate' }}
                      </p>
                    </div>
                    <span class="adm-badge" [class.adm-badge-success]="r.isPublished">
                      {{ (r.isPublished ? 'adminMarketing.reviews.published' : 'adminMarketing.reviews.hidden') | translate }}
                    </span>
                  </div>

                  <p class="mt-2 flex items-center gap-0.5 text-primary">
                    @for (s of stars; track s) {
                      <svg lucideStar [size]="16" aria-hidden="true" [class]="s <= r.rating ? 'fill-current' : 'text-line'"></svg>
                    }
                    <span class="sr-only">{{ 'adminMarketing.reviews.rating' | translate: { rating: r.rating } }}</span>
                  </p>
                  @if (r.title) { <p class="mt-2 font-semibold text-ink">{{ r.title }}</p> }
                  @if (r.body) { <p class="mt-1 whitespace-pre-line text-sm text-ink">{{ r.body }}</p> }

                  <div class="mt-3 flex flex-wrap items-center gap-2">
                    @if (confirmingId() === r.id) {
                      <span class="text-xs text-danger">{{ 'admin.common.confirmDelete' | translate }}</span>
                      <button type="button" class="adm-btn adm-btn-sm adm-btn-danger" [disabled]="busyId() === r.id" (click)="remove(r)">{{ 'admin.common.delete' | translate }}</button>
                      <button type="button" class="adm-btn adm-btn-sm" (click)="confirmingId.set(null)">{{ 'admin.common.cancel' | translate }}</button>
                    } @else {
                      <button type="button" class="adm-btn adm-btn-sm" [disabled]="busyId() === r.id" (click)="togglePublished(r)">
                        @if (r.isPublished) {
                          <svg lucideEyeOff [size]="14"></svg>{{ 'adminMarketing.reviews.hide' | translate }}
                        } @else {
                          <svg lucideEye [size]="14"></svg>{{ 'adminMarketing.reviews.publish' | translate }}
                        }
                      </button>
                      <button type="button" class="adm-btn adm-btn-sm adm-btn-danger" [disabled]="busyId() === r.id" (click)="confirmingId.set(r.id)">
                        <svg lucideTrash2 [size]="14"></svg>{{ 'admin.common.delete' | translate }}
                      </button>
                    }
                  </div>
                </article>
              </li>
            }
          </ul>

          @if (pages() > 1) {
            <nav class="mt-5 flex items-center justify-center gap-3 text-sm" [attr.aria-label]="'adminMarketing.reviews.pagination' | translate">
              <button type="button" class="adm-btn adm-btn-sm" [disabled]="page() === 0" (click)="goTo(page() - 1)">{{ 'admin.common.previous' | translate }}</button>
              <span class="tabular-nums text-muted">{{ 'admin.common.pageOf' | translate: { page: page() + 1, pages: pages() } }}</span>
              <button type="button" class="adm-btn adm-btn-sm" [disabled]="page() + 1 >= pages()" (click)="goTo(page() + 1)">{{ 'admin.common.next' | translate }}</button>
            </nav>
          }
        }
      }
    }
  `,
})
export class AdminReviewsPage {
  protected readonly lang = inject(LanguageService);
  private readonly api = inject(AdminMarketing);
  protected readonly filters: ReviewFilter[] = ['all', 'published', 'hidden'];
  protected readonly stars = [1, 2, 3, 4, 5];

  protected readonly filter = signal<ReviewFilter>('all');
  protected readonly page = signal(0);
  protected readonly total = signal(0);
  protected readonly pages = computed(() => Math.max(1, Math.ceil(this.total() / PAGE_SIZE)));
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly loadError = signal('UNKNOWN');
  protected readonly reviews = signal<AdminReview[]>([]);

  protected readonly confirmingId = signal<string | null>(null);
  protected readonly busyId = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.state.set('loading');
    this.confirmingId.set(null);
    const r = await this.api.listReviews(this.filter(), this.page(), PAGE_SIZE);
    if (r.ok) {
      this.reviews.set(r.data.items);
      this.total.set(r.data.total);
      this.state.set('ready');
      // The last page emptied (e.g. after deleting its only review): step back.
      if (!r.data.items.length && this.page() > 0) {
        this.page.set(Math.max(0, Math.ceil(r.data.total / PAGE_SIZE) - 1));
        await this.load();
      }
    } else {
      this.loadError.set(r.error);
      this.state.set('error');
    }
  }

  protected setFilter(f: ReviewFilter): void {
    if (f === this.filter()) return;
    this.filter.set(f);
    this.page.set(0);
    this.notice.set(null);
    this.actionError.set(null);
    void this.load();
  }

  protected goTo(page: number): void {
    this.page.set(page);
    void this.load();
  }

  protected async togglePublished(r: AdminReview): Promise<void> {
    this.busyId.set(r.id);
    this.actionError.set(null);
    this.notice.set(null);
    const res = await this.api.setReviewPublished(r.id, !r.isPublished);
    this.busyId.set(null);
    if (!res.ok) {
      this.actionError.set(res.error);
      return;
    }
    this.reviews.update((list) => list.map((x) => (x.id === r.id ? { ...x, isPublished: !r.isPublished } : x)));
    this.notice.set(r.isPublished ? 'adminMarketing.reviews.hiddenDone' : 'adminMarketing.reviews.publishedDone');
  }

  protected async remove(r: AdminReview): Promise<void> {
    this.busyId.set(r.id);
    this.actionError.set(null);
    this.notice.set(null);
    const res = await this.api.deleteReview(r.id);
    this.busyId.set(null);
    this.confirmingId.set(null);
    if (!res.ok) {
      this.actionError.set(res.error);
      return;
    }
    this.notice.set('adminMarketing.reviews.deleted');
    await this.load();
  }
}
