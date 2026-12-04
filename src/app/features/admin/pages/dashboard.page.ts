import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideChevronRight, LucideIndianRupee, LucidePackage, LucideRefreshCw, LucideShoppingBag, LucideTriangleAlert } from '@lucide/angular';
import { LanguageService } from '../../../core/i18n/language.service';
import { LocalizePipe } from '../../../shared/pipes/localize.pipe';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { AdminOrdersService, type DashboardData } from '../data/admin-orders';
import { AdminPageHeader, PlanLimitNotice } from '../ui/admin-ui';

/**
 * Route "/admin": today's orders (and sales — owner only; the database returns no amounts to
 * staff), a 7-day bar chart, what needs doing (new / packing / shipped / refunds due) and low stock.
 */
@Component({
  selector: 'app-admin-dashboard-page',
  imports: [
    RouterLink,
    DatePipe,
    TranslatePipe,
    MoneyPipe,
    LocalizePipe,
    AdminPageHeader,
    PlanLimitNotice,
    LucideChevronRight,
    LucideIndianRupee,
    LucidePackage,
    LucideRefreshCw,
    LucideShoppingBag,
    LucideTriangleAlert,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <adm-page-header [title]="'admin.dashboard.title' | translate" [subtitle]="'admin.dashboard.subtitle' | translate">
      <button type="button" class="adm-btn adm-btn-sm" (click)="load()" [disabled]="loading()">
        <svg lucideRefreshCw [size]="14"></svg>{{ 'admin.common.retry' | translate }}
      </button>
    </adm-page-header>

    @if (error(); as e) {
      <p class="adm-alert adm-alert-danger mb-4" role="alert">{{ 'admin.errors.' + e | translate }}</p>
    }

    @if (data(); as d) {
      <div class="grid gap-4 sm:grid-cols-2">
        <div class="adm-card flex items-center gap-4">
          <span class="grid size-11 place-items-center rounded-full bg-primary/10 text-primary"><svg lucideShoppingBag [size]="20"></svg></span>
          <div>
            <p class="text-sm text-muted">{{ 'admin.dashboard.todayOrders' | translate }}</p>
            <p class="text-2xl font-bold tabular-nums text-ink">{{ d.today.orders }}</p>
          </div>
        </div>
        @if (d.isOwner) {
          <div class="adm-card flex items-center gap-4">
            <span class="grid size-11 place-items-center rounded-full bg-primary/10 text-primary"><svg lucideIndianRupee [size]="20"></svg></span>
            <div>
              <p class="text-sm text-muted">{{ 'admin.dashboard.todaySales' | translate }}</p>
              <p class="text-2xl font-bold tabular-nums text-ink">{{ d.today.sales ?? 0 | money }}</p>
            </div>
          </div>
        }
      </div>

      <div class="mt-4 grid gap-4 lg:grid-cols-2">
        <!-- To do -->
        <section class="adm-card" aria-labelledby="dash-todo">
          <h2 id="dash-todo" class="mb-3 font-heading text-base font-bold text-ink">{{ 'admin.dashboard.toDo' | translate }}</h2>
          <ul class="grid gap-1">
            @for (t of todo(); track t.key) {
              <li>
                <a [routerLink]="['/admin/orders']" [queryParams]="{ status: t.filter }"
                   class="flex min-h-11 items-center justify-between gap-3 rounded-btn px-3 hover:bg-canvas">
                  <span class="text-sm text-ink">{{ 'admin.dashboard.' + t.key | translate }}</span>
                  <span class="flex items-center gap-2">
                    <span [class]="t.count > 0 ? 'adm-badge adm-badge-primary' : 'adm-badge'">{{ t.count }}</span>
                    <svg lucideChevronRight [size]="16" class="text-muted"></svg>
                  </span>
                </a>
              </li>
            }
          </ul>
        </section>

        <!-- Last 7 days -->
        <section class="adm-card" aria-labelledby="dash-7">
          <h2 id="dash-7" class="mb-3 font-heading text-base font-bold text-ink">{{ 'admin.dashboard.last7' | translate }}</h2>
          <div class="flex h-40 items-end gap-2" role="img" [attr.aria-label]="'admin.dashboard.chartLabel' | translate">
            @for (day of d.last7; track day.date) {
              <div class="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
                <span class="text-xs tabular-nums text-muted">{{ day.orders }}</span>
                <div class="w-full rounded-t bg-primary/80" [style.height.%]="barHeight(day.orders)"></div>
                <span class="truncate text-[0.6875rem] text-muted">{{ day.date | date: 'EEE' : undefined : locale() }}</span>
              </div>
            }
          </div>
          @if (d.isOwner) {
            <p class="mt-3 text-sm text-muted">
              {{ 'admin.dashboard.sales' | translate }}: <span class="font-semibold tabular-nums text-ink">{{ weekSales() | money }}</span>
            </p>
          }
        </section>
      </div>

      <!-- Low stock -->
      <section class="adm-card mt-4" aria-labelledby="dash-low">
        <h2 id="dash-low" class="mb-3 flex items-center gap-2 font-heading text-base font-bold text-ink">
          <svg lucideTriangleAlert [size]="18" class="text-warning"></svg>{{ 'admin.dashboard.lowStock' | translate }}
        </h2>
        @if (d.lowStock.length) {
          <ul class="divide-y divide-line">
            @for (s of d.lowStock; track s.variantId) {
              <li>
                <a [routerLink]="['/admin/products', s.productId]" class="flex min-h-11 items-center justify-between gap-3 px-1 py-2 hover:bg-canvas">
                  <span class="flex min-w-0 items-center gap-2">
                    <svg lucidePackage [size]="16" class="shrink-0 text-muted"></svg>
                    <span class="truncate text-sm text-ink">{{ s.name | localize }}</span>
                    <span class="truncate text-xs text-muted">{{ s.sku }}</span>
                  </span>
                  <span [class]="s.quantity === 0 ? 'adm-badge adm-badge-danger' : 'adm-badge adm-badge-warning'">
                    {{ 'admin.dashboard.left' | translate: { count: s.quantity } }}
                  </span>
                </a>
              </li>
            }
          </ul>
        } @else {
          <p class="text-sm text-muted">{{ 'admin.dashboard.lowStockEmpty' | translate }}</p>
        }
      </section>

      <div class="mt-4 grid gap-3">
        <adm-plan-notice kind="products" [onlyWhenFull]="true" />
        <adm-plan-notice kind="photos" [onlyWhenFull]="true" />
      </div>
    } @else if (loading()) {
      <div class="grid gap-4 sm:grid-cols-2" role="status" [attr.aria-label]="'admin.common.loading' | translate">
        <div class="adm-skeleton h-24"></div>
        <div class="adm-skeleton h-24"></div>
        <div class="adm-skeleton h-56 sm:col-span-2"></div>
      </div>
    }
  `,
})
export class AdminDashboardPage {
  private readonly orders = inject(AdminOrdersService);
  private readonly language = inject(LanguageService);

  protected readonly data = signal<DashboardData | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly locale = computed(() => `${this.language.current()}-IN`);

  protected readonly todo = computed(() => {
    const d = this.data();
    if (!d) return [];
    const c = d.statusCounts;
    const items = [
      { key: 'newOrders', filter: 'new', count: c.new ?? 0 },
      { key: 'packing', filter: 'packing', count: c.packing ?? 0 },
      { key: 'shipped', filter: 'shipped', count: c.shipped ?? 0 },
      { key: 'awaitingPayment', filter: 'pending_payment', count: c.pending_payment ?? 0 },
    ];
    if (d.isOwner) items.push({ key: 'refundsDue', filter: 'refund_due', count: d.refundsDue ?? 0 });
    return items;
  });

  private readonly maxOrders = computed(() => Math.max(1, ...(this.data()?.last7 ?? []).map((d) => d.orders)));
  protected readonly weekSales = computed(() => (this.data()?.last7 ?? []).reduce((s, d) => s + (d.sales ?? 0), 0));

  constructor() {
    void this.load();
  }

  protected barHeight(orders: number): number {
    return orders === 0 ? 2 : Math.max(6, Math.round((orders / this.maxOrders()) * 100));
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    const res = await this.orders.dashboard();
    this.loading.set(false);
    if (res.ok) this.data.set(res.data);
    else this.error.set(res.error);
  }
}
