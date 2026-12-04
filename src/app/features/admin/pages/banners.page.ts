import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import {
  LucideArrowDown,
  LucideArrowUp,
  LucideEye,
  LucideEyeOff,
  LucideImage,
  LucideImageUp,
  LucideLoaderCircle,
  LucidePencil,
  LucidePlus,
  LucideTrash2,
} from '@lucide/angular';
import type { LocalizedText } from '../../../core/config/shop-config.model';
import { LanguageService } from '../../../core/i18n/language.service';
import { AdminContext } from '../data/admin-context';
import {
  AdminMarketing,
  BANNER_LINK_RE,
  BANNER_PLACEMENTS,
  dateInputToIso,
  isoToDateInput,
  scheduleState,
  type Banner,
  type BannerPlacement,
} from '../data/admin-marketing';
import { AdminPageHeader, LocalizedFields, cleanLocalized } from '../ui/admin-ui';

interface BannerForm {
  placement: BannerPlacement;
  title: LocalizedText | null;
  subtitle: LocalizedText | null;
  imageUrl: string | null;
  linkUrl: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
}

type BannerStatus = 'active' | 'inactive' | 'scheduled' | 'expired';

/**
 * Route "/admin/banners" (owner only; ownerGuard + RLS banners_owner_write + owner-only Storage
 * uploads). Banners grouped by placement with thumbnails; create / edit (title + subtitle in
 * three languages, photo upload, link, placement, dates), reorder, switch on/off and delete.
 * Uploaded photos that are no longer used (replaced, deleted, or form cancelled) are removed
 * from Storage, because the shop's banner file quota is small.
 */
@Component({
  selector: 'app-banners-page',
  imports: [
    DatePipe,
    TranslatePipe,
    AdminPageHeader,
    LocalizedFields,
    LucideArrowDown,
    LucideArrowUp,
    LucideEye,
    LucideEyeOff,
    LucideImage,
    LucideImageUp,
    LucideLoaderCircle,
    LucidePencil,
    LucidePlus,
    LucideTrash2,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <adm-page-header [title]="'adminMarketing.banners.title' | translate" [subtitle]="'adminMarketing.banners.subtitle' | translate">
      @if (ctx.isOwner() && !form()) {
        <button type="button" class="adm-btn adm-btn-primary" (click)="openNew('hero')">
          <svg lucidePlus [size]="16"></svg>{{ 'adminMarketing.banners.new' | translate }}
        </button>
      }
    </adm-page-header>

    <div aria-live="polite">
      @if (notice(); as n) {
        <p class="adm-alert adm-alert-success mb-4" role="status">{{ n | translate }}</p>
      }
    </div>
    @if (actionError(); as e) {
      <p class="adm-alert adm-alert-danger mb-4" role="alert">{{ 'admin.errors.' + e | translate }}</p>
    }

    @if (form(); as f) {
      <form class="adm-card mb-6 grid gap-4" novalidate (submit)="save($event)">
        <h2 #formHeading tabindex="-1" class="font-heading text-lg font-bold text-ink outline-none">
          {{ (editing() ? 'adminMarketing.banners.editTitle' : 'adminMarketing.banners.newTitle') | translate }}
        </h2>

        <div>
          <label class="adm-label" for="bn-placement">{{ 'adminMarketing.banners.placement' | translate }}</label>
          <select id="bn-placement" class="adm-field sm:max-w-xs" [value]="f.placement" (change)="patch('placement', $any($event.target).value)" aria-describedby="bn-placement-hint">
            @for (p of placements; track p) {
              <option [value]="p" [selected]="p === f.placement">{{ 'adminMarketing.banners.placements.' + p | translate }}</option>
            }
          </select>
          <p id="bn-placement-hint" class="adm-hint">{{ 'adminMarketing.banners.placementHints.' + f.placement | translate }}</p>
        </div>

        <adm-localized [label]="'adminMarketing.banners.bannerTitle' | translate" [value]="f.title" (valueChange)="patch('title', $event)"
                       [required]="true" [showErrors]="submitted()" [maxLength]="120" />
        <adm-localized [label]="'adminMarketing.banners.bannerSubtitle' | translate" [value]="f.subtitle" (valueChange)="patch('subtitle', $event)" [maxLength]="200" />

        <fieldset>
          <legend class="adm-label">{{ 'adminMarketing.banners.image' | translate }}</legend>
          <div class="flex flex-wrap items-start gap-4">
            <div class="grid h-28 w-48 shrink-0 place-items-center overflow-hidden rounded-btn border border-line bg-canvas">
              @if (uploading()) {
                <svg lucideLoaderCircle [size]="24" class="animate-spin text-muted" role="status" [attr.aria-label]="'adminMarketing.banners.uploading' | translate"></svg>
              } @else if (f.imageUrl) {
                <img [src]="f.imageUrl" alt="" class="h-full w-full object-cover" />
              } @else {
                <svg lucideImage [size]="28" class="text-muted"></svg>
              }
            </div>
            <div class="grid gap-2">
              <label class="adm-btn adm-btn-sm w-fit cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-primary">
                <svg lucideImageUp [size]="14"></svg>
                {{ (f.imageUrl ? 'adminMarketing.banners.replaceImage' : 'adminMarketing.banners.uploadImage') | translate }}
                <input type="file" class="sr-only" accept="image/jpeg,image/png,image/webp,image/avif" [disabled]="uploading()"
                       (change)="onFile($any($event.target))" aria-describedby="bn-image-hint" />
              </label>
              @if (f.imageUrl) {
                <button type="button" class="adm-btn adm-btn-sm adm-btn-danger w-fit" [disabled]="uploading()" (click)="patch('imageUrl', null)">
                  <svg lucideTrash2 [size]="14"></svg>{{ 'adminMarketing.banners.removeImage' | translate }}
                </button>
              }
              <p id="bn-image-hint" class="adm-hint max-w-sm">{{ 'adminMarketing.banners.imageHint' | translate }}</p>
            </div>
          </div>
          @if (uploadError(); as e) {
            <p class="adm-error" role="alert">{{ 'admin.errors.' + e | translate }}</p>
          }
        </fieldset>

        <div>
          <label class="adm-label" for="bn-link">{{ 'adminMarketing.banners.link' | translate }}</label>
          <input id="bn-link" class="adm-field" maxlength="500" autocomplete="off" spellcheck="false" [value]="f.linkUrl"
                 (input)="patch('linkUrl', $any($event.target).value)" [attr.aria-invalid]="linkInvalid()" aria-describedby="bn-link-hint" />
          <p id="bn-link-hint" class="adm-hint">{{ 'adminMarketing.banners.linkHint' | translate }}</p>
          @if (linkInvalid()) { <p class="adm-error">{{ 'adminMarketing.banners.linkInvalid' | translate }}</p> }
        </div>

        <div class="grid gap-4 sm:grid-cols-2">
          <div>
            <label class="adm-label" for="bn-start">{{ 'adminMarketing.common.startDate' | translate }}</label>
            <input id="bn-start" type="date" class="adm-field" [value]="f.startDate" (input)="patch('startDate', $any($event.target).value)" aria-describedby="bn-dates-hint" />
          </div>
          <div>
            <label class="adm-label" for="bn-end">{{ 'adminMarketing.common.endDate' | translate }}</label>
            <input id="bn-end" type="date" class="adm-field" [value]="f.endDate" (input)="patch('endDate', $any($event.target).value)"
                   [attr.aria-invalid]="!!datesError()" aria-describedby="bn-dates-hint" />
            @if (datesError(); as e) { <p class="adm-error">{{ 'adminMarketing.common.errors.' + e | translate }}</p> }
          </div>
          <p id="bn-dates-hint" class="adm-hint -mt-2 sm:col-span-2">{{ 'adminMarketing.common.datesHint' | translate }}</p>
        </div>

        <label class="adm-check">
          <input type="checkbox" [checked]="f.isActive" (change)="patch('isActive', $any($event.target).checked)" />
          {{ 'adminMarketing.banners.isActive' | translate }}
        </label>

        @if (formError(); as e) {
          <p class="adm-alert adm-alert-danger" role="alert">{{ 'admin.errors.' + e | translate }}</p>
        }

        <div class="flex flex-wrap gap-2">
          <button type="submit" class="adm-btn adm-btn-primary" [disabled]="saving() || uploading()">
            @if (saving()) { <svg lucideLoaderCircle [size]="16" class="animate-spin"></svg>{{ 'admin.common.saving' | translate }} } @else { {{ 'admin.common.save' | translate }} }
          </button>
          <button type="button" class="adm-btn" (click)="cancel()" [disabled]="saving()">{{ 'admin.common.cancel' | translate }}</button>
        </div>
      </form>
    }

    @switch (state()) {
      @case ('loading') {
        <div class="grid gap-2" role="status" [attr.aria-label]="'admin.common.loading' | translate">
          @for (i of [0, 1, 2]; track i) { <div class="adm-skeleton h-20"></div> }
        </div>
      }
      @case ('error') {
        <div class="adm-alert adm-alert-danger" role="alert">
          <p class="flex-1">{{ 'admin.errors.' + loadError() | translate }}</p>
          <button type="button" class="adm-btn adm-btn-sm" (click)="load()">{{ 'admin.common.retry' | translate }}</button>
        </div>
      }
      @default {
        <div class="grid gap-6">
          @for (g of groups(); track g.placement) {
            <section class="adm-card" [attr.aria-labelledby]="'bn-group-' + g.placement">
              <div class="mb-3 flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 [id]="'bn-group-' + g.placement" class="font-heading text-base font-bold text-ink">{{ 'adminMarketing.banners.placements.' + g.placement | translate }}</h2>
                  <p class="text-xs text-muted">{{ 'adminMarketing.banners.placementHints.' + g.placement | translate }}</p>
                </div>
                @if (ctx.isOwner() && !form()) {
                  <button type="button" class="adm-btn adm-btn-sm" (click)="openNew(g.placement)"
                          [attr.aria-label]="'adminMarketing.banners.addTo' | translate: { placement: ('adminMarketing.banners.placements.' + g.placement | translate) }">
                    <svg lucidePlus [size]="14"></svg>{{ 'admin.common.add' | translate }}
                  </button>
                }
              </div>
              @if (!g.items.length) {
                <p class="text-sm text-muted">{{ 'adminMarketing.banners.emptyGroup' | translate }}</p>
              } @else {
                <ul class="grid gap-3">
                  @for (b of g.items; track b.id; let first = $first; let last = $last) {
                    <li class="flex flex-wrap items-center gap-3 rounded-btn border border-line p-2 sm:flex-nowrap">
                      <div class="grid h-16 w-28 shrink-0 place-items-center overflow-hidden rounded-btn bg-canvas">
                        @if (b.imageUrl) {
                          <img [src]="b.imageUrl" alt="" loading="lazy" class="h-full w-full object-cover" />
                        } @else {
                          <svg lucideImage [size]="22" class="text-muted"></svg>
                        }
                      </div>
                      <div class="min-w-0 flex-1">
                        <p class="truncate font-semibold text-ink">{{ lang.text(b.title) }}</p>
                        @if (b.subtitle) { <p class="truncate text-xs text-muted">{{ lang.text(b.subtitle) }}</p> }
                        <p class="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                          <span [class]="statusClass(status(b))">{{ 'adminMarketing.banners.status.' + status(b) | translate }}</span>
                          @if (b.startsAt && b.endsAt) {
                            {{ 'adminMarketing.common.fromTo' | translate: { from: (b.startsAt | date: 'mediumDate'), to: (lastDay(b.endsAt) | date: 'mediumDate') } }}
                          } @else if (b.startsAt) {
                            {{ 'adminMarketing.common.from' | translate: { from: (b.startsAt | date: 'mediumDate') } }}
                          } @else if (b.endsAt) {
                            {{ 'adminMarketing.common.until' | translate: { to: (lastDay(b.endsAt) | date: 'mediumDate') } }}
                          }
                          @if (b.linkUrl) { <span class="max-w-48 truncate font-mono">{{ b.linkUrl }}</span> }
                        </p>
                      </div>
                      @if (ctx.isOwner()) {
                        @if (confirmingId() === b.id) {
                          <div class="flex flex-wrap items-center gap-2" role="group" [attr.aria-label]="'admin.common.confirmDelete' | translate">
                            <span class="text-xs text-danger">{{ 'admin.common.confirmDelete' | translate }}</span>
                            <button type="button" class="adm-btn adm-btn-sm adm-btn-danger" [disabled]="busy()" (click)="remove(b)">{{ 'admin.common.delete' | translate }}</button>
                            <button type="button" class="adm-btn adm-btn-sm" (click)="confirmingId.set(null)">{{ 'admin.common.cancel' | translate }}</button>
                          </div>
                        } @else {
                          <div class="flex flex-wrap gap-1">
                            <button type="button" class="adm-btn adm-btn-sm" [disabled]="first || busy()" (click)="move(g.items, $index, -1)"
                                    [attr.aria-label]="'adminMarketing.banners.moveUp' | translate: { title: lang.text(b.title) }">
                              <svg lucideArrowUp [size]="14"></svg>
                            </button>
                            <button type="button" class="adm-btn adm-btn-sm" [disabled]="last || busy()" (click)="move(g.items, $index, 1)"
                                    [attr.aria-label]="'adminMarketing.banners.moveDown' | translate: { title: lang.text(b.title) }">
                              <svg lucideArrowDown [size]="14"></svg>
                            </button>
                            <button type="button" class="adm-btn adm-btn-sm" [disabled]="busy()" (click)="toggleActive(b)"
                                    [attr.aria-label]="(b.isActive ? 'adminMarketing.banners.deactivate' : 'adminMarketing.banners.activate') | translate: { title: lang.text(b.title) }">
                              @if (b.isActive) { <svg lucideEyeOff [size]="14"></svg> } @else { <svg lucideEye [size]="14"></svg> }
                            </button>
                            <button type="button" class="adm-btn adm-btn-sm" [disabled]="!!form()" (click)="openEdit(b)"
                                    [attr.aria-label]="'adminMarketing.banners.editNamed' | translate: { title: lang.text(b.title) }">
                              <svg lucidePencil [size]="14"></svg>
                            </button>
                            <button type="button" class="adm-btn adm-btn-sm adm-btn-danger" [disabled]="busy()" (click)="confirmingId.set(b.id)"
                                    [attr.aria-label]="'adminMarketing.banners.deleteNamed' | translate: { title: lang.text(b.title) }">
                              <svg lucideTrash2 [size]="14"></svg>
                            </button>
                          </div>
                        }
                      }
                    </li>
                  }
                </ul>
              }
            </section>
          }
        </div>
      }
    }
  `,
})
export class AdminBannersPage {
  protected readonly ctx = inject(AdminContext);
  protected readonly lang = inject(LanguageService);
  private readonly api = inject(AdminMarketing);
  private readonly injector = inject(Injector);
  private readonly formHeading = viewChild<ElementRef<HTMLElement>>('formHeading');
  protected readonly placements = BANNER_PLACEMENTS;

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly loadError = signal('UNKNOWN');
  protected readonly banners = signal<Banner[]>([]);
  protected readonly groups = computed(() =>
    BANNER_PLACEMENTS.map((placement) => ({
      placement,
      items: this.banners()
        .filter((b) => b.placement === placement)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    })),
  );

  protected readonly form = signal<BannerForm | null>(null);
  /** The banner being edited (null: a new banner). */
  protected readonly editing = signal<Banner | null>(null);
  /** Files uploaded while this form is open; the ones not saved are deleted again. */
  private uploads: string[] = [];
  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  protected readonly uploading = signal(false);
  protected readonly uploadError = signal<string | null>(null);
  protected readonly formError = signal<string | null>(null);
  protected readonly linkInvalid = computed(() => {
    const link = this.form()?.linkUrl.trim() ?? '';
    return this.submitted() && !!link && !BANNER_LINK_RE.test(link);
  });
  protected readonly datesError = computed<string | null>(() => {
    const f = this.form();
    if (!f || !this.submitted()) return null;
    return datesProblem(f);
  });

  protected readonly confirmingId = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly actionError = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);

  constructor() {
    void this.load();
    // Leaving the page with the form open: drop photos uploaded but never saved.
    inject(DestroyRef).onDestroy(() => {
      for (const url of this.uploads) void this.api.removeBannerImage(url);
    });
  }

  async load(): Promise<void> {
    this.state.set('loading');
    const r = await this.api.listBanners();
    if (r.ok) {
      this.banners.set(r.data);
      this.state.set('ready');
    } else {
      this.loadError.set(r.error);
      this.state.set('error');
    }
  }

  protected openNew(placement: BannerPlacement): void {
    this.openForm(null, { placement, title: null, subtitle: null, imageUrl: null, linkUrl: '', startDate: '', endDate: '', isActive: true });
  }

  protected openEdit(b: Banner): void {
    this.openForm(b, {
      placement: b.placement,
      title: b.title,
      subtitle: b.subtitle,
      imageUrl: b.imageUrl,
      linkUrl: b.linkUrl ?? '',
      startDate: isoToDateInput(b.startsAt),
      endDate: isoToDateInput(b.endsAt, true),
      isActive: b.isActive,
    });
  }

  private openForm(b: Banner | null, f: BannerForm): void {
    this.editing.set(b);
    this.form.set(f);
    this.uploads = [];
    this.submitted.set(false);
    this.formError.set(null);
    this.uploadError.set(null);
    this.notice.set(null);
    this.actionError.set(null);
    this.confirmingId.set(null);
    afterNextRender(() => this.formHeading()?.nativeElement.focus(), { injector: this.injector });
  }

  protected patch<K extends keyof BannerForm>(key: K, value: BannerForm[K]): void {
    this.form.update((f) => (f ? { ...f, [key]: value } : f));
  }

  protected async onFile(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.uploadError.set(null);
    this.uploading.set(true);
    const r = await this.api.uploadBannerImage(file);
    this.uploading.set(false);
    if (!r.ok) {
      this.uploadError.set(r.error);
      return;
    }
    this.uploads.push(r.data);
    this.patch('imageUrl', r.data);
  }

  protected async cancel(): Promise<void> {
    const leftovers = this.uploads;
    this.closeForm();
    for (const url of leftovers) await this.api.removeBannerImage(url);
  }

  private closeForm(): void {
    this.form.set(null);
    this.editing.set(null);
    this.uploads = [];
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    const f = this.form();
    if (!f || this.saving() || this.uploading()) return;
    this.submitted.set(true);
    const title = cleanLocalized(f.title);
    const link = f.linkUrl.trim();
    if (!title || (link && !BANNER_LINK_RE.test(link)) || datesProblem(f)) {
      this.formError.set('INVALID_INPUT');
      return;
    }
    this.formError.set(null);
    const editing = this.editing();
    const sameGroup = this.banners().filter((b) => b.placement === f.placement && b.id !== editing?.id);
    const sortOrder =
      editing && editing.placement === f.placement ? editing.sortOrder : sameGroup.reduce((m, b) => Math.max(m, b.sortOrder + 1), 0);

    this.saving.set(true);
    const r = await this.api.saveBanner(editing?.id ?? null, {
      placement: f.placement,
      title,
      subtitle: cleanLocalized(f.subtitle),
      image_url: f.imageUrl,
      link_url: link || null,
      sort_order: sortOrder,
      is_active: f.isActive,
      starts_at: f.startDate ? dateInputToIso(f.startDate) : null,
      ends_at: f.endDate ? dateInputToIso(f.endDate, true) : null,
    });
    this.saving.set(false);
    if (!r.ok) {
      this.formError.set(r.error);
      return;
    }
    // Files no longer used: earlier uploads in this form, and the replaced/removed original.
    const unused = [...this.uploads, ...(editing?.imageUrl ? [editing.imageUrl] : [])].filter((u) => u !== f.imageUrl);
    this.closeForm();
    this.notice.set('adminMarketing.banners.saved');
    for (const url of unused) await this.api.removeBannerImage(url);
    await this.load();
  }

  protected async move(items: Banner[], index: number, delta: number): Promise<void> {
    const target = index + delta;
    if (target < 0 || target >= items.length || this.busy()) return;
    const ids = items.map((b) => b.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    this.busy.set(true);
    this.actionError.set(null);
    this.notice.set(null);
    const r = await this.api.reorderBanners(ids);
    this.busy.set(false);
    if (!r.ok) {
      this.actionError.set(r.error);
      await this.load();
      return;
    }
    const order = new Map(ids.map((id, i) => [id, i]));
    this.banners.update((list) => list.map((b) => (order.has(b.id) ? { ...b, sortOrder: order.get(b.id)! } : b)));
    this.notice.set('adminMarketing.banners.reordered');
  }

  protected async toggleActive(b: Banner): Promise<void> {
    this.busy.set(true);
    this.actionError.set(null);
    this.notice.set(null);
    const r = await this.api.setBannerActive(b.id, !b.isActive);
    this.busy.set(false);
    if (!r.ok) {
      this.actionError.set(r.error);
      return;
    }
    this.banners.update((list) => list.map((x) => (x.id === b.id ? { ...x, isActive: !b.isActive } : x)));
    this.notice.set(b.isActive ? 'adminMarketing.banners.deactivated' : 'adminMarketing.banners.activated');
  }

  protected async remove(b: Banner): Promise<void> {
    this.busy.set(true);
    this.actionError.set(null);
    this.notice.set(null);
    const r = await this.api.deleteBanner(b);
    this.busy.set(false);
    this.confirmingId.set(null);
    if (!r.ok) {
      this.actionError.set(r.error);
      return;
    }
    this.banners.update((list) => list.filter((x) => x.id !== b.id));
    this.notice.set('adminMarketing.banners.deleted');
  }

  protected status(b: Banner): BannerStatus {
    if (!b.isActive) return 'inactive';
    const s = scheduleState(b.startsAt, b.endsAt);
    return s === 'ended' ? 'expired' : s === 'scheduled' ? 'scheduled' : 'active';
  }

  protected statusClass(s: BannerStatus): string {
    return s === 'active' ? 'adm-badge adm-badge-success' : s === 'scheduled' ? 'adm-badge adm-badge-warning' : s === 'inactive' ? 'adm-badge' : 'adm-badge adm-badge-danger';
  }

  protected lastDay(iso: string): Date {
    return new Date(new Date(iso).getTime() - 1);
  }
}

function datesProblem(f: { startDate: string; endDate: string }): string | null {
  const start = f.startDate ? dateInputToIso(f.startDate) : null;
  const end = f.endDate ? dateInputToIso(f.endDate, true) : null;
  if ((f.startDate && !start) || (f.endDate && !end)) return 'date';
  if (start && end && end <= start) return 'endBeforeStart';
  return null;
}
