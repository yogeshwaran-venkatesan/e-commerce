import { ChangeDetectionStrategy, Component, ViewEncapsulation, computed, inject, input, signal } from '@angular/core';
import { Meta } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideEye, LucideEyeOff, LucideLoaderCircle, LucideLock } from '@lucide/angular';
import { AuthService, type AuthErrorCode } from '../../../core/auth/auth.service';
import { ShopConfigService } from '../../../core/config/shop-config.service';
import { LanguageService } from '../../../core/i18n/language.service';
import { LanguageSwitcher } from '../../../shared/components/language-switcher/language-switcher';
import { safeReturnUrl } from '../../account/login.page';

/**
 * Route "/admin/login": owners and staff sign in with e-mail + password (always available,
 * whatever sign-in methods the shop offers its customers). Someone who is not an admin of
 * THIS shop is signed out again with a clear message.
 */
@Component({
  selector: 'app-admin-login-page',
  imports: [TranslatePipe, LanguageSwitcher, LucideEye, LucideEyeOff, LucideLoaderCircle, LucideLock],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  styleUrl: '../admin.css',
  template: `
    <div class="grid min-h-dvh place-items-center bg-canvas px-4 py-10">
      <div class="w-full max-w-sm">
        <div class="mb-6 flex items-center justify-between gap-3">
          <div class="min-w-0">
            <p class="truncate font-heading text-lg font-bold text-ink">{{ shopName() }}</p>
            <p class="text-sm text-muted">{{ 'admin.login.subtitle' | translate }}</p>
          </div>
          <app-language-switcher />
        </div>

        <form class="adm-card grid gap-4" (submit)="$event.preventDefault(); submit()" novalidate>
          <h1 class="flex items-center gap-2 font-heading text-xl font-bold text-ink">
            <svg lucideLock [size]="20" class="text-primary"></svg>{{ 'admin.login.title' | translate }}
          </h1>

          @if (error(); as e) {
            <p class="adm-alert adm-alert-danger" role="alert">
              {{ (e === 'NOT_ADMIN' || e === 'MISSING' ? 'admin.login.errors.' + e : 'storefront.auth.errors.' + e) | translate }}
            </p>
          }
          @if (resetSent()) {
            <p class="adm-alert adm-alert-success" role="status">{{ 'admin.login.resetSent' | translate }}</p>
          }

          <div>
            <label class="adm-label" for="adm-email">{{ 'admin.login.email' | translate }}</label>
            <input id="adm-email" class="adm-field" type="email" autocomplete="username" required
                   [value]="email()" (input)="email.set($any($event.target).value)" />
          </div>
          <div>
            <label class="adm-label" for="adm-password">{{ 'admin.login.password' | translate }}</label>
            <div class="relative">
              <input id="adm-password" class="adm-field pr-11" [type]="showPassword() ? 'text' : 'password'" autocomplete="current-password" required
                     [value]="password()" (input)="password.set($any($event.target).value)" />
              <button type="button" class="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted hover:text-ink"
                      [attr.aria-label]="(showPassword() ? 'admin.login.hidePassword' : 'admin.login.showPassword') | translate"
                      (click)="showPassword.set(!showPassword())">
                @if (showPassword()) { <svg lucideEyeOff [size]="18"></svg> } @else { <svg lucideEye [size]="18"></svg> }
              </button>
            </div>
          </div>

          <button type="submit" class="adm-btn adm-btn-primary w-full" [disabled]="busy()">
            @if (busy()) { <svg lucideLoaderCircle [size]="16" class="animate-spin"></svg> }
            {{ 'admin.login.submit' | translate }}
          </button>
          <button type="button" class="text-sm font-semibold text-primary hover:underline" [disabled]="busy()" (click)="forgot()">
            {{ 'admin.login.forgot' | translate }}
          </button>
        </form>
      </div>
    </div>
  `,
})
export class AdminLoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly shop = inject(ShopConfigService);
  private readonly language = inject(LanguageService);

  /** ?returnUrl= (only /admin paths are honoured). */
  readonly returnUrl = input<string | undefined>();

  protected readonly email = signal('');
  protected readonly password = signal('');
  protected readonly showPassword = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<AuthErrorCode | 'NOT_ADMIN' | 'MISSING' | null>(null);
  protected readonly resetSent = signal(false);
  protected readonly shopName = computed(() => this.language.text(this.shop.config()?.name));

  constructor() {
    inject(Meta).updateTag({ name: 'robots', content: 'noindex, nofollow' });
    // Already signed in as an admin of this shop → straight in.
    void this.auth.ready.then(() => {
      if (this.auth.isAdmin()) void this.router.navigateByUrl(this.target());
    });
  }

  private target(): string {
    const url = safeReturnUrl(this.returnUrl(), '/admin');
    return url.startsWith('/admin') && !url.startsWith('/admin/login') ? url : '/admin';
  }

  protected async submit(): Promise<void> {
    this.error.set(null);
    this.resetSent.set(false);
    if (!this.email().trim() || !this.password()) {
      this.error.set('MISSING');
      return;
    }
    this.busy.set(true);
    const res = await this.auth.signInWithEmail(this.email(), this.password(), { asAdmin: true });
    if (!res.ok) {
      this.busy.set(false);
      this.error.set(res.error);
      return;
    }
    if (!this.auth.isAdmin()) {
      await this.auth.signOut();
      this.busy.set(false);
      this.error.set('NOT_ADMIN');
      return;
    }
    this.busy.set(false);
    await this.router.navigateByUrl(this.target());
  }

  protected async forgot(): Promise<void> {
    this.error.set(null);
    this.resetSent.set(false);
    if (!this.email().trim()) {
      this.error.set('INVALID_EMAIL');
      return;
    }
    this.busy.set(true);
    const res = await this.auth.sendPasswordReset(this.email());
    this.busy.set(false);
    if (res.ok) this.resetSent.set(true);
    else this.error.set(res.error);
  }
}
