import { ChangeDetectionStrategy, Component, computed, inject, input, model } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideMail, LucideMessageCircle, LucideSparkles } from '@lucide/angular';
import type { LocalizedText } from '../../../core/config/shop-config.model';
import { AdminContext } from '../data/admin-context';

/** Page title row: title, optional subtitle, and action buttons (projected). */
@Component({
  selector: 'adm-page-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div class="min-w-0">
        <h1 class="font-heading text-xl font-bold text-ink sm:text-2xl">{{ title() }}</h1>
        @if (subtitle()) {
          <p class="mt-1 text-sm text-muted">{{ subtitle() }}</p>
        }
      </div>
      <div class="flex flex-wrap gap-2"><ng-content /></div>
    </div>
  `,
})
export class AdminPageHeader {
  readonly title = input.required<string>();
  readonly subtitle = input<string>('');
}

/**
 * Plan usage for products or photos ("12 of 50 used"). When the limit is reached it explains
 * that the plan must be upgraded and shows the platform's contact (never the shop's).
 */
@Component({
  selector: 'adm-plan-notice',
  imports: [TranslatePipe, LucideSparkles, LucideMessageCircle, LucideMail],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (usage(); as u) {
      <div class="adm-alert" [class.adm-alert-warning]="u.full">
        <svg lucideSparkles [size]="18" class="mt-0.5 shrink-0 text-primary"></svg>
        <div class="min-w-0 flex-1">
          <p class="font-semibold">
            {{ 'admin.plan.' + kind() + 'Used' | translate: { used: u.used, max: u.max } }}
          </p>
          @if (u.full) {
            <p class="mt-1 text-muted">{{ 'admin.plan.' + kind() + 'Full' | translate }}</p>
            @if (ctx.platformContact.whatsapp || ctx.platformContact.email) {
              <div class="mt-2 flex flex-wrap gap-2">
                @if (ctx.platformContact.whatsapp) {
                  <a class="adm-btn adm-btn-sm" [href]="'https://wa.me/' + ctx.platformContact.whatsapp" target="_blank" rel="noopener">
                    <svg lucideMessageCircle [size]="14"></svg>{{ 'admin.plan.contactWhatsapp' | translate }}
                  </a>
                }
                @if (ctx.platformContact.email) {
                  <a class="adm-btn adm-btn-sm" [href]="'mailto:' + ctx.platformContact.email">
                    <svg lucideMail [size]="14"></svg>{{ 'admin.plan.contactEmail' | translate }}
                  </a>
                }
              </div>
            } @else {
              <p class="mt-1 text-muted">{{ 'admin.plan.contactPlatform' | translate }}</p>
            }
          }
        </div>
      </div>
    }
  `,
})
export class PlanLimitNotice {
  protected readonly ctx = inject(AdminContext);
  readonly kind = input.required<'products' | 'photos'>();
  /** Show only when the limit is reached (otherwise always). */
  readonly onlyWhenFull = input(false);
  protected readonly usage = computed(() => {
    const p = this.ctx.plan();
    if (!p) return null;
    const used = this.kind() === 'products' ? p.products : p.photos;
    const max = this.kind() === 'products' ? p.maxProducts : p.maxPhotos;
    const full = used >= max;
    return !full && this.onlyWhenFull() ? null : { used, max, full };
  });
}

let fieldSeq = 0;

/**
 * One text in the three languages (English required; Tamil / Malayalam optional — the storefront
 * falls back to English). Two-way: [(value)].
 */
@Component({
  selector: 'adm-localized',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <fieldset>
      <legend class="adm-label">{{ label() }}@if (required()) {<span class="text-danger"> *</span>}</legend>
      <div [class]="multiline() ? 'grid gap-2' : 'grid gap-2 sm:grid-cols-3'">
        @for (lang of langs; track lang) {
          <label class="block" [attr.for]="id + lang">
            <span class="mb-1 block text-xs text-muted">{{ 'common.language.names.' + lang | translate }}</span>
            @if (multiline()) {
              <textarea class="adm-field" [id]="id + lang" [attr.lang]="lang" [attr.maxlength]="maxLength()" [rows]="rows()"
                        [attr.aria-invalid]="lang === 'en' && invalid()" [value]="text(lang)" (input)="set(lang, $any($event.target).value)"></textarea>
            } @else {
              <input class="adm-field" [id]="id + lang" [attr.lang]="lang" [attr.maxlength]="maxLength()"
                     [attr.aria-invalid]="lang === 'en' && invalid()" [value]="text(lang)" (input)="set(lang, $any($event.target).value)" />
            }
          </label>
        }
      </div>
      @if (invalid()) {
        <p class="adm-error">{{ 'admin.common.englishRequired' | translate }}</p>
      }
    </fieldset>
  `,
})
export class LocalizedFields {
  readonly label = input.required<string>();
  readonly value = model<LocalizedText | null>(null);
  readonly required = input(false);
  readonly multiline = input(false);
  readonly maxLength = input(500);
  /** Height of the multiline fields. */
  readonly rows = input(3);
  /** Set by the parent after a submit attempt, to show the "English is required" error. */
  readonly showErrors = input(false);
  protected readonly langs = ['en', 'ta', 'ml'] as const;
  protected readonly id = `adm-loc-${++fieldSeq}-`;
  protected readonly invalid = computed(() => this.showErrors() && this.required() && !this.value()?.en?.trim());

  protected text(lang: 'en' | 'ta' | 'ml'): string {
    return this.value()?.[lang] ?? '';
  }

  protected set(lang: 'en' | 'ta' | 'ml', v: string): void {
    const next: Record<string, string> = { ...(this.value() ?? { en: '' }) };
    if (v.trim() || lang === 'en') next[lang] = v;
    else delete next[lang];
    this.value.set(next as LocalizedText);
  }
}

/** Removes empty translations and trims; null when even English is empty. */
export function cleanLocalized(v: LocalizedText | null | undefined): LocalizedText | null {
  if (!v?.en?.trim()) return null;
  const out: Record<string, string> = { en: v.en.trim() };
  for (const l of ['ta', 'ml'] as const) if (v[l]?.trim()) out[l] = v[l]!.trim();
  return out as LocalizedText;
}

/** URL-safe slug from English text (for products/categories). */
export function slugify(text: string, max = 80): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '');
}

/** Rupees typed by the admin ("1,180.50") → paise; null if not a valid amount. */
export function rupeesToPaise(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  const s = String(input).replace(/[,\s₹]/g, '');
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

export function paiseToRupees(paise: number | null | undefined): string {
  if (paise === null || paise === undefined) return '';
  return paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2);
}

/** Badge class per order status. */
export function statusBadge(status: string): string {
  switch (status) {
    case 'delivered':
      return 'adm-badge adm-badge-success';
    case 'cancelled':
    case 'refunded':
      return 'adm-badge adm-badge-danger';
    case 'pending_payment':
      return 'adm-badge adm-badge-warning';
    default:
      return 'adm-badge adm-badge-primary';
  }
}
