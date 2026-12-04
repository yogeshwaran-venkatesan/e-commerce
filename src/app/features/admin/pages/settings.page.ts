import { ChangeDetectionStrategy, Component, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideClock, LucideLock, LucideMail, LucideMessageCircle, LucideSparkles } from '@lucide/angular';
import { AuthService } from '../../../core/auth/auth.service';
import { AdminContext } from '../data/admin-context';
import { AdminSettingsStore } from '../data/admin-settings';
import { AdminPageHeader } from '../ui/admin-ui';
import { ContactSection, IdentitySection, SocialSection } from './settings/general.sections';
import { PaymentsSection, ReturnsSection, ShippingSection } from './settings/commerce.sections';
import { BusinessSection, FeaturesSection, LanguagesSection, SeoSection, SignInSection } from './settings/store.sections';

type TabId = 'identity' | 'contact' | 'social' | 'payments' | 'shipping' | 'returns' | 'features' | 'signIn' | 'languages' | 'seo' | 'business' | 'plan';
const TABS: readonly TabId[] = ['identity', 'contact', 'social', 'payments', 'shipping', 'returns', 'features', 'signIn', 'languages', 'seo', 'business', 'plan'];

/**
 * Route "/admin/settings" (OWNER only — ownerGuard; the admin-settings Edge Function enforces it
 * again and validates the merged config with the storefront schema). One tab per section, each
 * with its own Save (sends that whole section). All sections stay rendered (hidden), so switching
 * tabs keeps unsaved edits. Theme, logo, layout and web address are platform-managed; the plan
 * (limits, refund mode) is read-only and changed by the platform only.
 */
@Component({
  selector: 'app-settings-page',
  imports: [
    TranslatePipe,
    AdminPageHeader,
    IdentitySection,
    ContactSection,
    SocialSection,
    PaymentsSection,
    ShippingSection,
    ReturnsSection,
    FeaturesSection,
    SignInSection,
    LanguagesSection,
    SeoSection,
    BusinessSection,
    LucideClock,
    LucideLock,
    LucideMail,
    LucideMessageCircle,
    LucideSparkles,
  ],
  providers: [AdminSettingsStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <adm-page-header [title]="'adminSettings.page.title' | translate" [subtitle]="'adminSettings.page.subtitle' | translate" />

    <div class="adm-alert mb-5">
      <svg lucideClock [size]="18" class="mt-0.5 shrink-0 text-primary"></svg>
      <p>{{ 'adminSettings.page.cacheNote' | translate }}</p>
    </div>

    @if (store.state() === 'loading') {
      <div class="grid gap-5 lg:grid-cols-[13rem_minmax(0,1fr)]" aria-hidden="true">
        <div class="adm-skeleton h-64"></div>
        <div class="adm-skeleton h-96"></div>
      </div>
      <p class="sr-only" role="status">{{ 'admin.common.loading' | translate }}</p>
    } @else if (store.state() === 'error') {
      <div class="adm-alert adm-alert-danger" role="alert">
        <p class="flex-1">{{ 'adminSettings.page.loadError' | translate }}</p>
        <button type="button" class="adm-btn adm-btn-sm" (click)="store.load()">{{ 'admin.common.retry' | translate }}</button>
      </div>
    } @else {
      <div class="grid gap-5 lg:grid-cols-[13rem_minmax(0,1fr)]">
        <div
          class="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0"
          role="tablist"
          aria-orientation="vertical"
          [attr.aria-label]="'adminSettings.page.sections' | translate"
          (keydown)="onTabKey($event)"
        >
          @for (t of tabs; track t) {
            <button
              type="button"
              role="tab"
              [id]="'set-tab-' + t"
              [attr.aria-controls]="'set-panel-' + t"
              [attr.aria-selected]="tab() === t"
              [tabindex]="tab() === t ? 0 : -1"
              class="shrink-0 rounded-btn px-3 py-2 text-left text-sm font-semibold transition-colors"
              [class]="tab() === t ? 'bg-primary/10 text-primary' : 'text-muted hover:bg-canvas hover:text-ink'"
              (click)="tab.set(t)"
            >
              {{ 'adminSettings.tabs.' + t | translate }}
            </button>
          }
        </div>

        <div class="min-w-0">
          @for (t of tabs; track t) {
            <div role="tabpanel" [id]="'set-panel-' + t" [attr.aria-labelledby]="'set-tab-' + t" [hidden]="tab() !== t">
              @switch (t) {
                @case ('identity') {
                  <adm-settings-identity />
                }
                @case ('contact') {
                  <adm-settings-contact />
                }
                @case ('social') {
                  <adm-settings-social />
                }
                @case ('payments') {
                  <adm-settings-payments />
                }
                @case ('shipping') {
                  <adm-settings-shipping />
                }
                @case ('returns') {
                  <adm-settings-returns />
                }
                @case ('features') {
                  <adm-settings-features />
                }
                @case ('signIn') {
                  <adm-settings-signin />
                }
                @case ('languages') {
                  <adm-settings-languages />
                }
                @case ('seo') {
                  <adm-settings-seo />
                }
                @case ('business') {
                  <adm-settings-business />
                }
                @case ('plan') {
                  <div class="space-y-5">
                    <section class="adm-card" aria-labelledby="set-plan-title">
                      <h2 id="set-plan-title" class="flex items-center gap-2 font-heading text-lg font-bold text-ink">
                        <svg lucideSparkles [size]="18" class="text-primary"></svg>{{ 'adminSettings.plan.title' | translate }}
                      </h2>
                      <p class="mt-1 text-sm text-muted">{{ 'adminSettings.plan.description' | translate }}</p>
                      @if (ctx.plan(); as p) {
                        <dl class="mt-4 grid gap-4 sm:grid-cols-3">
                          <div class="rounded-card border border-line p-3">
                            <dt class="text-xs font-semibold text-muted">{{ 'adminSettings.plan.refundMode' | translate }}</dt>
                            <dd class="mt-1 font-semibold text-ink">{{ 'adminSettings.plan.refund.' + p.refundMode | translate }}</dd>
                            <dd class="mt-1 text-xs text-muted">{{ 'adminSettings.plan.refundHint.' + p.refundMode | translate }}</dd>
                          </div>
                          <div class="rounded-card border border-line p-3">
                            <dt class="text-xs font-semibold text-muted">{{ 'adminSettings.plan.products' | translate }}</dt>
                            <dd class="mt-1 font-semibold tabular-nums text-ink">{{ 'adminSettings.plan.usage' | translate: { used: p.products, max: p.maxProducts } }}</dd>
                          </div>
                          <div class="rounded-card border border-line p-3">
                            <dt class="text-xs font-semibold text-muted">{{ 'adminSettings.plan.photos' | translate }}</dt>
                            <dd class="mt-1 font-semibold tabular-nums text-ink">{{ 'adminSettings.plan.usage' | translate: { used: p.photos, max: p.maxPhotos } }}</dd>
                          </div>
                        </dl>
                      } @else if (planFailed()) {
                        <div class="adm-alert adm-alert-danger mt-4" role="alert">
                          <p class="flex-1">{{ 'adminSettings.plan.loadError' | translate }}</p>
                          <button type="button" class="adm-btn adm-btn-sm" (click)="loadPlan()">{{ 'admin.common.retry' | translate }}</button>
                        </div>
                      } @else {
                        <div class="adm-skeleton mt-4 h-20" aria-hidden="true"></div>
                      }
                      <p class="mt-4 text-sm text-ink">{{ 'adminSettings.plan.change' | translate }}</p>
                      @if (ctx.platformContact.whatsapp || ctx.platformContact.email) {
                        <div class="mt-3 flex flex-wrap gap-2">
                          @if (ctx.platformContact.whatsapp) {
                            <a class="adm-btn adm-btn-sm" [href]="'https://wa.me/' + ctx.platformContact.whatsapp" target="_blank" rel="noopener">
                              <svg lucideMessageCircle [size]="14"></svg>{{ 'adminSettings.plan.whatsapp' | translate }}
                            </a>
                          }
                          @if (ctx.platformContact.email) {
                            <a class="adm-btn adm-btn-sm" [href]="'mailto:' + ctx.platformContact.email">
                              <svg lucideMail [size]="14"></svg>{{ 'adminSettings.plan.email' | translate }}
                            </a>
                          }
                        </div>
                      }
                    </section>

                    <section class="adm-card" aria-labelledby="set-platform-title">
                      <h2 id="set-platform-title" class="flex items-center gap-2 font-heading text-lg font-bold text-ink">
                        <svg lucideLock [size]="18" class="text-primary"></svg>{{ 'adminSettings.platform.title' | translate }}
                      </h2>
                      <p class="mt-1 text-sm text-muted">{{ 'adminSettings.platform.description' | translate }}</p>
                      @if (store.config(); as c) {
                        <dl class="mt-4 grid gap-4 sm:grid-cols-2">
                          <div>
                            <dt class="text-xs font-semibold text-muted">{{ 'adminSettings.platform.logo' | translate }}</dt>
                            <dd class="mt-2">
                              <img [src]="c.branding.logoUrl" [alt]="'adminSettings.platform.logoAlt' | translate" class="h-12 w-auto max-w-[12rem] object-contain" />
                            </dd>
                          </div>
                          <div>
                            <dt class="text-xs font-semibold text-muted">{{ 'adminSettings.platform.slug' | translate }}</dt>
                            <dd class="mt-2 font-mono text-sm text-ink" dir="ltr">{{ c.slug }}</dd>
                          </div>
                        </dl>
                      }
                    </section>
                  </div>
                }
              }
            </div>
          }
        </div>
      </div>
    }
  `,
})
export class AdminSettingsPage {
  protected readonly store = inject(AdminSettingsStore);
  protected readonly ctx = inject(AdminContext);
  private readonly auth = inject(AuthService);

  protected readonly tabs = TABS;
  protected readonly tab = signal<TabId>('identity');
  protected readonly planFailed = signal(false);

  constructor() {
    if (isPlatformBrowser(inject(PLATFORM_ID))) {
      void this.store.load();
      void this.auth.ready.then(() => this.loadPlan());
    }
  }

  protected async loadPlan(): Promise<void> {
    this.planFailed.set(false);
    await this.ctx.refreshPlan();
    this.planFailed.set(!this.ctx.plan());
  }

  /** Arrow keys / Home / End move between tabs (WAI-ARIA tabs pattern). */
  protected onTabKey(e: KeyboardEvent): void {
    const i = TABS.indexOf(this.tab());
    let next = -1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') next = (i + 1) % TABS.length;
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') next = (i - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = TABS.length - 1;
    if (next < 0) return;
    e.preventDefault();
    this.tab.set(TABS[next]);
    (e.currentTarget as HTMLElement).querySelector<HTMLElement>(`#set-tab-${TABS[next]}`)?.focus();
  }
}
