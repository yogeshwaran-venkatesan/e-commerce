import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, PLATFORM_ID, computed, effect, inject, input, signal, untracked, viewChildren } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { LanguageService } from '../../core/i18n/language.service';
import { LucideSearch, LucideX } from '@lucide/angular';
import { CatalogStore } from '../../core/stores/catalog.store';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { BaseErrorComponent } from '../base/base-states.component';
import { SkinEmptyComponent } from '../shared/list-parts.component';
import { createFData, groupByCategory } from './f-data';
import { FQuickCardComponent } from './f-quick-card.component';

/**
 * Layout F product list — two-pane quick order (prototype F "Product List /
 * List-pane"): `grid-cols-[200px_1fr] gap-4`. Left: sticky category list with
 * scroll-spy (IntersectionObserver) that smooth-scrolls to a section; right: the
 * whole menu grouped by category as horizontal quick-add cards. Mobile: the
 * categories become a sticky horizontal pill bar. Also rendered (dimmed, inert)
 * behind the modifier drawer on the detail route.
 */
@Component({
  selector: 'app-f-list',
  imports: [TranslatePipe, LocalizePipe, FQuickCardComponent, BaseErrorComponent, SkinEmptyComponent, LucideSearch, LucideX],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-6xl px-4 py-6 transition-[opacity,filter] duration-300 sm:px-6" [class]="dimmed() ? 'pointer-events-none select-none opacity-40 blur-[1px]' : ''" [attr.inert]="dimmed() ? '' : null">
      <div class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 class="font-heading text-2xl font-bold tracking-tight text-ink sm:text-3xl">{{ 'skinF.list.title' | translate }}</h1>
          @if (catalog.page(); as page) {
            <p class="mt-0.5 text-sm text-muted">{{ 'storefront.list.count' | translate: { count: page.total } }}</p>
          }
        </div>
        <form role="search" class="relative w-full sm:max-w-xs" (submit)="search($event, q.value)">
          <label for="f-search" class="sr-only">{{ 'storefront.search.label' | translate }}</label>
          <svg lucideSearch [size]="17" class="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted"></svg>
          <input
            #q
            id="f-search"
            type="search"
            enterkeyhint="search"
            maxlength="80"
            [value]="catalog.query().search"
            [placeholder]="'skinF.list.searchPlaceholder' | translate"
            class="h-11 w-full rounded-full border border-line bg-surface pl-11 pr-4 text-sm text-ink placeholder:text-muted focus:border-primary focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/15"
          />
        </form>
      </div>

      @if (catalog.query().search || catalog.query().category) {
        <div class="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span class="text-muted">{{ 'skinF.list.filtered' | translate }}</span>
          @if (catalog.query().search) {
            <span class="rounded-full bg-canvas px-3 py-1 font-medium text-ink ring-1 ring-line">“{{ catalog.query().search }}”</span>
          }
          @if (catalog.activeCategory(); as c) {
            <span class="rounded-full bg-canvas px-3 py-1 font-medium text-ink ring-1 ring-line">{{ c.name | localize }}</span>
          }
          <button type="button" class="inline-flex items-center gap-1 rounded-full px-2 py-1 font-semibold text-primary hover:underline" (click)="catalog.clearFilters()">
            <svg lucideX [size]="14"></svg>{{ 'skinF.list.showAll' | translate }}
          </button>
        </div>
      }

      @switch (catalog.listState()) {
        @case ('error') {
          <div class="mt-8"><app-base-error (retry)="catalog.retryList()" /></div>
        }
        @case ('ready') {
          @if (groups().length) {
            <div class="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-[200px_1fr]">
              <!-- Category scroll-spy -->
              <nav
                id="f-categories"
                class="no-scrollbar sticky top-16 z-20 -mx-4 flex min-w-0 gap-2 overflow-x-auto border-b border-line bg-surface/95 px-4 py-2.5 backdrop-blur lg:top-20 lg:mx-0 lg:block lg:max-h-[calc(100dvh-6rem)] lg:self-start lg:overflow-y-auto lg:rounded-card lg:border lg:p-2"
                [attr.aria-label]="'storefront.nav.categories' | translate"
              >
                <p class="hidden px-3 pb-1.5 pt-1 text-xs font-semibold uppercase tracking-wider text-muted lg:block">{{ 'storefront.nav.categories' | translate }}</p>
                @for (g of groups(); track g.key) {
                  <button
                    type="button"
                    class="flex shrink-0 items-center justify-between gap-2 whitespace-nowrap rounded-full px-3.5 py-2 text-left text-sm transition-colors lg:w-full lg:rounded-btn lg:whitespace-normal"
                    [class]="active() === g.key ? 'bg-primary font-semibold text-primary-contrast lg:bg-canvas lg:text-ink' : 'bg-canvas text-ink hover:bg-canvas/70 lg:bg-transparent lg:text-muted lg:hover:bg-canvas lg:hover:text-ink'"
                    [attr.aria-current]="active() === g.key ? 'true' : null"
                    (click)="scrollTo(g.key)"
                  >
                    <span>{{ g.label }}</span>
                    <span class="hidden text-xs tabular-nums opacity-70 lg:inline">{{ g.items.length }}</span>
                  </button>
                }
              </nav>

              <!-- Feed -->
              <div class="min-w-0 space-y-8">
                @for (g of groups(); track g.key; let gi = $index) {
                  <section #section [attr.data-key]="g.key" [id]="'f-cat-' + g.key" class="scroll-mt-32 lg:scroll-mt-24" [attr.aria-labelledby]="'f-h-' + g.key">
                    <h2 [id]="'f-h-' + g.key" class="mb-3 font-heading text-lg font-bold text-ink">{{ g.label }}</h2>
                    <ul class="grid grid-cols-1 gap-3 xl:grid-cols-2">
                      @for (p of g.items; track p.id; let i = $index) {
                        <li><app-f-quick-card [product]="p" [eta]="data.eta()" [priority]="gi === 0 && i < 2" /></li>
                      }
                    </ul>
                  </section>
                }
              </div>
            </div>
          } @else {
            <app-skin-empty />
          }
        }
        @default {
          <div class="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-[200px_1fr]" aria-hidden="true">
            <div class="skeleton hidden h-72 rounded-card lg:block"></div>
            <div class="space-y-3">
              @for (i of skeleton; track i) {
                <div class="skeleton h-28 rounded-card"></div>
              }
            </div>
          </div>
        }
      }
    </div>
  `,
})
export class FListComponent {
  /** True when shown behind the modifier drawer (detail route). */
  readonly dimmed = input(false);

  protected readonly catalog = inject(CatalogStore);
  protected readonly data = createFData();
  private readonly route = inject(ActivatedRoute);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly sections = viewChildren<ElementRef<HTMLElement>>('section');
  private readonly fragment = toSignal(this.route.fragment, { initialValue: null });

  protected readonly skeleton = [0, 1, 2, 3, 4];
  protected readonly groups = computed(() =>
    groupByCategory(this.catalog.products(), this.catalog.categories()).map((g) => ({
      key: g.category?.slug ?? 'other',
      label: g.category ? this.language.text(g.category.name) : this.otherLabel(),
      items: g.items,
    })),
  );
  private readonly spied = signal<string | null>(null);
  protected readonly active = computed(() => this.spied() ?? this.groups()[0]?.key ?? null);

  private observer: IntersectionObserver | null = null;
  private lastFragment: string | null = null;
  private readonly language = inject(LanguageService);
  private readonly translate = inject(TranslateService);

  constructor() {
    // Scroll-spy: the section nearest the top of the viewport is "active".
    effect(() => {
      const els = this.sections();
      if (!this.isBrowser || this.dimmed()) return;
      untracked(() => {
        this.observer?.disconnect();
        if (!('IntersectionObserver' in window)) return;
        this.observer = new IntersectionObserver(
          (entries) => {
            const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
            const key = visible[0]?.target.getAttribute('data-key');
            if (key) this.spied.set(key);
          },
          { rootMargin: '-140px 0px -60% 0px' },
        );
        els.forEach((el) => this.observer!.observe(el.nativeElement));
      });
    });
    // Deep links from the home bubbles: /products#f-cat-<slug>.
    effect(() => {
      const frag = this.fragment();
      const els = this.sections();
      if (!this.isBrowser || !frag || frag === this.lastFragment || !els.length) return;
      const key = frag.replace(/^f-cat-/, '');
      if (!frag.startsWith('f-cat-') || !this.groups().some((g) => g.key === key)) return;
      this.lastFragment = frag;
      setTimeout(() => this.scrollTo(key), 50);
    });
    inject(DestroyRef).onDestroy(() => this.observer?.disconnect());
  }

  protected scrollTo(key: string): void {
    this.spied.set(key);
    const el = document.getElementById('f-cat-' + key);
    if (!el) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }

  protected search(event: Event, term: string): void {
    event.preventDefault();
    void this.catalog.search(term);
  }

  private otherLabel(): string {
    this.language.current();
    return this.translate.instant('skinF.list.other');
  }
}
