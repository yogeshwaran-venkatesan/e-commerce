import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { LucideFolderTree, LucidePencil, LucidePlus, LucideTrash2, LucideX } from '@lucide/angular';
import type { LocalizedText } from '../../../core/config/shop-config.model';
import { LanguageService } from '../../../core/i18n/language.service';
import { LocalizePipe } from '../../../shared/pipes/localize.pipe';
import { AdminCatalogService, CATEGORY_SLUG_RE, type AdminCategory } from '../data/admin-catalog';
import { AdminPageHeader, LocalizedFields, cleanLocalized, slugify } from '../ui/admin-ui';

interface CategoryForm {
  id: string | null;
  name: LocalizedText | null;
  slug: string;
  slugTouched: boolean;
  parentId: string | null;
  sortOrder: string;
  isActive: boolean;
}

const emptyForm = (sortOrder = 0): CategoryForm => ({ id: null, name: null, slug: '', slugTouched: false, parentId: null, sortOrder: String(sortOrder), isActive: true });

/**
 * /admin/categories — the shop's categories as a tree (by sort order). Add / edit in a panel
 * above the list: name in three languages, slug (from the English name until edited), parent,
 * sort order, active. Deleting keeps the products (they become uncategorised).
 */
@Component({
  selector: 'app-categories-page',
  imports: [TranslatePipe, LocalizePipe, AdminPageHeader, LocalizedFields, LucideFolderTree, LucidePencil, LucidePlus, LucideTrash2, LucideX],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <adm-page-header [title]="'adminCatalog.categories.title' | translate" [subtitle]="'adminCatalog.categories.subtitle' | translate">
      @if (!form()) {
        <button type="button" class="adm-btn adm-btn-primary" (click)="startNew()"><svg lucidePlus [size]="16"></svg>{{ 'adminCatalog.categories.add' | translate }}</button>
      }
    </adm-page-header>

    <div role="status" aria-live="polite" class="mb-4 empty:hidden">
      @if (message(); as m) {
        <div class="adm-alert" [class.adm-alert-success]="m.ok" [class.adm-alert-danger]="!m.ok">{{ m.text }}</div>
      }
    </div>

    @if (form(); as f) {
      <form class="adm-card mb-5 grid gap-4" (submit)="$event.preventDefault(); save()" novalidate [attr.aria-label]="(f.id ? 'adminCatalog.categories.editTitle' : 'adminCatalog.categories.newTitle') | translate">
        <div class="flex items-center justify-between gap-3">
          <h2 class="font-heading text-lg font-semibold text-ink">{{ (f.id ? 'adminCatalog.categories.editTitle' : 'adminCatalog.categories.newTitle') | translate }}</h2>
          <button type="button" class="adm-btn adm-btn-sm" (click)="closeForm()" [attr.aria-label]="'admin.common.close' | translate"><svg lucideX [size]="14"></svg></button>
        </div>

        <adm-localized [label]="'adminCatalog.categories.name' | translate" [value]="f.name" (valueChange)="setName($event)" [required]="true" [maxLength]="80" [showErrors]="submitted()" />

        <div class="grid gap-4 sm:grid-cols-2">
          <div>
            <label class="adm-label" for="adm-cat-slug">{{ 'adminCatalog.categories.slug' | translate }}</label>
            <input id="adm-cat-slug" class="adm-field" maxlength="80" autocapitalize="off" spellcheck="false" [value]="f.slug"
                   [attr.aria-invalid]="submitted() && !!errors().slug" aria-describedby="adm-cat-slug-hint" (input)="setSlug($any($event.target).value)" />
            <p id="adm-cat-slug-hint" class="adm-hint">{{ 'adminCatalog.common.slugHint' | translate }}</p>
            @if (submitted() && errors().slug) {
              <p class="adm-error">{{ 'adminCatalog.common.slugInvalid' | translate }}</p>
            }
          </div>
          <div>
            <label class="adm-label" for="adm-cat-parent">{{ 'adminCatalog.categories.parent' | translate }}</label>
            <select id="adm-cat-parent" class="adm-field" (change)="patch({ parentId: $any($event.target).value || null })">
              <option value="" [selected]="!f.parentId">{{ 'adminCatalog.categories.noParent' | translate }}</option>
              @for (c of parentOptions(); track c.id) {
                <option [value]="c.id" [selected]="f.parentId === c.id">{{ c.name | localize }}</option>
              }
            </select>
          </div>
          <div>
            <label class="adm-label" for="adm-cat-sort">{{ 'adminCatalog.categories.sortOrder' | translate }}</label>
            <input id="adm-cat-sort" class="adm-field" type="number" inputmode="numeric" step="1" min="-100000" max="100000" [value]="f.sortOrder"
                   [attr.aria-invalid]="submitted() && !!errors().sortOrder" aria-describedby="adm-cat-sort-hint" (input)="patch({ sortOrder: $any($event.target).value })" />
            <p id="adm-cat-sort-hint" class="adm-hint">{{ 'adminCatalog.categories.sortHint' | translate }}</p>
            @if (submitted() && errors().sortOrder) {
              <p class="adm-error">{{ 'adminCatalog.categories.sortInvalid' | translate }}</p>
            }
          </div>
          <div class="flex items-end">
            <label class="adm-check">
              <input type="checkbox" [checked]="f.isActive" (change)="patch({ isActive: $any($event.target).checked })" />
              {{ 'adminCatalog.categories.activeLabel' | translate }}
            </label>
          </div>
        </div>

        <div class="flex flex-wrap gap-2">
          <button type="submit" class="adm-btn adm-btn-primary" [disabled]="saving()">{{ (saving() ? 'admin.common.saving' : 'admin.common.save') | translate }}</button>
          <button type="button" class="adm-btn" [disabled]="saving()" (click)="closeForm()">{{ 'admin.common.cancel' | translate }}</button>
        </div>
      </form>
    }

    <div class="overflow-x-auto rounded-card border border-line bg-surface">
      @if (state() === 'loading') {
        <div class="space-y-3 p-4" aria-hidden="true">
          @for (i of [0, 1, 2]; track i) {
            <div class="adm-skeleton h-10"></div>
          }
        </div>
        <span class="sr-only">{{ 'admin.common.loading' | translate }}</span>
      } @else if (state() === 'error') {
        <div class="flex flex-wrap items-center gap-3 p-4">
          <p class="text-sm text-danger">{{ 'admin.errors.' + loadError() | translate }}</p>
          <button type="button" class="adm-btn adm-btn-sm" (click)="load()">{{ 'admin.common.retry' | translate }}</button>
        </div>
      } @else if (!tree().length) {
        <div class="px-4 py-10 text-center text-sm text-muted">
          <svg lucideFolderTree [size]="28" class="mx-auto mb-2"></svg>
          <p>{{ 'adminCatalog.categories.empty' | translate }}</p>
        </div>
      } @else {
        <table class="adm-table">
          <thead>
            <tr>
              <th scope="col">{{ 'adminCatalog.categories.name' | translate }}</th>
              <th scope="col">{{ 'adminCatalog.categories.slug' | translate }}</th>
              <th scope="col" class="text-right">{{ 'adminCatalog.categories.sortOrder' | translate }}</th>
              <th scope="col">{{ 'adminCatalog.categories.status' | translate }}</th>
              <th scope="col" class="text-right">{{ 'admin.common.actions' | translate }}</th>
            </tr>
          </thead>
          <tbody>
            @for (row of tree(); track row.cat.id) {
              <tr>
                <td>
                  <span class="font-semibold text-ink" [style.padding-inline-start.rem]="row.depth * 1.25">
                    @if (row.depth) {
                      <span class="text-muted" aria-hidden="true">└ </span>
                    }
                    {{ row.cat.name | localize }}
                  </span>
                </td>
                <td class="text-muted">{{ row.cat.slug }}</td>
                <td class="text-right tabular-nums">{{ row.cat.sortOrder }}</td>
                <td>
                  <span [class]="row.cat.isActive ? 'adm-badge adm-badge-success' : 'adm-badge'">{{ (row.cat.isActive ? 'admin.common.active' : 'admin.common.inactive') | translate }}</span>
                </td>
                <td class="text-right">
                  <div class="inline-flex gap-2">
                    <button type="button" class="adm-btn adm-btn-sm" (click)="startEdit(row.cat)" [attr.aria-label]="'adminCatalog.categories.editNamed' | translate: { name: (row.cat.name | localize) }">
                      <svg lucidePencil [size]="14"></svg><span class="hidden sm:inline">{{ 'admin.common.edit' | translate }}</span>
                    </button>
                    <button type="button" class="adm-btn adm-btn-sm adm-btn-danger" [disabled]="busyId() === row.cat.id" (click)="remove(row.cat)"
                            [attr.aria-label]="'adminCatalog.categories.deleteNamed' | translate: { name: (row.cat.name | localize) }">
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
  `,
})
export class AdminCategoriesPage {
  private readonly catalog = inject(AdminCatalogService);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);

  protected readonly categories = signal<AdminCategory[]>([]);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly loadError = signal('UNKNOWN');
  protected readonly form = signal<CategoryForm | null>(null);
  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  protected readonly busyId = signal<string | null>(null);
  protected readonly message = signal<{ ok: boolean; text: string } | null>(null);

  /** Categories in tree order: each parent followed by its children (by sort order). */
  protected readonly tree = computed(() => {
    const all = this.categories();
    const ids = new Set(all.map((c) => c.id));
    const out: { cat: AdminCategory; depth: number }[] = [];
    const seen = new Set<string>();
    const walk = (parentId: string | null, depth: number) => {
      for (const c of all) {
        const p = c.parentId && ids.has(c.parentId) ? c.parentId : null;
        if (p !== parentId || seen.has(c.id)) continue;
        seen.add(c.id);
        out.push({ cat: c, depth });
        walk(c.id, depth + 1);
      }
    };
    walk(null, 0);
    for (const c of all) if (!seen.has(c.id)) out.push({ cat: c, depth: 0 }); // a cycle (should not happen)
    return out;
  });

  /** Possible parents: any category except the one being edited and its descendants. */
  protected readonly parentOptions = computed(() => {
    const id = this.form()?.id;
    if (!id) return this.categories();
    const excluded = new Set([id]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const c of this.categories()) {
        if (c.parentId && excluded.has(c.parentId) && !excluded.has(c.id)) {
          excluded.add(c.id);
          grew = true;
        }
      }
    }
    return this.categories().filter((c) => !excluded.has(c.id));
  });

  protected readonly errors = computed(() => {
    const f = this.form();
    if (!f) return {};
    const e: { name?: boolean; slug?: boolean; sortOrder?: boolean } = {};
    if (!cleanLocalized(f.name)) e.name = true;
    if (!CATEGORY_SLUG_RE.test(f.slug)) e.slug = true;
    if (!/^-?\d{1,6}$/.test(f.sortOrder.trim())) e.sortOrder = true;
    return e;
  });

  constructor() {
    if (isPlatformBrowser(inject(PLATFORM_ID))) void this.load();
  }

  async load(): Promise<void> {
    this.state.set('loading');
    const r = await this.catalog.categories();
    if (!r.ok) {
      this.loadError.set(r.error);
      this.state.set('error');
      return;
    }
    this.categories.set(r.data);
    this.state.set('ready');
  }

  protected startNew(): void {
    const next = this.categories().reduce((m, c) => Math.max(m, c.sortOrder), 0) + 10;
    this.form.set(emptyForm(this.categories().length ? next : 0));
    this.submitted.set(false);
    this.message.set(null);
  }

  protected startEdit(c: AdminCategory): void {
    this.form.set({ id: c.id, name: c.name, slug: c.slug, slugTouched: true, parentId: c.parentId, sortOrder: String(c.sortOrder), isActive: c.isActive });
    this.submitted.set(false);
    this.message.set(null);
  }

  protected closeForm(): void {
    this.form.set(null);
    this.submitted.set(false);
  }

  protected patch(p: Partial<CategoryForm>): void {
    this.form.update((f) => (f ? { ...f, ...p } : f));
  }

  protected setName(name: LocalizedText | null): void {
    this.form.update((f) => (f ? { ...f, name, slug: f.slugTouched ? f.slug : slugify(name?.en ?? '', 80) } : f));
  }

  protected setSlug(v: string): void {
    this.patch({ slug: v.trim().toLowerCase(), slugTouched: true });
  }

  protected async save(): Promise<void> {
    const f = this.form();
    if (!f || this.saving()) return;
    this.submitted.set(true);
    this.message.set(null);
    if (Object.keys(this.errors()).length) {
      this.message.set({ ok: false, text: this.translate.instant('admin.errors.INVALID_INPUT') });
      return;
    }
    this.saving.set(true);
    const r = await this.catalog.saveCategory({
      id: f.id,
      name: cleanLocalized(f.name)!,
      slug: f.slug,
      parentId: f.parentId,
      sortOrder: Number(f.sortOrder.trim()),
      isActive: f.isActive,
    });
    this.saving.set(false);
    if (!r.ok) {
      this.message.set({ ok: false, text: this.errorText(r.error) });
      return;
    }
    this.categories.update((list) => {
      const next = f.id ? list.map((c) => (c.id === r.data.id ? r.data : c)) : [...list, r.data];
      return next.sort((a, b) => a.sortOrder - b.sortOrder);
    });
    this.form.set(null);
    this.submitted.set(false);
    this.message.set({ ok: true, text: this.translate.instant('adminCatalog.categories.saved', { name: this.language.text(r.data.name) }) });
  }

  protected async remove(c: AdminCategory): Promise<void> {
    const name = this.language.text(c.name);
    if (!confirm(this.translate.instant('adminCatalog.categories.confirmDelete', { name }))) return;
    this.busyId.set(c.id);
    this.message.set(null);
    const r = await this.catalog.deleteCategory(c.id);
    this.busyId.set(null);
    if (!r.ok) {
      this.message.set({ ok: false, text: this.errorText(r.error) });
      return;
    }
    if (this.form()?.id === c.id) this.closeForm();
    // Children move to the top level (the database sets their parent to none).
    this.categories.update((list) => list.filter((x) => x.id !== c.id).map((x) => (x.parentId === c.id ? { ...x, parentId: null } : x)));
    this.message.set({ ok: true, text: this.translate.instant('adminCatalog.categories.deleted', { name }) });
  }

  private errorText(code: string): string {
    return this.translate.instant(code === 'SLUG_TAKEN' ? 'adminCatalog.errors.SLUG_TAKEN' : 'admin.errors.' + code);
  }
}
