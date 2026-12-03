import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NgComponentOutlet } from '@angular/common';
import { RouterOutlet } from '@angular/router';
import { provideLucideConfig } from '@lucide/angular';
import { RUNTIME_CONFIG } from '../../core/config/runtime-config';
import { DemoSwitcherComponent } from '../demo-switcher/demo-switcher.component';
import { AccountPromptComponent } from '../shared/account-prompt.component';
import { LayoutService } from '../layout.service';

/**
 * Storefront frame: the active skin's header and footer around the routed page.
 * Which header/footer is decided by the preset registry — never by @if (preset === …).
 */
@Component({
  selector: 'app-storefront-shell',
  imports: [NgComponentOutlet, RouterOutlet, DemoSwitcherComponent, AccountPromptComponent],
  // One icon style across every layout (Lucide only). Provided here, not in app.config,
  // so the icon library stays out of the initial bundle (it ships with the lazy shell/skins).
  providers: [provideLucideConfig({ strokeWidth: 1.75 })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-h-dvh flex-col' },
  template: `
    @if (layout.skin(); as skin) {
      <ng-container *ngComponentOutlet="skin.header" />
      <main id="main" class="flex-1" tabindex="-1">
        <router-outlet />
      </main>
      <ng-container *ngComponentOutlet="skin.footer" />
    }
    <app-account-prompt />
    @if (runtime.demoSwitcher) {
      <app-demo-switcher />
    }
  `,
})
export class StorefrontShellComponent {
  protected readonly layout = inject(LayoutService);
  protected readonly runtime = inject(RUNTIME_CONFIG);
}
