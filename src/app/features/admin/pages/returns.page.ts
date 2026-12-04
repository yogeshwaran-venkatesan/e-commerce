import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LucidePackageOpen } from '@lucide/angular';
import { AdminReturnsService, RETURN_STATUSES, type AdminReturn, type ReturnFilter } from '../data/admin-returns';
import { AdminPageHeader } from '../ui/admin-ui';
import { ReturnCardComponent } from '../ui/return-card.component';

const PAGE_SIZE = 20;

/**
 * Route "/admin/returns" (owner and staff): customers' return requests, newest first, filtered by
 * status. Each request is a card with its next actions (approve / reject, mark received + restock,
 * owner-only refund). Return windows are set in Settings → Returns.
 */
@Component({
  selector: 'app-admin-returns-page',
  imports: [TranslatePipe, AdminPageHeader, ReturnCardComponent, LucidePackageOpen],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <adm-page-header [title]="'adminPost.returns.title' | translate" [subtitle]="'adminPost.returns.subtitle' | translate" />

    <div class="mb-4 flex flex-wrap gap-2" role="group" [attr.aria-label]="'adminPost.returns.filterLabel' | translate">
      @for (f of filters; track f) {
        <button type="button" class="adm-btn adm-btn-sm" [class.adm-btn-primary]="filter() === f" [attr.aria-pressed]="filter() === f" (click)="setFilter(f)">
          {{ 'adminPost.returns.filters.' + f | translate }}
        </button>
      }
    </div>

    <div aria-live="polite">
      @if (notice(); as n) {
        <p class="adm-alert adm-alert-success mb-4" role="status">{{ n | translate }}</p>
      }
    </div>

    @switch (state()) {
      @case ('loading') {
        <div class="grid gap-3" role="status" [attr.aria-label]="'admin.common.loading' | translate">
          @for (i of [0, 1, 2]; track i) {
            <div class="adm-skeleton h-36"></div>
          }
        </div>
      }
      @case ('error') {
        <div class="adm-alert adm-alert-danger" role="alert">
          <p class="flex-1">{{ 'admin.errors.' + loadError() | translate }}</p>
          <button type="button" class="adm-btn adm-btn-sm" (click)="load()">{{ 'admin.common.retry' | translate }}</button>
        </div>
      }
      @default {
        @if (!items().length) {
          <div class="adm-card text-center text-sm text-muted">
            <svg lucidePackageOpen [size]="28" class="mx-auto mb-2 text-muted"></svg>
            {{ 'adminPost.returns.empty' | translate }}
          </div>
        } @else {
          <ul class="grid gap-3">
            @for (r of items(); track r.id) {
              <li><adm-return-card [ret]="r" (changed)="onChanged($event)" /></li>
            }
          </ul>
          @if (pages() > 1) {
            <nav class="mt-5 flex items-center justify-center gap-3 text-sm" [attr.aria-label]="'adminPost.returns.pagination' | translate">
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
export class AdminReturnsPage {
  private readonly api = inject(AdminReturnsService);
  protected readonly filters: ReturnFilter[] = ['all', ...RETURN_STATUSES];

  protected readonly filter = signal<ReturnFilter>('all');
  protected readonly page = signal(0);
  protected readonly total = signal(0);
  protected readonly pages = computed(() => Math.max(1, Math.ceil(this.total() / PAGE_SIZE)));
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly loadError = signal('UNKNOWN');
  protected readonly items = signal<AdminReturn[]>([]);
  protected readonly notice = signal<string | null>(null);

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    if (!this.items().length) this.state.set('loading');
    const r = await this.api.list(this.filter(), this.page(), PAGE_SIZE);
    if (!r.ok) {
      this.loadError.set(r.error);
      this.state.set('error');
      return;
    }
    this.items.set(r.data.items);
    this.total.set(r.data.total);
    this.state.set('ready');
    if (!r.data.items.length && this.page() > 0) {
      this.page.set(Math.max(0, Math.ceil(r.data.total / PAGE_SIZE) - 1));
      await this.load();
    }
  }

  protected setFilter(f: ReturnFilter): void {
    if (f === this.filter()) return;
    this.filter.set(f);
    this.page.set(0);
    this.notice.set(null);
    this.items.set([]);
    void this.load();
  }

  protected goTo(page: number): void {
    this.page.set(page);
    this.items.set([]);
    void this.load();
  }

  protected async onChanged(key: string): Promise<void> {
    this.notice.set(key);
    await this.load();
  }
}
