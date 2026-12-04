import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { LucideArrowLeft, LucideExternalLink, LucideEye, LucideEyeOff, LucideFileText, LucideLoaderCircle, LucidePencil, LucideSave, LucideWandSparkles } from '@lucide/angular';
import type { LocalizedText } from '../../../core/config/shop-config.model';
import { POLICY_BODY_MAX, POLICY_TITLE_MAX, isPolicySlug, type PolicySlug } from '../../../core/content/policy-text';
import { LanguageService } from '../../../core/i18n/language.service';
import { AdminPagesService, pageDraftIssues, type AdminPageSummary } from '../data/admin-pages';
import { buildPolicyTemplate } from '../data/policy-templates';
import { AdminPageHeader, LocalizedFields } from '../ui/admin-ui';

const BADGE: Record<string, string> = {
  not_started: 'adm-badge',
  draft: 'adm-badge adm-badge-warning',
  published: 'adm-badge adm-badge-success',
};

/**
 * Route "/admin/pages" (OWNER only — ownerGuard; RLS lets only the owner write shop_pages):
 * the five policy pages (terms, privacy, refund, shipping, about) with their state.
 */
@Component({
  selector: 'app-admin-policy-pages',
  imports: [RouterLink, DatePipe, TranslatePipe, AdminPageHeader, LucideFileText, LucidePencil],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <adm-page-header [title]="'adminPost.pages.title' | translate" [subtitle]="'adminPost.pages.subtitle' | translate" />

    @switch (state()) {
      @case ('loading') {
        <div class="grid gap-3" role="status" [attr.aria-label]="'admin.common.loading' | translate">
          @for (i of [0, 1, 2, 3, 4]; track i) {
            <div class="adm-skeleton h-16"></div>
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
        <ul class="grid gap-3">
          @for (p of pages(); track p.slug) {
            <li class="adm-card flex flex-wrap items-center justify-between gap-3">
              <div class="flex min-w-0 items-center gap-3">
                <svg lucideFileText [size]="20" class="shrink-0 text-primary"></svg>
                <div class="min-w-0">
                  <h2 class="font-semibold text-ink">{{ 'adminPost.pages.names.' + p.slug | translate }}</h2>
                  <p class="text-xs text-muted">
                    /pages/{{ p.slug }}
                    @if (p.updatedAt) {
                      · {{ 'adminPost.pages.lastSaved' | translate: { date: (p.updatedAt | date: 'd MMM y' : undefined : locale()) } }}
                    }
                  </p>
                </div>
              </div>
              <div class="flex items-center gap-2">
                <span [class]="badge(p.status)">{{ 'adminPost.pages.status.' + p.status | translate }}</span>
                <a [routerLink]="['/admin/pages', p.slug]" class="adm-btn adm-btn-sm"
                   [attr.aria-label]="'adminPost.pages.editNamed' | translate: { name: ('adminPost.pages.names.' + p.slug | translate) }">
                  <svg lucidePencil [size]="14"></svg>{{ (p.status === 'not_started' ? 'adminPost.pages.write' : 'adminPost.pages.edit') | translate }}
                </a>
              </div>
            </li>
          }
        </ul>
      }
    }
  `,
})
export class AdminPolicyPagesPage {
  private readonly api = inject(AdminPagesService);
  private readonly language = inject(LanguageService);
  protected readonly pages = signal<AdminPageSummary[]>([]);
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly loadError = signal('UNKNOWN');
  protected readonly locale = computed(() => `${this.language.current()}-IN`);

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.state.set('loading');
    const r = await this.api.list();
    if (!r.ok) {
      this.loadError.set(r.error);
      this.state.set('error');
      return;
    }
    this.pages.set(r.data);
    this.state.set('ready');
  }

  protected badge(status: string): string {
    return BADGE[status] ?? 'adm-badge';
  }
}

/**
 * Route "/admin/pages/:slug" (OWNER only): title + text in English / Tamil / Malayalam (English
 * required; the storefront falls back to it), "Start from template" (fills English from the shop's
 * details), Save, Publish / Unpublish. Only published pages appear on the shop.
 */
@Component({
  selector: 'app-admin-policy-page-editor',
  imports: [RouterLink, DatePipe, TranslatePipe, AdminPageHeader, LocalizedFields, LucideArrowLeft, LucideEye, LucideEyeOff, LucideExternalLink, LucideLoaderCircle, LucideSave, LucideWandSparkles],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a routerLink="/admin/pages" class="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
      <svg lucideArrowLeft [size]="16"></svg>{{ 'adminPost.pages.back' | translate }}
    </a>

    @if (!validSlug()) {
      <p class="adm-alert">{{ 'adminPost.pages.unknown' | translate }}</p>
    } @else {
      <adm-page-header [title]="'adminPost.pages.names.' + slug() | translate" [subtitle]="'/pages/' + slug()">
        <span [class]="isPublished() ? 'adm-badge adm-badge-success' : 'adm-badge adm-badge-warning'">
          {{ (isPublished() ? 'adminPost.pages.status.published' : 'adminPost.pages.status.draft') | translate }}
        </span>
        @if (isPublished()) {
          <a [routerLink]="['/pages', slug()]" target="_blank" rel="noopener" class="adm-btn adm-btn-sm">
            <svg lucideExternalLink [size]="14"></svg>{{ 'adminPost.pages.view' | translate }}
          </a>
        }
      </adm-page-header>

      @if (state() === 'loading') {
        <div class="grid gap-4" role="status" [attr.aria-label]="'admin.common.loading' | translate">
          <div class="adm-skeleton h-24"></div>
          <div class="adm-skeleton h-96"></div>
        </div>
      } @else if (state() === 'error') {
        <div class="adm-alert adm-alert-danger" role="alert">
          <p class="flex-1">{{ 'admin.errors.' + loadError() | translate }}</p>
          <button type="button" class="adm-btn adm-btn-sm" (click)="reload()">{{ 'admin.common.retry' | translate }}</button>
        </div>
      } @else {
        <form class="grid gap-4" novalidate (submit)="$event.preventDefault(); save(isPublished())">
          <section class="adm-card grid gap-4">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <p class="max-w-2xl text-sm text-muted">{{ 'adminPost.pages.notLegal' | translate }}</p>
              <button type="button" class="adm-btn adm-btn-sm" [disabled]="busy() !== null" (click)="useTemplate()">
                @if (busy() === 'template') { <svg lucideLoaderCircle [size]="14" class="animate-spin"></svg> } @else { <svg lucideWandSparkles [size]="14"></svg> }
                {{ 'adminPost.pages.startTemplate' | translate }}
              </button>
            </div>
            <adm-localized
              [label]="'adminPost.pages.titleLabel' | translate"
              [(value)]="title"
              [required]="true"
              [maxLength]="titleMax"
              [showErrors]="submitted()"
            />
            <adm-localized
              [label]="'adminPost.pages.bodyLabel' | translate"
              [(value)]="body"
              [required]="true"
              [multiline]="true"
              [rows]="14"
              [maxLength]="bodyMax"
              [showErrors]="submitted()"
            />
            <p class="adm-hint">{{ 'adminPost.pages.formatHelp' | translate }}</p>
          </section>

          <div class="flex flex-wrap items-center gap-2">
            <button type="submit" class="adm-btn adm-btn-primary" [disabled]="busy() !== null">
              @if (busy() === 'save') { <svg lucideLoaderCircle [size]="16" class="animate-spin"></svg> } @else { <svg lucideSave [size]="16"></svg> }
              {{ 'admin.common.save' | translate }}
            </button>
            @if (isPublished()) {
              <button type="button" class="adm-btn" [disabled]="busy() !== null" (click)="save(false)">
                @if (busy() === 'publish') { <svg lucideLoaderCircle [size]="16" class="animate-spin"></svg> } @else { <svg lucideEyeOff [size]="16"></svg> }
                {{ 'adminPost.pages.unpublish' | translate }}
              </button>
            } @else {
              <button type="button" class="adm-btn" [disabled]="busy() !== null" (click)="save(true)">
                @if (busy() === 'publish') { <svg lucideLoaderCircle [size]="16" class="animate-spin"></svg> } @else { <svg lucideEye [size]="16"></svg> }
                {{ 'adminPost.pages.publish' | translate }}
              </button>
            }
            @if (updatedAt(); as at) {
              <span class="text-xs text-muted">{{ 'adminPost.pages.lastSaved' | translate: { date: (at | date: 'd MMM y, h:mm a' : undefined : locale()) } }}</span>
            }
          </div>
          <div aria-live="polite">
            @if (message(); as m) {
              <p class="adm-alert mb-0" [class.adm-alert-success]="m.ok" [class.adm-alert-danger]="!m.ok" [attr.role]="m.ok ? 'status' : 'alert'">{{ m.key | translate: { max: bodyMax } }}</p>
            }
          </div>
        </form>
      }
    }
  `,
})
export class AdminPolicyPageEditorPage {
  readonly slug = input.required<string>();

  private readonly api = inject(AdminPagesService);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);

  protected readonly titleMax = POLICY_TITLE_MAX;
  protected readonly bodyMax = POLICY_BODY_MAX;
  protected readonly locale = computed(() => `${this.language.current()}-IN`);
  protected readonly validSlug = computed(() => isPolicySlug(this.slug()));

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly loadError = signal('UNKNOWN');
  protected readonly title = signal<LocalizedText | null>(null);
  protected readonly body = signal<LocalizedText | null>(null);
  protected readonly isPublished = signal(false);
  protected readonly updatedAt = signal<string | null>(null);
  protected readonly submitted = signal(false);
  protected readonly busy = signal<'save' | 'publish' | 'template' | null>(null);
  protected readonly message = signal<{ ok: boolean; key: string } | null>(null);

  constructor() {
    effect(() => {
      const slug = this.slug();
      untracked(() => {
        if (isPolicySlug(slug)) void this.load(slug);
      });
    });
  }

  protected reload(): void {
    const slug = this.slug();
    if (isPolicySlug(slug)) void this.load(slug);
  }

  private async load(slug: PolicySlug): Promise<void> {
    this.state.set('loading');
    this.message.set(null);
    this.submitted.set(false);
    const r = await this.api.get(slug);
    if (!r.ok) {
      this.loadError.set(r.error);
      this.state.set('error');
      return;
    }
    this.title.set(r.data.title);
    this.body.set(r.data.body);
    this.isPublished.set(r.data.isPublished);
    this.updatedAt.set(r.data.updatedAt);
    this.state.set('ready');
  }

  protected async useTemplate(): Promise<void> {
    const slug = this.slug();
    if (!isPolicySlug(slug)) return;
    if (this.body()?.en?.trim() && !globalThis.confirm?.(this.translate.instant('adminPost.pages.templateConfirm'))) return;
    this.busy.set('template');
    this.message.set(null);
    const cfg = await this.api.shopConfig();
    this.busy.set(null);
    if (!cfg) {
      this.message.set({ ok: false, key: 'adminPost.pages.templateFailed' });
      return;
    }
    const t = buildPolicyTemplate(slug, cfg);
    this.title.update((v) => ({ ...(v ?? {}), en: t.title }) as LocalizedText);
    this.body.update((v) => ({ ...(v ?? {}), en: t.body }) as LocalizedText);
    this.message.set({ ok: true, key: 'adminPost.pages.templateFilled' });
  }

  protected async save(publish: boolean): Promise<void> {
    const slug = this.slug();
    if (!isPolicySlug(slug) || this.busy()) return;
    this.submitted.set(true);
    this.message.set(null);
    const issues = pageDraftIssues(this.title(), this.body());
    if (issues.length) {
      this.message.set({ ok: false, key: `adminPost.pages.${issues[0]}` });
      return;
    }
    const toggling = publish !== this.isPublished();
    this.busy.set(toggling ? 'publish' : 'save');
    const r = await this.api.save(slug, { title: this.title(), body: this.body(), isPublished: publish });
    this.busy.set(null);
    if (!r.ok) {
      this.message.set({ ok: false, key: `admin.errors.${['FORBIDDEN', 'INVALID_INPUT', 'NETWORK'].includes(r.error) ? r.error : 'UNKNOWN'}` });
      return;
    }
    this.submitted.set(false);
    this.isPublished.set(r.data.isPublished);
    this.updatedAt.set(r.data.updatedAt);
    this.message.set({ ok: true, key: !toggling ? 'adminPost.pages.saved' : publish ? 'adminPost.pages.publishedDone' : 'adminPost.pages.unpublishedDone' });
  }
}
