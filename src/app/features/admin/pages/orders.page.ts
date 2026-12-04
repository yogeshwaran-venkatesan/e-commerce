import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideChevronLeft, LucideChevronRight, LucideSearch } from '@lucide/angular';
import { LanguageService } from '../../../core/i18n/language.service';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { AdminOrdersService, ORDER_STATUSES, type AdminOrderRow, type OrderStatus } from '../data/admin-orders';
import { AdminContext } from '../data/admin-context';
import { AdminPageHeader, statusBadge } from '../ui/admin-ui';

type Filter = OrderStatus | 'all' | 'refund_due';
const PAGE_SIZE = 20;

/**
 * Route "/admin/orders?status=&q=&page=": newest first, filter by status (and "refund due" for the
 * owner), search by order number, paged. Filters live in the URL so the dashboard can link here.
 */
@Component({
  selector: 'app-admin-orders-page',
  imports: [RouterLink, DatePipe, TranslatePipe, MoneyPipe, AdminPageHeader, LucideChevronLeft, LucideChevronRight, LucideSearch],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <adm-page-header [title]="'admin.orders.title' | translate" [subtitle]="'admin.orders.subtitle' | translate" />

    <div class="mb-4 flex flex-wrap items-center gap-2">
      <div class="flex flex-wrap gap-1" role="group" [attr.aria-label]="'admin.orders.status' | translate">
        @for (f of filters(); track f) {
          <button type="button" class="adm-btn adm-btn-sm" [class.adm-btn-primary]="filter() === f" [attr.aria-pressed]="filter() === f" (click)="setFilter(f)">
            {{ (f === 'all' ? 'admin.orders.filterAll' : f === 'refund_due' ? 'admin.orders.filterRefundDue' : 'admin.status.' + f) | translate }}
          </button>
        }
      </div>
      <form class="ml-auto flex gap-2" role="search" (submit)="$event.preventDefault(); applySearch()">
        <label class="sr-only" for="adm-order-q">{{ 'admin.orders.searchPlaceholder' | translate }}</label>
        <input id="adm-order-q" class="adm-field w-44" [placeholder]="'admin.orders.searchPlaceholder' | translate" maxlength="30"
               [value]="searchText()" (input)="searchText.set($any($event.target).value)" />
        <button type="submit" class="adm-btn adm-btn-sm" [attr.aria-label]="'admin.common.search' | translate"><svg lucideSearch [size]="16"></svg></button>
      </form>
    </div>

    @if (error(); as e) {
      <p class="adm-alert adm-alert-danger mb-4" role="alert">
        {{ 'admin.errors.' + e | translate }}
        <button type="button" class="adm-btn adm-btn-sm ml-auto" (click)="load()">{{ 'admin.common.retry' | translate }}</button>
      </p>
    }

    <div class="adm-card overflow-x-auto p-0 sm:p-0">
      <table class="adm-table">
        <thead>
          <tr>
            <th scope="col">{{ 'admin.orders.number' | translate }}</th>
            <th scope="col">{{ 'admin.orders.date' | translate }}</th>
            <th scope="col">{{ 'admin.orders.customer' | translate }}</th>
            <th scope="col">{{ 'admin.orders.payment' | translate }}</th>
            <th scope="col">{{ 'admin.orders.status' | translate }}</th>
            <th scope="col" class="text-right">{{ 'admin.orders.total' | translate }}</th>
          </tr>
        </thead>
        <tbody>
          @if (loading()) {
            @for (i of [1, 2, 3, 4, 5]; track i) {
              <tr><td colspan="6"><div class="adm-skeleton h-5"></div></td></tr>
            }
          } @else {
            @for (o of rows(); track o.id) {
              <tr class="hover:bg-canvas">
                <td>
                  <a [routerLink]="['/admin/orders', o.id]" class="font-semibold text-primary hover:underline"
                     [attr.aria-label]="'admin.orders.open' | translate: { number: o.orderNumber }">#{{ o.orderNumber }}</a>
                </td>
                <td class="whitespace-nowrap text-muted">{{ o.createdAt | date: 'd MMM, h:mm a' : undefined : locale() }}</td>
                <td class="max-w-48 truncate">{{ o.customerName }}</td>
                <td class="whitespace-nowrap">
                  <span class="text-muted">{{ (o.paymentMethod === 'cod' ? 'admin.orders.cod' : 'admin.orders.online') | translate }}</span>
                  · {{ paymentLabel(o) | translate }}
                </td>
                <td>
                  <span [class]="badge(o.status)">{{ 'admin.status.' + o.status | translate }}</span>
                  @if (o.refundDue) {
                    <span class="adm-badge adm-badge-danger ml-1">{{ 'admin.orders.refundDue' | translate }}</span>
                  }
                </td>
                <td class="text-right font-semibold tabular-nums">{{ o.total | money }}</td>
              </tr>
            } @empty {
              <tr><td colspan="6" class="py-10 text-center text-muted">{{ 'admin.orders.empty' | translate }}</td></tr>
            }
          }
        </tbody>
      </table>
    </div>

    @if (pages() > 1) {
      <nav class="mt-4 flex items-center justify-between gap-3" [attr.aria-label]="'admin.common.pageOf' | translate: { page: page() + 1, pages: pages() }">
        <button type="button" class="adm-btn adm-btn-sm" [disabled]="page() === 0 || loading()" (click)="goPage(page() - 1)">
          <svg lucideChevronLeft [size]="16"></svg>{{ 'admin.common.previous' | translate }}
        </button>
        <span class="text-sm text-muted">{{ 'admin.common.pageOf' | translate: { page: page() + 1, pages: pages() } }}</span>
        <button type="button" class="adm-btn adm-btn-sm" [disabled]="page() + 1 >= pages() || loading()" (click)="goPage(page() + 1)">
          {{ 'admin.common.next' | translate }}<svg lucideChevronRight [size]="16"></svg>
        </button>
      </nav>
    }
  `,
})
export class AdminOrdersPage {
  private readonly orders = inject(AdminOrdersService);
  private readonly ctx = inject(AdminContext);
  private readonly router = inject(Router);
  private readonly language = inject(LanguageService);

  /** Query params (component input binding). */
  readonly status = input<string | undefined>();
  readonly q = input<string | undefined>();
  readonly p = input<string | undefined>();

  protected readonly filters = computed<Filter[]>(() => {
    const list: Filter[] = ['all', 'new', 'packing', 'shipped', 'delivered', 'pending_payment', 'cancelled', 'refunded'];
    return this.ctx.isOwner() ? [...list, 'refund_due'] : list;
  });
  protected readonly filter = computed<Filter>(() => {
    const s = this.status();
    return s === 'refund_due' || (ORDER_STATUSES as string[]).includes(s ?? '') ? (s as Filter) : 'all';
  });
  protected readonly page = computed(() => Math.max(0, Math.min(10_000, Number.parseInt(this.p() ?? '0', 10) || 0)));
  protected readonly searchText = signal('');
  protected readonly rows = signal<AdminOrderRow[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly pages = computed(() => Math.ceil(this.total() / PAGE_SIZE));
  protected readonly locale = computed(() => `${this.language.current()}-IN`);

  constructor() {
    effect(() => {
      const f = this.filter();
      const page = this.page();
      const q = this.q() ?? '';
      untracked(() => {
        this.searchText.set(q);
        void this.fetch(f, q, page);
      });
    });
  }

  protected badge = statusBadge;

  protected paymentLabel(o: AdminOrderRow): string {
    switch (o.paymentStatus) {
      case 'paid':
        return 'admin.orders.paid';
      case 'refunded':
        return 'admin.orders.paymentRefunded';
      case 'failed':
        return 'admin.orders.paymentFailed';
      default:
        return 'admin.orders.unpaid';
    }
  }

  protected setFilter(f: Filter): void {
    void this.router.navigate([], { queryParams: { status: f === 'all' ? null : f, p: null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected applySearch(): void {
    void this.router.navigate([], { queryParams: { q: this.searchText().trim() || null, p: null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected goPage(n: number): void {
    void this.router.navigate([], { queryParams: { p: n || null }, queryParamsHandling: 'merge' });
  }

  protected load(): void {
    void this.fetch(this.filter(), this.q() ?? '', this.page());
  }

  private async fetch(status: Filter, search: string, page: number): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    const res = await this.orders.list({ status, search, page, pageSize: PAGE_SIZE });
    this.loading.set(false);
    if (res.ok) {
      this.rows.set(res.data.rows);
      this.total.set(res.data.total);
    } else {
      this.error.set(res.error);
    }
  }
}
