import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NgComponentOutlet } from '@angular/common';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { provideLucideConfig } from '@lucide/angular';
import { RUNTIME_CONFIG } from '../../core/config/runtime-config';
import { DemoSwitcherComponent } from '../demo-switcher/demo-switcher.component';
import { PromoStripComponent } from '../shared/promo-strip.component';
import { WhatsappFloatComponent } from '../shared/whatsapp-float.component';
import { LayoutService } from '../layout.service';

/**
 * Storefront frame: the active skin's header and footer around the routed page.
 * Which header/footer is decided by the preset registry — never by @if (preset === …).
 */
@Component({
  selector: 'app-storefront-shell',
  imports: [NgComponentOutlet, RouterOutlet, DemoSwitcherComponent, WhatsappFloatComponent, PromoStripComponent],
  // One icon style across every layout (Lucide only). Provided here, not in app.config,
  // so the icon library stays out of the initial bundle (it ships with the lazy shell/skins).
  providers: [provideLucideConfig({ strokeWidth: 1.75 })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-h-dvh flex-col' },
  template: `
    @if (layout.skin(); as skin) {
      @if (skin.heroHome && isHome()) {
        <app-promo-strip />
      }
      <ng-container *ngComponentOutlet="skin.header" />
      <main id="main" class="flex-1" tabindex="-1">
        <router-outlet />
      </main>
      <ng-container *ngComponentOutlet="skin.footer" />
    }
    <app-whatsapp-float [raised]="runtime.demoSwitcher" />
    @if (runtime.demoSwitcher) {
      <app-demo-switcher />
    }
  `,
})
export class StorefrontShellComponent {
  protected readonly layout = inject(LayoutService);
  protected readonly runtime = inject(RUNTIME_CONFIG);
  private readonly router = inject(Router);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  /** Home page (the promo strip of `strip` banners shows only there). */
  protected readonly isHome = computed(() => /^\/(\?|#|$)/.test(this.url() ?? ''));
}
