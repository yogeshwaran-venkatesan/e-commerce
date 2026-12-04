import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { LucideImage, LucidePencil, LucidePlus, LucideSearch, LucideTrash2 } from '@lucide/angular';
import { LanguageService } from '../../../core/i18n/language.service';
import { LocalizePipe } from '../../../shared/pipes/localize.pipe';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { AdminCatalogService, PRODUCTS_PAGE_SIZE, type AdminCategory, type AdminProductRow } from '../data/admin-catalog';
import { AdminContext } from '../data/admin-context';
import { formatQty, stockAmount } from '../data/admin-stock';
import { AdminPageHeader, PlanLimitNotice } from '../ui/admin-ui';

type StatusFilter = 'all' | 'active' | 'hidden';

/**
 * /admin/products — search, filter by category and visibility, 20 per page. Each row shows the
 * first photo, name, price, stock (pieces: total of the variants; loose: the pool in kg / L) with a low-stock badge, an active toggle, edit and delete.
 * "Add product" is disabled (with the plan notice explaining why) when the plan is full.
 */
@Component({
  selector: 'app-products-page',
  imports: [RouterLink, TranslatePipe, LocalizePipe, MoneyPipe, AdminPageHeader, PlanLimitNotice, LucideImage, LucidePencil, LucidePlus, LucideSearch, LucideTrash2],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <adm-page-header [title]="'adminCatalog.products.title' | translate" [subtitle]="'adminCatalog.products.subtitle' | translate">
      @if (ctx.productsLeft() === 0) {
        <button type="button" class="adm-btn adm-btn-primary" disabled aria-describedby="adm-products-full">
          <svg lucidePlus [size]="16"></svg>{{ 'adminCatalog.products.add' | translate }}
        </button>
      } @else {
        <a routerLink="/admin/products/new" class="adm-btn adm-btn-primary"><svg lucidePlus [size]="16"></svg>{{ 'adminCatalog.products.add' | translate }}</a>
      }
    </adm-page-header>

    <div id="adm-products-full" class="mb-4">
      <adm-plan-notice kind="products" />
    </div>

    <form class="adm-card mb-4 grid gap-3 sm:grid-cols-[1fr_auto_auto]" role="search" (submit)="$event.preventDefault(); applySearch()">
      <div>
        <label class="adm-label" for="adm-prod-search">{{ 'admin.common.search' | translate }}</label>
        <div class="relative">
          <svg lucideSearch [size]="16" class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"></svg>
          <input id="adm-prod-search" type="search" class="adm-field" style="padding-left: 2.25rem" maxlength="60" [placeholder]="'adminCatalog.products.searchPlaceholder' | translate"
                 [value]="searchInput()" (input)="onSearchInput($any($event.target).value)" />
        </div>
      </div>
      <div>
        <label class="adm-label" for="adm-prod-cat">{{ 'adminCatalog.products.category' | translate }}</label>
        <select id="adm-prod-cat" class="adm-field" (change)="setCategory($any($event.target).value)">
          <option value="" [selected]="!categoryId()">{{ 'adminCatalog.products.allCategories' | translate }}</option>
          @for (c of categories(); track c.id) {
            <option [value]="c.id" [selected]="categoryId() === c.id">{{ c.name | localize }}</option>
          }
        </select>
      </div>
      <div>
        <label class="adm-label" for="adm-prod-status">{{ 'adminCatalog.products.visibility' | translate }}</label>
        <select id="adm-prod-status" class="adm-field" (change)="setStatus($any($event.target).value)">
          <option value="all" [selected]="status() === 'all'">{{ 'adminCatalog.products.allStatuses' | translate }}</option>
          <option value="active" [selected]="status() === 'active'">{{ 'admin.common.active' | translate }}</option>
          <option value="hidden" [selected]="status() === 'hidden'">{{ 'admin.common.inactive' | translate }}</option>
        </select>
      </div>
    </form>

    <div role="status" aria-live="polite" class="mb-3 empty:hidden">
      @if (message(); as m) {
        <div class="adm-alert" [class.adm-alert-success]="m.ok" [class.adm-alert-danger]="!m.ok">{{ m.text }}</div>
      }
    </div>

    <div class="overflow-x-auto rounded-card border border-line bg-surface">
      @if (state() === 'loading' && !rows().length) {
        <div class="space-y-3 p-4" aria-hidden="true">
          @for (i of [0, 1, 2, 3]; track i) {
            <div class="adm-skeleton h-12"></div>
          }
        </div>
        <span class="sr-only">{{ 'admin.common.loading' | translate }}</span>
      } @else if (state() === 'error') {
        <div class="flex flex-wrap items-center gap-3 p-4">
          <p class="text-sm text-danger">{{ 'admin.errors.' + loadError() | translate }}</p>
          <button type="button" class="adm-btn adm-btn-sm" (click)="load()">{{ 'admin.common.retry' | translate }}</button>
        </div>
      } @else if (!rows().length) {
        <p class="px-4 py-10 text-center text-sm text-muted">
          {{ (hasFilters() ? 'adminCatalog.products.noMatch' : 'adminCatalog.products.empty') | translate }}
        </p>
      } @else {
        <table class="adm-table" [attr.aria-busy]="state() === 'loading'">
          <thead>
            <tr>
              <th scope="col"><span class="sr-only">{{ 'adminCatalog.products.photo' | translate }}</span></th>
              <th scope="col">{{ 'adminCatalog.products.name' | translate }}</th>
              <th scope="col" class="text-right">{{ 'adminCatalog.products.price' | translate }}</th>
              <th scope="col" class="text-right">{{ 'adminCatalog.products.stock' | translate }}</th>
              <th scope="col">{{ 'adminCatalog.products.visible' | translate }}</th>
              <th scope="col" class="text-right">{{ 'admin.common.actions' | translate }}</th>
            </tr>
          </thead>
          <tbody>
            @for (p of rows(); track p.id) {
              <tr>
                <td class="w-14">
                  @if (p.thumbnail) {
                    <img [src]="p.thumbnail" alt="" width="40" height="40" loading="lazy" class="size-10 rounded-btn border border-line bg-canvas object-cover" />
                  } @else {
                    <span class="grid size-10 place-items-center rounded-btn border border-line bg-canvas text-muted"><svg lucideImage [size]="16"></svg></span>
                  }
                </td>
                <td class="min-w-40">
                  <a [routerLink]="['/admin/products', p.id]" class="font-semibold text-ink hover:text-primary">{{ p.name | localize }}</a>
                  <span class="block text-xs text-muted">{{ categoryName(p.categoryId) }}</span>
                </td>
                <td class="text-right tabular-nums">{{ p.price | money }}</td>
                <td class="text-right tabular-nums">
                  @if (p.stockUnit === 'piece') {
                    <span class="block">{{ p.stock }}</span>
                  } @else {
                    @let amt = amount(p);
                    <span class="block whitespace-nowrap">{{ 'adminCatalog.units.' + amt.key | translate: { n: amt.text } }}</span>
                  }
                  @if (p.outOfStock) {
                    <span class="adm-badge adm-badge-danger">{{ 'adminCatalog.products.outOfStock' | translate }}</span>
                  } @else if (p.lowStock) {
                    <span class="adm-badge adm-badge-warning">{{ 'adminCatalog.products.lowStock' | translate }}</span>
                  }
                </td>
                <td>
                  <label class="adm-check">
                    <input type="checkbox" [checked]="p.isActive" [disabled]="busyId() === p.id" (change)="toggleActive(p, $any($event.target).checked)"
                           [attr.aria-label]="'adminCatalog.products.toggleActive' | translate: { name: (p.name | localize) }" />
                    <span>{{ (p.isActive ? 'admin.common.active' : 'admin.common.inactive') | translate }}</span>
                  </label>
                </td>
                <td class="text-right">
                  <div class="inline-flex gap-2">
                    <a [routerLink]="['/admin/products', p.id]" class="adm-btn adm-btn-sm" [attr.aria-label]="'adminCatalog.products.editNamed' | translate: { name: (p.name | localize) }">
                      <svg lucidePencil [size]="14"></svg><span class="hidden sm:inline">{{ 'admin.common.edit' | translate }}</span>
                    </a>
                    <button type="button" class="adm-btn adm-btn-sm adm-btn-danger" [disabled]="busyId() === p.id" (click)="remove(p)"
                            [attr.aria-label]="'adminCatalog.products.deleteNamed' | translate: { name: (p.name | localize) }">
                      <svg lucideTrash2 [size]="14"></svg><span class="hidden sm:inline">{{ 'admin.common.delete' | translate }}</span>
                    </button>
                  </div>
                </td>
              </tr>
            }
          </tbody>
        </table>
      }
    </div>

    @if (pages() > 1) {
      <nav class="mt-4 flex items-center justify-center gap-3 text-sm" [attr.aria-label]="'adminCatalog.products.pagination' | translate">
        <button type="button" class="adm-btn adm-btn-sm" [disabled]="page() === 0 || state() === 'loading'" (click)="goTo(page() - 1)">{{ 'admin.common.previous' | translate }}</button>
        <span class="tabular-nums text-muted">{{ 'admin.common.pageOf' | translate: { page: page() + 1, pages: pages() } }}</span>
        <button type="button" class="adm-btn adm-btn-sm" [disabled]="page() + 1 >= pages() || state() === 'loading'" (click)="goTo(page() + 1)">{{ 'admin.common.next' | translate }}</button>
      </nav>
    }
  `,
})
export class AdminProductsPage {
  protected readonly ctx = inject(AdminContext);
  private readonly catalog = inject(AdminCatalogService);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);

  protected readonly categories = signal<AdminCategory[]>([]);
  protected readonly rows = signal<AdminProductRow[]>([]);
  protected readonly total = signal(0);
  protected readonly page = signal(0);
  protected readonly searchInput = signal('');
  private readonly search = signal('');
  protected readonly categoryId = signal<string | null>(null);
  protected readonly status = signal<StatusFilter>('all');
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly loadError = signal('UNKNOWN');
  protected readonly busyId = signal<string | null>(null);
  protected readonly message = signal<{ ok: boolean; text: string } | null>(null);
  protected readonly pages = computed(() => Math.ceil(this.total() / PRODUCTS_PAGE_SIZE));
  protected readonly hasFilters = computed(() => !!this.search().trim() || !!this.categoryId() || this.status() !== 'all');

  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private loadSeq = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      if (this.searchTimer) clearTimeout(this.searchTimer);
    });
    if (isPlatformBrowser(inject(PLATFORM_ID))) {
      void this.load();
      void this.catalog.categories().then((r) => r.ok && this.categories.set(r.data));
    }
  }

  async load(): Promise<void> {
    const seq = ++this.loadSeq;
    this.state.set('loading');
    const r = await this.catalog.products({ search: this.search(), categoryId: this.categoryId(), status: this.status(), page: this.page() });
    if (seq !== this.loadSeq) return;
    if (!r.ok) {
      this.loadError.set(r.error);
      this.state.set('error');
      return;
    }
    // A delete can leave the last page empty — step back one page.
    if (!r.data.rows.length && this.page() > 0 && r.data.total > 0) {
      this.page.set(Math.max(0, Math.ceil(r.data.total / PRODUCTS_PAGE_SIZE) - 1));
      return this.load();
    }
    this.rows.set(r.data.rows);
    this.total.set(r.data.total);
    this.state.set('ready');
  }

  protected onSearchInput(v: string): void {
    this.searchInput.set(v);
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.applySearch(), 350);
  }

  protected applySearch(): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = null;
    if (this.searchInput() === this.search()) return;
    this.search.set(this.searchInput());
    this.page.set(0);
    void this.load();
  }

  protected setCategory(id: string): void {
    this.categoryId.set(id || null);
    this.page.set(0);
    void this.load();
  }

  protected setStatus(s: string): void {
    this.status.set(s === 'active' || s === 'hidden' ? s : 'all');
    this.page.set(0);
    void this.load();
  }

  protected goTo(page: number): void {
    this.page.set(Math.max(0, page));
    void this.load();
  }

  /** Loose stock as "12.5 kg" / "750 ml" parts for the units.* text. */
  protected amount(p: AdminProductRow): { key: string; text: string } {
    const a = stockAmount(p.stock, p.stockUnit);
    return { key: a.key, text: formatQty(a.value, this.language.current()) };
  }

  protected categoryName(id: string | null): string {
    if (!id) return '';
    const c = this.categories().find((x) => x.id === id);
    return c ? this.language.text(c.name) : '';
  }

  protected async toggleActive(p: AdminProductRow, active: boolean): Promise<void> {
    this.busyId.set(p.id);
    this.message.set(null);
    const r = await this.catalog.setProductActive(p.id, active);
    this.busyId.set(null);
    if (r.ok) {
      this.rows.update((rows) => rows.map((x) => (x.id === p.id ? { ...x, isActive: active } : x)));
      const key = active ? 'adminCatalog.products.shown' : 'adminCatalog.products.hidden';
      this.message.set({ ok: true, text: this.translate.instant(key, { name: this.language.text(p.name) }) });
    } else {
      // Re-render the row so the checkbox goes back to the saved value.
      this.rows.update((rows) => rows.map((x) => (x.id === p.id ? { ...x } : x)));
      this.message.set({ ok: false, text: this.translate.instant('admin.errors.' + r.error) });
    }
  }

  protected async remove(p: AdminProductRow): Promise<void> {
    const name = this.language.text(p.name);
    if (!confirm(this.translate.instant('adminCatalog.products.confirmDelete', { name }))) return;
    this.busyId.set(p.id);
    this.message.set(null);
    const r = await this.catalog.deleteProduct(p.id);
    this.busyId.set(null);
    if (!r.ok) {
      this.message.set({ ok: false, text: this.translate.instant('admin.errors.' + r.error) });
      return;
    }
    this.message.set({ ok: true, text: this.translate.instant('adminCatalog.products.deleted', { name }) });
    void this.ctx.refreshPlan();
    await this.load();
  }
}
