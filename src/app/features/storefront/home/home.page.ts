import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, inject, viewChild } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ShopConfigService } from '../../../core/config/shop-config.service';
import { LanguageService } from '../../../core/i18n/language.service';
import { LanguageSwitcher } from '../../../shared/components/language-switcher/language-switcher';

/**
 * TEMPORARY Batch 0 page: a branded "opening soon" preview that proves the
 * foundation (config → theme tokens → i18n → SSR). Replaced by the real home
 * page in Batch 2. Everything shown comes from the shop config.
 */
@Component({
  selector: 'app-home-page',
  imports: [TranslatePipe, LanguageSwitcher],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (cfg(); as c) {
      <header class="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
        <div class="flex min-w-0 items-center gap-3">
          <img [src]="c.branding.logoUrl" alt="" width="40" height="40" class="size-10 shrink-0" />
          <span class="truncate font-heading text-lg font-semibold">{{ lang.text(c.name) }}</span>
        </div>
        <app-language-switcher />
      </header>

      <main id="main" #root class="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
        <section class="relative overflow-hidden rounded-shop bg-primary px-6 py-14 text-primary-contrast sm:px-12 sm:py-20">
          <div aria-hidden="true" class="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-accent opacity-25 blur-3xl"></div>
          <p data-reveal class="inline-flex rounded-full bg-accent px-3 py-1 text-xs font-semibold uppercase tracking-wide text-accent-contrast">
            {{ 'home.preview.badge' | translate }}
          </p>
          <h1 data-reveal class="mt-5 max-w-2xl text-4xl font-bold leading-tight sm:text-5xl">{{ lang.text(c.name) }}</h1>
          <p data-reveal class="mt-4 max-w-xl text-lg opacity-90">{{ lang.text(c.tagline) }}</p>
          <p data-reveal class="mt-2 max-w-xl text-sm opacity-75">{{ 'home.preview.comingSoon' | translate }}</p>
          <div data-reveal class="mt-8 flex flex-wrap gap-3">
            <a [href]="whatsappHref()" target="_blank" rel="noopener"
               class="inline-flex min-h-11 items-center rounded-full bg-accent px-5 font-semibold text-accent-contrast transition hover:brightness-95">
              {{ 'home.preview.whatsapp' | translate }}
            </a>
            <a [href]="telHref()"
               class="inline-flex min-h-11 items-center rounded-full border border-current/30 px-5 font-semibold transition hover:bg-white/10">
              {{ 'home.preview.call' | translate }} · {{ c.contact.phone }}
            </a>
          </div>
        </section>

        <section class="mt-8 grid gap-4 sm:grid-cols-2">
          <div data-reveal class="rounded-shop border border-line bg-surface p-6">
            <h2 class="text-lg font-semibold">{{ 'home.preview.visitUs' | translate }}</h2>
            <p class="mt-2 text-muted">{{ lang.text(c.contact.address) }}</p>
          </div>
          @if (c.contact.hours) {
            <div data-reveal class="rounded-shop border border-line bg-surface p-6">
              <h2 class="text-lg font-semibold">{{ 'home.preview.openingHours' | translate }}</h2>
              <p class="mt-2 text-muted">{{ lang.text(c.contact.hours) }}</p>
            </div>
          }
        </section>
      </main>
    }
  `,
})
export class HomePage {
  protected readonly lang = inject(LanguageService);
  private readonly shop = inject(ShopConfigService);
  private readonly root = viewChild<ElementRef<HTMLElement>>('root');

  protected readonly cfg = this.shop.config;
  protected readonly whatsappHref = computed(() => `https://wa.me/${this.cfg()?.contact.whatsapp ?? ''}`);
  protected readonly telHref = computed(() => `tel:${(this.cfg()?.contact.phone ?? '').replace(/[^+0-9]/g, '')}`);

  constructor() {
    // Subtle entrance motion — browser only, lazy-loaded, skipped for reduced-motion users.
    afterNextRender(async () => {
      const el = this.root()?.nativeElement;
      if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const { gsap } = await import('gsap');
      gsap.from(el.querySelectorAll('[data-reveal]'), { y: 16, opacity: 0, duration: 0.6, stagger: 0.07, ease: 'power2.out' });
    });
  }
}
