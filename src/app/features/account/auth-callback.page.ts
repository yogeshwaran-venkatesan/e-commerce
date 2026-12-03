import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Meta } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideLoaderCircle } from '@lucide/angular';
import { AuthService, type AuthErrorCode } from '../../core/auth/auth.service';
import { CatalogStore } from '../../core/stores/catalog.store';

/**
 * Route "/account/callback" — where the "confirm your email" link lands. supabase-js
 * reads the session from the URL (detectSessionInUrl); we wait for it, then go to the account.
 */
@Component({
  selector: 'app-auth-callback-page',
  imports: [RouterLink, TranslatePipe, LucideLoaderCircle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-md px-4 py-16 text-center">
      @if (failed()) {
        <h1 class="font-heading text-xl font-semibold text-ink">{{ 'storefront.auth.linkExpired' | translate }}</h1>
        <a routerLink="/account/login" class="mt-6 inline-flex h-11 items-center rounded-btn bg-primary px-6 text-sm font-semibold text-primary-contrast hover:opacity-90">{{ 'storefront.account.login' | translate }}</a>
      } @else {
        <svg lucideLoaderCircle [size]="28" class="mx-auto animate-spin text-primary"></svg>
        <p class="mt-4 text-sm text-muted">{{ 'storefront.auth.signingIn' | translate }}</p>
      }
    </div>
  `,
})
export class AuthCallbackPage {
  protected readonly failed = signal(false);

  constructor() {
    const meta = inject(Meta);
    meta.updateTag({ name: 'robots', content: 'noindex' });
    inject(DestroyRef).onDestroy(() => meta.removeTag("name='robots'"));
    void inject(CatalogStore).ensureCategories();
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    const auth = inject(AuthService);
    const router = inject(Router);
    void auth.ready.then(async () => {
      // The URL session is applied asynchronously; give it a moment.
      for (let i = 0; i < 20 && !auth.isSignedIn(); i++) await new Promise((r) => setTimeout(r, 150));
      if (auth.isSignedIn()) await router.navigateByUrl('/account', { replaceUrl: true });
      else this.failed.set(true);
    });
  }
}

/**
 * Route "/account/reset-password" — the "reset your password" email link lands here
 * with a recovery session; the shopper picks a new password.
 */
@Component({
  selector: 'app-reset-password-page',
  imports: [RouterLink, TranslatePipe, LucideLoaderCircle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-md px-4 py-12">
      <section class="rounded-card border border-line bg-surface p-6 sm:p-8">
        <h1 class="font-heading text-2xl font-bold text-ink">{{ 'storefront.auth.newPasswordTitle' | translate }}</h1>
        @if (!ready()) {
          <svg lucideLoaderCircle [size]="24" class="mt-6 animate-spin text-primary"></svg>
        } @else if (!auth.isSignedIn()) {
          <p class="mt-4 text-sm text-muted">{{ 'storefront.auth.linkExpired' | translate }}</p>
          <a routerLink="/account/login" class="mt-6 inline-flex h-11 items-center rounded-btn bg-primary px-6 text-sm font-semibold text-primary-contrast hover:opacity-90">{{ 'storefront.account.login' | translate }}</a>
        } @else if (done()) {
          <p class="mt-4 rounded-btn bg-success/10 p-3 text-sm text-ink" role="status">{{ 'storefront.auth.passwordUpdated' | translate }}</p>
          <a routerLink="/account" class="mt-6 inline-flex h-11 items-center rounded-btn bg-primary px-6 text-sm font-semibold text-primary-contrast hover:opacity-90">{{ 'storefront.account.title.account' | translate }}</a>
        } @else {
          <form class="mt-6 space-y-4" novalidate (submit)="save($event, pw.value)">
            <div>
              <label for="reset-pw" class="text-sm font-medium text-ink">{{ 'storefront.auth.newPassword' | translate }}</label>
              <input #pw id="reset-pw" type="password" autocomplete="new-password" minlength="8" maxlength="72" class="mt-1.5 block h-11 w-full rounded-btn border border-line bg-surface px-3 text-sm text-ink focus:outline-2 focus:outline-primary" />
              <p class="mt-1 text-xs text-muted">{{ 'storefront.auth.passwordHint' | translate }}</p>
            </div>
            @if (error(); as e) {
              <p class="rounded-btn bg-danger/10 p-2.5 text-sm text-danger" role="alert">{{ 'storefront.auth.errors.' + e | translate }}</p>
            }
            <button type="submit" class="inline-flex h-11 w-full items-center justify-center gap-2 rounded-btn bg-primary text-sm font-semibold text-primary-contrast hover:opacity-90 disabled:opacity-60" [disabled]="busy()">
              {{ 'storefront.account.save' | translate }}
            </button>
          </form>
        }
      </section>
    </div>
  `,
})
export class ResetPasswordPage {
  protected readonly auth = inject(AuthService);
  protected readonly ready = signal(false);
  protected readonly busy = signal(false);
  protected readonly done = signal(false);
  protected readonly error = signal<AuthErrorCode | null>(null);

  constructor() {
    const meta = inject(Meta);
    meta.updateTag({ name: 'robots', content: 'noindex' });
    inject(DestroyRef).onDestroy(() => meta.removeTag("name='robots'"));
    void inject(CatalogStore).ensureCategories();
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    void this.auth.ready.then(async () => {
      for (let i = 0; i < 20 && !this.auth.isSignedIn(); i++) await new Promise((r) => setTimeout(r, 150));
      this.ready.set(true);
    });
  }

  protected async save(event: Event, password: string): Promise<void> {
    event.preventDefault();
    this.busy.set(true);
    this.error.set(null);
    try {
      const r = await this.auth.updatePassword(password);
      if (r.ok) this.done.set(true);
      else this.error.set(r.error);
    } finally {
      this.busy.set(false);
    }
  }
}
