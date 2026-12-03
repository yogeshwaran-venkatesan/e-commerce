import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, effect, inject, input, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import type { ProductSummary } from '../../core/models/catalog';
import { CatalogStore } from '../../core/stores/catalog.store';
import { ProductImageComponent } from '../../shared/components/product-image.component';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

let nextId = 0;

/**
 * Live search suggestions for any skin's search box (WAI-ARIA combobox pattern).
 * Put it inside the skin's `<form role="search" class="relative">` next to the input and
 * pass the input element: `<app-search-suggest [input]="q" />`. The skin keeps its own
 * look and its own submit handler ("See all results" submits the form).
 *
 * Typing 2+ characters shows up to 6 products (photo, name, price) after a short pause.
 * Up/Down move, Enter opens the highlighted product (or submits when none), Esc closes.
 */
@Component({
  selector: 'app-search-suggest',
  imports: [TranslatePipe, LocalizePipe, MoneyPipe, ProductImageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `
    @if (open()) {
      <div
        class="absolute top-full z-50 mt-2 overflow-hidden rounded-card border border-line bg-surface text-left text-ink shadow-xl shadow-ink/10 [animation:angadi-fade-in_.15s_ease-out]"
        [class]="panelClass()"
      >
        @if (!items().length) {
          <p class="px-4 py-3 text-sm text-muted" role="status">
            {{ (loading() ? 'storefront.search.searching' : 'storefront.search.noSuggestions') | translate: { term: term().trim() } }}
          </p>
        }
        <ul [id]="listId" role="listbox" [attr.aria-label]="'storefront.search.suggestions' | translate" class="max-h-[60vh] overflow-y-auto">
          @for (p of items(); track p.id; let i = $index) {
            <li
              [id]="listId + '-' + i"
              role="option"
              [attr.aria-selected]="i === active()"
              class="flex cursor-pointer items-center gap-3 px-3 py-2 transition-colors"
              [class.bg-canvas]="i === active()"
              (mousedown)="$event.preventDefault()"
              (mouseenter)="active.set(i)"
              (click)="pick(p)"
            >
              <div class="size-12 shrink-0 overflow-hidden rounded-btn bg-canvas">
                <app-product-image [src]="p.image?.url" alt="" sizes="48px" />
              </div>
              <span class="min-w-0 flex-1 truncate text-sm">{{ p.name | localize }}</span>
              <span class="shrink-0 text-sm font-semibold tabular-nums">{{ (p.defaultVariant?.price ?? p.price) | money }}</span>
            </li>
          }
        </ul>
        @if (items().length) {
          <button
            type="submit"
            class="block w-full border-t border-line px-4 py-2.5 text-left text-sm font-semibold text-accent transition-colors hover:bg-canvas"
            (mousedown)="$event.preventDefault()"
          >
            {{ 'storefront.search.seeAll' | translate: { term: term().trim() } }}
          </button>
        }
      </div>
    }
  `,
})
export class SearchSuggestComponent {
  /** The search `<input>` this panel belongs to. */
  readonly input = input.required<HTMLInputElement>();
  /** Horizontal placement of the panel inside the form (e.g. `inset-x-0`, `inset-x-4`). */
  readonly panelClass = input('inset-x-0');

  private readonly catalog = inject(CatalogStore);
  private readonly router = inject(Router);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly listId = `search-suggest-${++nextId}`;
  protected readonly term = signal('');
  protected readonly items = signal<ProductSummary[]>([]);
  protected readonly loading = signal(false);
  protected readonly active = signal(-1);
  private readonly focused = signal(false);
  protected readonly open = computed(() => this.focused() && this.term().trim().length >= 2);
  private timer: ReturnType<typeof setTimeout> | undefined;
  private seq = 0;

  constructor() {
    effect((onCleanup) => {
      const el = this.input();
      if (!this.isBrowser) return;
      el.setAttribute('role', 'combobox');
      el.setAttribute('aria-autocomplete', 'list');
      el.setAttribute('aria-controls', this.listId);
      el.setAttribute('autocomplete', 'off');
      const onInput = () => this.query(el.value);
      const onFocus = () => {
        this.focused.set(true);
        if (el.value !== this.term()) this.query(el.value);
      };
      const onBlur = () => this.focused.set(false);
      const onKey = (e: KeyboardEvent) => this.key(e);
      const onSubmit = () => {
        this.focused.set(false);
        el.blur();
      };
      el.addEventListener('input', onInput);
      el.addEventListener('focus', onFocus);
      el.addEventListener('blur', onBlur);
      el.addEventListener('keydown', onKey);
      el.form?.addEventListener('submit', onSubmit);
      onCleanup(() => {
        clearTimeout(this.timer);
        el.removeEventListener('input', onInput);
        el.removeEventListener('focus', onFocus);
        el.removeEventListener('blur', onBlur);
        el.removeEventListener('keydown', onKey);
        el.form?.removeEventListener('submit', onSubmit);
      });
    });

    effect(() => {
      const el = this.input();
      if (!this.isBrowser) return;
      el.setAttribute('aria-expanded', String(this.open()));
      const i = this.active();
      if (this.open() && i >= 0) el.setAttribute('aria-activedescendant', `${this.listId}-${i}`);
      else el.removeAttribute('aria-activedescendant');
    });
  }

  protected pick(p: ProductSummary): void {
    this.focused.set(false);
    this.input().blur();
    void this.router.navigate(['/products', p.slug]);
  }

  private query(value: string): void {
    this.term.set(value);
    this.active.set(-1);
    clearTimeout(this.timer);
    const id = ++this.seq;
    if (value.trim().length < 2) {
      this.items.set([]);
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    this.timer = setTimeout(async () => {
      const found = await this.catalog.suggest(value);
      if (id !== this.seq) return; // a newer keystroke won
      this.items.set(found);
      this.loading.set(false);
    }, 220);
  }

  private key(e: KeyboardEvent): void {
    const n = this.items().length;
    if (e.key === 'Escape' && this.open()) {
      e.preventDefault();
      this.focused.set(false);
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!this.focused()) this.focused.set(true);
      if (!n) return;
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      this.active.update((a) => (a + step + n) % n);
      return;
    }
    if (e.key === 'Enter' && this.open() && this.active() >= 0 && this.active() < n) {
      e.preventDefault();
      this.pick(this.items()[this.active()]);
    }
  }
}
