import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, computed, effect, inject, input, signal } from '@angular/core';
import { DatePipe, isPlatformBrowser } from '@angular/common';
import { Meta, Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { LucideEye, LucideEyeOff, LucideLoaderCircle, LucideMail, LucideMessageCircle, LucidePackage } from '@lucide/angular';
import { AuthService, type AuthErrorCode } from '../../core/auth/auth.service';
import { ShopConfigService } from '../../core/config/shop-config.service';
import { LanguageService } from '../../core/i18n/language.service';
import { CatalogStore } from '../../core/stores/catalog.store';
import { CheckoutStore, type GuestOrderRef } from '../../core/stores/checkout.store';

type Method = 'email' | 'whatsapp';
type EmailMode = 'signin' | 'signup' | 'forgot';

/** Only same-site paths are allowed as a return URL (no open redirect). */
export function safeReturnUrl(url: string | null | undefined, fallback = '/account'): string {
  if (!url || !url.startsWith('/') || url.startsWith('//') || url.startsWith('/\\') || url.length > 300) return fallback;
  return url;
}

/**
 * Route "/account/login" — customer sign-in for every skin. Offers the shop's enabled
 * methods (config `auth.methods`): email + password (sign in, create account, forgot
 * password) and WhatsApp code. `?mode=signup` opens "create account"; `?returnUrl=`
 * (same-site only) is where to go afterwards. Also lists guest orders placed on this device.
 */
@Component({
  selector: 'app-login-page',
  imports: [RouterLink, DatePipe, TranslatePipe, LucideEye, LucideEyeOff, LucideLoaderCircle, LucideMail, LucideMessageCircle, LucidePackage],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .field {
      display: block;
      width: 100%;
      height: 2.75rem;
      border-radius: var(--radius-button);
      border: 1px solid var(--border);
      background: var(--surface);
      padding: 0 0.75rem;
      font-size: 0.875rem;
      color: var(--text);
    }
    .field:focus {
      outline: 2px solid var(--primary);
      outline-offset: -1px;
    }
  `,
  template: `
    <div class="mx-auto max-w-md px-4 py-10 sm:py-14">
      <section class="rounded-card border border-line bg-surface p-6 shadow-sm sm:p-8">
        <h1 class="font-heading text-2xl font-bold text-ink">
          {{ (method() === 'email' && emailMode() === 'signup' ? 'storefront.account.title.signup' : emailMode() === 'forgot' ? 'storefront.auth.forgotTitle' : 'storefront.account.title.signin') | translate }}
        </h1>
        <p class="mt-1 text-sm text-muted">{{ 'storefront.auth.subtitle' | translate: { shop: shopName() } }}</p>

        @if (methods().emailPassword && methods().whatsappOtp) {
          <div class="mt-6 grid grid-cols-2 gap-1 rounded-btn bg-canvas p-1" role="tablist" [attr.aria-label]="'storefront.auth.method' | translate">
            <button type="button" role="tab" [attr.aria-selected]="method() === 'email'" class="inline-flex h-9 items-center justify-center gap-2 rounded-btn text-sm font-semibold transition-colors" [class]="method() === 'email' ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'" (click)="switchMethod('email')">
              <svg lucideMail [size]="15"></svg>{{ 'storefront.auth.email' | translate }}
            </button>
            <button type="button" role="tab" [attr.aria-selected]="method() === 'whatsapp'" class="inline-flex h-9 items-center justify-center gap-2 rounded-btn text-sm font-semibold transition-colors" [class]="method() === 'whatsapp' ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'" (click)="switchMethod('whatsapp')">
              <svg lucideMessageCircle [size]="15"></svg>{{ 'storefront.auth.whatsapp' | translate }}
            </button>
          </div>
        }

        @if (!methods().emailPassword && !methods().whatsappOtp) {
          <p class="mt-6 text-sm text-muted">{{ 'storefront.auth.noMethods' | translate }}</p>
        } @else if (method() === 'email') {
          @if (notice(); as n) {
            <p class="mt-6 rounded-btn bg-success/10 p-3 text-sm text-ink" role="status">{{ n | translate }}</p>
          }
          <form class="mt-6 space-y-4" novalidate (submit)="submitEmail($event)">
            @if (emailMode() === 'signup') {
              <div>
                <label for="auth-name" class="text-sm font-medium text-ink">{{ 'storefront.checkout.fields.fullName' | translate }}</label>
                <input id="auth-name" name="name" class="field mt-1.5" autocomplete="name" maxlength="100" required />
              </div>
            }
            <div>
              <label for="auth-email" class="text-sm font-medium text-ink">{{ 'storefront.checkout.fields.email' | translate }}</label>
              <input id="auth-email" name="email" type="email" class="field mt-1.5" autocomplete="email" maxlength="254" required />
            </div>
            @if (emailMode() !== 'forgot') {
              <div>
                <div class="flex items-center justify-between">
                  <label for="auth-password" class="text-sm font-medium text-ink">{{ 'storefront.auth.password' | translate }}</label>
                  @if (emailMode() === 'signin') {
                    <button type="button" class="text-xs font-semibold text-primary hover:underline" (click)="setEmailMode('forgot')">{{ 'storefront.auth.forgot' | translate }}</button>
                  }
                </div>
                <div class="relative mt-1.5">
                  <input
                    id="auth-password"
                    name="password"
                    [type]="showPassword() ? 'text' : 'password'"
                    class="field pr-11"
                    [attr.autocomplete]="emailMode() === 'signup' ? 'new-password' : 'current-password'"
                    minlength="8"
                    maxlength="72"
                    required
                  />
                  <button type="button" class="absolute right-1 top-1 grid size-9 place-items-center rounded-btn text-muted hover:text-ink" [attr.aria-label]="(showPassword() ? 'storefront.auth.hidePassword' : 'storefront.auth.showPassword') | translate" [attr.aria-pressed]="showPassword()" (click)="showPassword.set(!showPassword())">
                    @if (showPassword()) {
                      <svg lucideEyeOff [size]="17"></svg>
                    } @else {
                      <svg lucideEye [size]="17"></svg>
                    }
                  </button>
                </div>
                @if (emailMode() === 'signup') {
                  <p class="mt-1 text-xs text-muted">{{ 'storefront.auth.passwordHint' | translate }}</p>
                }
              </div>
            }
            @if (error(); as e) {
              <p class="rounded-btn bg-danger/10 p-2.5 text-sm text-danger" role="alert">{{ 'storefront.auth.errors.' + e | translate }}</p>
            }
            <button type="submit" class="inline-flex h-11 w-full items-center justify-center gap-2 rounded-btn bg-primary text-sm font-semibold text-primary-contrast hover:opacity-90 disabled:opacity-60" [disabled]="busy()">
              @if (busy()) {
                <svg lucideLoaderCircle [size]="17" class="animate-spin"></svg>
              }
              {{ (emailMode() === 'signup' ? 'storefront.auth.createAccount' : emailMode() === 'forgot' ? 'storefront.auth.sendReset' : 'storefront.account.login') | translate }}
            </button>
          </form>
          <p class="mt-5 text-center text-sm text-muted">
            @if (emailMode() === 'signin') {
              {{ 'storefront.auth.noAccount' | translate }}
              <button type="button" class="font-semibold text-primary hover:underline" (click)="setEmailMode('signup')">{{ 'storefront.account.signup' | translate }}</button>
            } @else {
              <button type="button" class="font-semibold text-primary hover:underline" (click)="setEmailMode('signin')">{{ 'storefront.auth.backToSignIn' | translate }}</button>
            }
          </p>
        } @else {
          <!-- WhatsApp code -->
          @if (!otpPhone()) {
            <form class="mt-6 space-y-4" novalidate (submit)="requestOtp($event, phoneInput.value)">
              <div>
                <label for="auth-phone" class="text-sm font-medium text-ink">{{ 'storefront.auth.whatsappNumber' | translate }}</label>
                <input #phoneInput id="auth-phone" type="tel" inputmode="tel" class="field mt-1.5" autocomplete="tel" maxlength="20" placeholder="98765 43210" required />
              </div>
              @if (error(); as e) {
                <p class="rounded-btn bg-danger/10 p-2.5 text-sm text-danger" role="alert">{{ 'storefront.auth.errors.' + e | translate: { seconds: retryAfter() } }}</p>
              }
              <button type="submit" class="inline-flex h-11 w-full items-center justify-center gap-2 rounded-btn bg-primary text-sm font-semibold text-primary-contrast hover:opacity-90 disabled:opacity-60" [disabled]="busy()">
                @if (busy()) {
                  <svg lucideLoaderCircle [size]="17" class="animate-spin"></svg>
                }
                {{ 'storefront.auth.sendCode' | translate }}
              </button>
            </form>
          } @else {
            <form class="mt-6 space-y-4" novalidate (submit)="verifyOtp($event, codeInput.value)">
              <p class="text-sm text-muted">{{ 'storefront.auth.codeSent' | translate: { phone: otpPhone() } }}</p>
              <div>
                <label for="auth-code" class="text-sm font-medium text-ink">{{ 'storefront.auth.code' | translate }}</label>
                <input #codeInput id="auth-code" inputmode="numeric" autocomplete="one-time-code" class="field mt-1.5 tracking-[0.4em]" maxlength="10" required />
              </div>
              @if (error(); as e) {
                <p class="rounded-btn bg-danger/10 p-2.5 text-sm text-danger" role="alert">{{ 'storefront.auth.errors.' + e | translate: { seconds: retryAfter() } }}</p>
              }
              <button type="submit" class="inline-flex h-11 w-full items-center justify-center gap-2 rounded-btn bg-primary text-sm font-semibold text-primary-contrast hover:opacity-90 disabled:opacity-60" [disabled]="busy()">
                @if (busy()) {
                  <svg lucideLoaderCircle [size]="17" class="animate-spin"></svg>
                }
                {{ 'storefront.auth.verify' | translate }}
              </button>
              <button type="button" class="w-full text-center text-sm font-semibold text-primary hover:underline" (click)="otpPhone.set(null); error.set(null)">{{ 'storefront.auth.changeNumber' | translate }}</button>
            </form>
          }
        }
      </section>

      @if (guestOrders().length) {
        <section class="mt-6 rounded-card border border-line bg-surface p-5" aria-labelledby="guest-orders">
          <h2 id="guest-orders" class="flex items-center gap-2 text-sm font-semibold text-ink"><svg lucidePackage [size]="16"></svg>{{ 'storefront.auth.deviceOrders' | translate }}</h2>
          <ul class="mt-3 divide-y divide-line text-sm">
            @for (o of guestOrders(); track o.id) {
              <li>
                <a [routerLink]="['/checkout/order', o.id]" class="flex justify-between py-2.5 text-ink hover:text-primary">
                  <span class="font-medium">#{{ o.number }}</span>
                  <span class="text-muted">{{ o.createdAt | date: 'mediumDate' }}</span>
                </a>
              </li>
            }
          </ul>
        </section>
      }
    </div>
  `,
})
export class LoginPage {
  readonly returnUrl = input<string | undefined>();
  readonly mode = input<string | undefined>();

  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly shop = inject(ShopConfigService);
  private readonly language = inject(LanguageService);
  private readonly checkout = inject(CheckoutStore);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly methods = this.auth.methods;
  protected readonly shopName = computed(() => this.language.text(this.shop.config()?.name));
  protected readonly chosenMethod = signal<Method | null>(null);
  protected readonly method = computed<Method>(() => this.chosenMethod() ?? (this.methods().emailPassword ? 'email' : 'whatsapp'));
  protected readonly emailMode = signal<EmailMode>('signin');
  protected readonly busy = signal(false);
  protected readonly error = signal<AuthErrorCode | 'NAME_REQUIRED' | null>(null);
  protected readonly retryAfter = signal(60);
  protected readonly notice = signal<string | null>(null);
  protected readonly showPassword = signal(false);
  protected readonly otpPhone = signal<string | null>(null);
  protected readonly guestOrders = signal<GuestOrderRef[]>([]);

  constructor() {
    const title = inject(Title);
    const meta = inject(Meta);
    const translate = inject(TranslateService);
    void inject(CatalogStore).ensureCategories();
    meta.updateTag({ name: 'robots', content: 'noindex' });
    inject(DestroyRef).onDestroy(() => meta.removeTag("name='robots'"));
    effect(() => {
      const cfg = this.shop.config();
      this.language.current();
      if (cfg) title.setTitle(`${translate.instant('storefront.account.title.signin')} | ${this.language.text(cfg.name)}`);
    });
    effect(() => {
      if (this.mode() === 'signup') this.emailMode.set('signup');
    });
    if (this.isBrowser) {
      this.guestOrders.set(this.checkout.guestOrders());
      // Already signed in (e.g. came back with the browser button): go on.
      void this.auth.ready.then(() => {
        if (this.auth.isSignedIn()) void this.done();
      });
    }
  }

  protected switchMethod(m: Method): void {
    this.chosenMethod.set(m);
    this.error.set(null);
    this.notice.set(null);
  }

  protected setEmailMode(m: EmailMode): void {
    this.emailMode.set(m);
    this.error.set(null);
    this.notice.set(null);
  }

  protected async submitEmail(event: Event): Promise<void> {
    event.preventDefault();
    const form = new FormData(event.target as HTMLFormElement);
    const email = String(form.get('email') ?? '');
    const password = String(form.get('password') ?? '');
    const name = String(form.get('name') ?? '');
    this.busy.set(true);
    this.error.set(null);
    this.notice.set(null);
    try {
      const mode = this.emailMode();
      if (mode === 'forgot') {
        const r = await this.auth.sendPasswordReset(email);
        if (r.ok) this.notice.set('storefront.auth.resetSent');
        else this.error.set(r.error);
        return;
      }
      if (mode === 'signup') {
        if (!name.trim()) {
          this.error.set('NAME_REQUIRED');
          return;
        }
        const r = await this.auth.signUpWithEmail({ email, password, fullName: name });
        if (!r.ok) {
          this.error.set(r.error);
          return;
        }
        if (r.value.needsConfirmation) {
          this.emailMode.set('signin');
          this.notice.set('storefront.auth.confirmEmail');
          return;
        }
        await this.done();
        return;
      }
      const r = await this.auth.signInWithEmail(email, password);
      if (r.ok) await this.done();
      else this.error.set(r.error);
    } finally {
      this.busy.set(false);
    }
  }

  protected async requestOtp(event: Event, phone: string): Promise<void> {
    event.preventDefault();
    this.busy.set(true);
    this.error.set(null);
    try {
      const r = await this.auth.requestWhatsappOtp(phone);
      if (r.ok) this.otpPhone.set(r.value.phone);
      else {
        this.retryAfter.set(r.retryAfterSeconds ?? 60);
        this.error.set(r.error);
      }
    } finally {
      this.busy.set(false);
    }
  }

  protected async verifyOtp(event: Event, code: string): Promise<void> {
    event.preventDefault();
    const phone = this.otpPhone();
    if (!phone) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const r = await this.auth.verifyWhatsappOtp(phone, code);
      if (r.ok) await this.done();
      else this.error.set(r.error);
    } finally {
      this.busy.set(false);
    }
  }

  private async done(): Promise<void> {
    await this.router.navigateByUrl(safeReturnUrl(this.returnUrl()), { replaceUrl: true });
  }
}
