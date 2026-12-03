import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideChevronRight } from '@lucide/angular';
import { CatalogStore } from '../../core/stores/catalog.store';
import { LocalizePipe } from '../../shared/pipes/localize.pipe';

/**
 * Layout A "Category tree" sidebar (prototype A, home): white bordered panel with a
 * chevron per category. Parents expand/collapse their sub-categories (button with
 * aria-expanded); the label itself links to the category's product list.
 */
@Component({
  selector: 'app-a-category-tree',
  imports: [RouterLink, TranslatePipe, LocalizePipe, LucideChevronRight],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="h-full rounded-card border border-line bg-surface p-3" [attr.aria-label]="'skinA.categoryTree' | translate">
      <h2 class="px-2 pb-2 pt-1 font-heading text-sm font-bold text-ink">{{ 'skinA.categoryTree' | translate }}</h2>
      <ul class="space-y-0.5 text-sm">
        @for (node of catalog.categoryTree(); track node.id) {
          <li>
            <div class="flex items-center">
              @if (node.children.length) {
                <button
                  type="button"
                  class="grid size-7 shrink-0 place-items-center rounded text-muted transition-colors hover:bg-canvas hover:text-ink"
                  [attr.aria-expanded]="isOpen(node.id)"
                  [attr.aria-controls]="'a-tree-' + node.id"
                  [attr.aria-label]="'skinA.toggleCategory' | translate: { name: (node.name | localize) }"
                  (click)="toggle(node.id)"
                >
                  <svg lucideChevronRight [size]="14" class="transition-transform duration-200" [class.rotate-90]="isOpen(node.id)"></svg>
                </button>
              } @else {
                <span class="grid size-7 shrink-0 place-items-center text-line" aria-hidden="true"><svg lucideChevronRight [size]="14"></svg></span>
              }
              <a
                routerLink="/products"
                [queryParams]="{ category: node.slug }"
                class="min-w-0 flex-1 truncate rounded px-1.5 py-1.5 transition-colors hover:bg-canvas"
                [class]="catalog.query().category === node.slug ? 'font-semibold text-accent' : 'text-ink'"
              >
                {{ node.name | localize }}
              </a>
            </div>
            @if (node.children.length && isOpen(node.id)) {
              <ul [id]="'a-tree-' + node.id" class="mb-1 ml-7 border-l border-line pl-2 motion-safe:animate-[angadi-slide-down_.16s_ease-out]">
                @for (child of node.children; track child.id) {
                  <li>
                    <a
                      routerLink="/products"
                      [queryParams]="{ category: child.slug }"
                      class="block truncate rounded px-2 py-1.5 transition-colors hover:bg-canvas"
                      [class]="catalog.query().category === child.slug ? 'font-semibold text-accent' : 'text-muted hover:text-ink'"
                    >
                      {{ child.name | localize }}
                    </a>
                  </li>
                }
              </ul>
            }
          </li>
        }
      </ul>
    </nav>
  `,
})
export class ACategoryTreeComponent {
  protected readonly catalog = inject(CatalogStore);
  /** Explicit open/closed choices; otherwise the branch holding the active category is open. */
  private readonly overrides = signal<ReadonlyMap<string, boolean>>(new Map());
  private readonly activeRoot = computed(() => this.catalog.activeCategory()?.parentId ?? null);

  protected isOpen(id: string): boolean {
    const o = this.overrides().get(id);
    return o ?? this.activeRoot() === id;
  }

  protected toggle(id: string): void {
    const open = this.isOpen(id);
    this.overrides.update((m) => new Map(m).set(id, !open));
  }
}
