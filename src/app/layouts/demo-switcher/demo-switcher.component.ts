import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideCheck, LucideHouse, LucideLayoutGrid, LucideLayoutTemplate, LucidePackageOpen, LucideX } from '@lucide/angular';
import { CatalogService } from '../../core/data/catalog.service';
import { ShopDirectoryService, type DirectoryShop } from '../../core/data/shop-directory.service';
import { LAYOUT_PRESET_IDS, PRESET_LETTER, type LayoutPreset } from '../../core/tenant/tenant-config';
import { TenantConfigService } from '../../core/tenant/tenant-config.service';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';

type DemoPage = 'home' | 'list' | 'detail';

/**
 * Floating "Demo Layout Switcher" for the sales showcase (ANGADI_DEMO_SWITCHER=true).
 *
 *  • Layouts: each preset lists the shops using it (its demo brand, plus any client
 *    shop on that preset); picking one jumps to that shop (owner decision
 *    2026-12-03), so every layout is shown with its own branding and catalog.
 *    Switching shop is a full page load (`?shop=<slug>`): the server re-resolves
 *    the shop and renders its theme, so there is no flash of the old brand.
 *  • Pages: Home / Product list / Product detail of the current shop in one click.
 *
 * It uses CSS tokens of whichever shop is active, so it blends into every brand.
 */
@Component({
  selector: 'app-demo-switcher',
  imports: [TranslatePipe, LocalizePipe, LucideLayoutTemplate, LucideX, LucideCheck, LucideHouse, LucideLayoutGrid, LucidePackageOpen],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'open.set(false)' },
  template: `
    <div class="fixed bottom-4 right-4 z-[60] flex flex-col items-end gap-3 print:hidden">
      @if (open()) {
        <section
          id="demo-switcher-panel"
          role="dialog"
          aria-labelledby="demo-switcher-title"
          class="flex max-h-[calc(100dvh-6rem)] w-[min(22rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-line bg-surface text-ink shadow-2xl"
        >
          <header class="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 id="demo-switcher-title" class="text-sm font-semibold">{{ 'demo.title' | translate }}</h2>
            <button type="button" class="grid size-8 place-items-center rounded-full text-muted hover:bg-canvas hover:text-ink" [attr.aria-label]="'demo.close' | translate" (click)="open.set(false)">
              <svg lucideX [size]="18"></svg>
            </button>
          </header>

          <div class="min-h-0 flex-1 overflow-y-auto px-4 pb-2 pt-3">
            <p class="text-xs font-semibold uppercase tracking-wider text-muted">{{ 'demo.layouts' | translate }}</p>
            @if (error()) {
              <p class="mt-2 text-sm text-danger">{{ 'demo.loadFailed' | translate }}</p>
            }
            <ul class="mt-2 grid gap-2">
              @for (row of rows(); track row.preset) {
                <li class="rounded-xl border border-line p-1.5">
                  <div class="flex items-center gap-2 px-1.5 py-1">
                    <span class="grid size-6 shrink-0 place-items-center rounded-md bg-primary text-[11px] font-bold text-primary-contrast">{{ row.letter }}</span>
                    <span class="text-xs font-semibold uppercase tracking-wide text-muted">{{ 'demo.preset.' + row.preset | translate }}</span>
                  </div>
                  @if (row.shops.length) {
                    <ul class="grid gap-0.5">
                      @for (s of row.shops; track s.slug) {
                        <li>
                          <a
                            [href]="'/?shop=' + s.slug"
                            class="flex items-center gap-2.5 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-canvas"
                            [class.bg-canvas]="s.slug === currentSlug()"
                            [attr.aria-current]="s.slug === currentSlug() ? 'page' : null"
                          >
                            <img [src]="s.logoUrl" alt="" width="24" height="24" class="size-6 shrink-0 rounded-md" />
                            <span class="min-w-0 flex-1 truncate text-sm font-medium">{{ s.name | localize }}</span>
                            @if (s.slug === currentSlug()) {
                              <svg lucideCheck [size]="16" class="shrink-0 text-primary"></svg>
                            }
                          </a>
                        </li>
                      }
                    </ul>
                  } @else {
                    <p class="px-1.5 pb-1 text-xs text-muted">{{ 'demo.noShop' | translate }}</p>
                  }
                </li>
              }
            </ul>
          </div>

          <div class="border-t border-line px-4 py-3">
            <p class="text-xs font-semibold uppercase tracking-wider text-muted">{{ 'demo.pages' | translate }}</p>
            <div class="mt-2 grid grid-cols-3 gap-2" role="group" [attr.aria-label]="'demo.pages' | translate">
              <button type="button" class="flex flex-col items-center gap-1 rounded-xl border border-line px-2 py-2 text-xs font-medium hover:border-primary" (click)="go('home')">
                <svg lucideHouse [size]="18"></svg>{{ 'demo.page.home' | translate }}
              </button>
              <button type="button" class="flex flex-col items-center gap-1 rounded-xl border border-line px-2 py-2 text-xs font-medium hover:border-primary" (click)="go('list')">
                <svg lucideLayoutGrid [size]="18"></svg>{{ 'demo.page.list' | translate }}
              </button>
              <button type="button" class="flex flex-col items-center gap-1 rounded-xl border border-line px-2 py-2 text-xs font-medium hover:border-primary disabled:opacity-40" [disabled]="busy()" (click)="go('detail')">
                <svg lucidePackageOpen [size]="18"></svg>{{ 'demo.page.detail' | translate }}
              </button>
            </div>
          </div>
        </section>
      }

      <button
        type="button"
        class="inline-flex h-12 items-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-surface shadow-xl ring-1 ring-surface/20 transition-transform hover:-translate-y-0.5"
        [attr.aria-expanded]="open()"
        aria-controls="demo-switcher-panel"
        (click)="toggle()"
      >
        <svg lucideLayoutTemplate [size]="18"></svg>
        {{ 'demo.open' | translate }}
        @if (currentLetter(); as l) {
          <span class="grid size-6 place-items-center rounded-full bg-surface text-xs font-bold text-ink">{{ l }}</span>
        }
      </button>
    </div>
  `,
})
export class DemoSwitcherComponent {
  private readonly directory = inject(ShopDirectoryService);
  private readonly catalog = inject(CatalogService);
  private readonly tenant = inject(TenantConfigService);
  private readonly router = inject(Router);

  protected readonly open = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal(false);
  private readonly shops = signal<DirectoryShop[]>([]);

  protected readonly currentSlug = computed(() => this.tenant.config()?.slug ?? null);
  protected readonly currentLetter = computed(() => {
    const p = this.tenant.preset();
    return p ? PRESET_LETTER[p] : null;
  });

  /** One row per preset in A–F order, listing every active shop that uses it. */
  protected readonly rows = computed(() =>
    [...LAYOUT_PRESET_IDS]
      .sort((a, b) => PRESET_LETTER[a].localeCompare(PRESET_LETTER[b]))
      .map((preset: LayoutPreset) => ({
        preset,
        letter: PRESET_LETTER[preset],
        shops: this.shops().filter((s) => s.preset === preset),
      })),
  );

  protected async toggle(): Promise<void> {
    this.open.update((o) => !o);
    if (this.open() && !this.shops().length) {
      try {
        this.shops.set(await this.directory.list());
        this.error.set(false);
      } catch {
        this.error.set(true);
      }
    }
  }

  protected async go(page: DemoPage): Promise<void> {
    if (page === 'home') {
      await this.router.navigateByUrl('/');
    } else if (page === 'list') {
      await this.router.navigateByUrl('/products');
    } else {
      this.busy.set(true);
      try {
        const first = (await this.catalog.listProducts({ featured: true, pageSize: 1, sort: 'popular' })).items[0] ??
          (await this.catalog.listProducts({ pageSize: 1 })).items[0];
        if (first) await this.router.navigate(['/products', first.slug]);
      } finally {
        this.busy.set(false);
      }
    }
    this.open.set(false);
  }
}
