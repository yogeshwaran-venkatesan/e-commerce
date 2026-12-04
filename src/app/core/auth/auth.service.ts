import { DOCUMENT, Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import type { AuthError, Session } from '@supabase/supabase-js';
import { ShopConfigService } from '../config/shop-config.service';
import { SupabaseService } from '../supabase/supabase.service';
import type { Customer } from '../models/commerce';
import { toCustomer, type CustomerRow } from '../data/mappers';
import { normalizePhone } from '../../../../supabase/functions/_shared/phone';

/**
 * Same rule as Supabase Auth (minimum_password_length 8 + password_requirements letters_digits):
 * 8–72 characters with at least one letter and one digit. Checked here for instant feedback;
 * Supabase enforces it again (and hashes passwords with bcrypt — we never see or store them).
 */
export function isStrongPassword(pw: string): boolean {
  return pw.length >= 8 && pw.length <= 72 && /[A-Za-z]/.test(pw) && /[0-9]/.test(pw);
}

/** Stable error codes; the UI translates them (keys: auth.errors.<CODE>). */
export type AuthErrorCode =
  | 'METHOD_DISABLED'
  | 'INVALID_CREDENTIALS'
  | 'EMAIL_NOT_CONFIRMED'
  | 'WEAK_PASSWORD'
  | 'USER_EXISTS'
  | 'INVALID_EMAIL'
  | 'INVALID_PHONE'
  | 'INVALID_CODE'
  | 'RATE_LIMITED'
  | 'NOT_AVAILABLE'
  | 'NETWORK'
  | 'UNKNOWN';

export type AuthResult<T = void> = { ok: true; value: T } | { ok: false; error: AuthErrorCode; retryAfterSeconds?: number };

const ok = <T>(value: T): AuthResult<T> => ({ ok: true, value });
const fail = <T>(error: AuthErrorCode, retryAfterSeconds?: number): AuthResult<T> => ({ ok: false, error, retryAfterSeconds });

/** Maps Supabase Auth errors to our codes (pure; unit-tested). */
export function mapAuthError(e: Pick<AuthError, 'code' | 'status' | 'message'> | null | undefined): AuthErrorCode {
  if (!e) return 'UNKNOWN';
  switch (e.code) {
    case 'invalid_credentials':
      return 'INVALID_CREDENTIALS';
    case 'email_not_confirmed':
      return 'EMAIL_NOT_CONFIRMED';
    case 'weak_password':
      return 'WEAK_PASSWORD';
    case 'user_already_exists':
    case 'email_exists':
    case 'phone_exists':
      return 'USER_EXISTS';
    case 'email_address_invalid':
    case 'validation_failed':
      return 'INVALID_EMAIL';
    case 'otp_expired':
    case 'otp_disabled':
      return 'INVALID_CODE';
    case 'over_request_rate_limit':
    case 'over_sms_send_rate_limit':
    case 'over_email_send_rate_limit':
      return 'RATE_LIMITED';
    case 'phone_provider_disabled':
    case 'email_provider_disabled':
    case 'signup_disabled':
    case 'hook_timeout':
    case 'hook_payload_invalid_content_type':
      return 'NOT_AVAILABLE';
  }
  if (e.status === 429) return 'RATE_LIMITED';
  if (e.status === 0 || /fetch|network/i.test(e.message ?? '')) return 'NETWORK';
  return 'UNKNOWN';
}

export type AdminRole = 'owner' | 'staff';

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

/**
 * Customer + admin authentication.
 *  • Email + password and WhatsApp OTP — each offered only if the shop's config enables it
 *    (`auth.methods`). Admin sign-in always uses email + password.
 *  • After any sign-in the user is joined to THIS shop as a customer (ensure_customer RPC)
 *    and their admin role for this shop is checked.
 * Browser-only: on the server there is never a session (account/admin/checkout pages
 * render client-side).
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly supabase = inject(SupabaseService);
  private readonly shop = inject(ShopConfigService);
  private readonly doc = inject(DOCUMENT);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly _session = signal<Session | null>(null);
  private readonly _customer = signal<Customer | null>(null);
  private readonly _adminRole = signal<AdminRole | null>(null);
  private readyResolve!: () => void;

  /** Resolves once the stored session (if any) has been restored and profile loaded. */
  readonly ready: Promise<void> = new Promise((r) => (this.readyResolve = r));

  readonly session = this._session.asReadonly();
  readonly user = computed(() => this._session()?.user ?? null);
  readonly isSignedIn = computed(() => this._session() !== null);
  /** This user's customer record in the CURRENT shop. */
  readonly customer = this._customer.asReadonly();
  /** This user's admin role in the CURRENT shop: 'owner', 'staff' or null. */
  readonly adminRole = this._adminRole.asReadonly();
  /** Is this user an owner/staff admin of the CURRENT shop? */
  readonly isAdmin = computed(() => this._adminRole() !== null);
  readonly isOwner = computed(() => this._adminRole() === 'owner');

  /** Sign-in methods the current shop offers to customers. */
  readonly methods = computed(() => this.shop.config()?.auth.methods ?? { emailPassword: false, whatsappOtp: false });
  readonly guestCheckout = computed(() => this.shop.config()?.auth.guestCheckout ?? false);

  /** Called once from the app initializer. */
  async init(): Promise<void> {
    if (!this.isBrowser || !this.supabase.isConfigured || !this.shop.shopId()) {
      this.readyResolve();
      return;
    }
    const { data } = await (await this.supabase.db()).auth.getSession();
    await this.applySession(data.session);
    this.readyResolve();

    (await this.supabase.db()).auth.onAuthStateChange((event, session) => {
      // Defer: supabase-js forbids awaiting other auth calls inside this callback.
      setTimeout(() => void this.applySession(session, event === 'SIGNED_IN'), 0);
    });
  }

  // ── Email + password ───────────────────────────────────────────────────────
  async signUpWithEmail(input: { email: string; password: string; fullName: string }): Promise<AuthResult<{ needsConfirmation: boolean }>> {
    if (!this.methods().emailPassword) return fail('METHOD_DISABLED');
    const email = input.email.trim().toLowerCase();
    if (!EMAIL.test(email)) return fail('INVALID_EMAIL');
    if (!isStrongPassword(input.password)) return fail('WEAK_PASSWORD');
    const { data, error } = await (await this.supabase.db()).auth.signUp({
      email,
      password: input.password,
      options: {
        data: { full_name: input.fullName.trim().slice(0, 120) },
        emailRedirectTo: `${this.origin()}/account/callback`,
      },
    });
    if (error) return fail(mapAuthError(error));
    // Supabase returns a user with no identities when the email is already registered.
    if (data.user && data.user.identities?.length === 0) return fail('USER_EXISTS');
    return ok({ needsConfirmation: !data.session });
  }

  /** Customer sign-in. Pass `{ asAdmin: true }` from the admin login page (always allowed). */
  async signInWithEmail(emailRaw: string, password: string, opts: { asAdmin?: boolean } = {}): Promise<AuthResult> {
    if (!opts.asAdmin && !this.methods().emailPassword) return fail('METHOD_DISABLED');
    const email = emailRaw.trim().toLowerCase();
    if (!EMAIL.test(email)) return fail('INVALID_EMAIL');
    const { data, error } = await (await this.supabase.db()).auth.signInWithPassword({ email, password });
    if (error) return fail(mapAuthError(error));
    await this.applySession(data.session, true);
    return ok(undefined);
  }

  async sendPasswordReset(emailRaw: string): Promise<AuthResult> {
    const email = emailRaw.trim().toLowerCase();
    if (!EMAIL.test(email)) return fail('INVALID_EMAIL');
    const { error } = await (await this.supabase.db()).auth.resetPasswordForEmail(email, {
      redirectTo: `${this.origin()}/account/reset-password`,
    });
    // Don't reveal whether the email exists: only surface rate limits / outages.
    if (error && ['RATE_LIMITED', 'NETWORK'].includes(mapAuthError(error))) return fail(mapAuthError(error));
    return ok(undefined);
  }

  async updatePassword(newPassword: string): Promise<AuthResult> {
    if (!isStrongPassword(newPassword)) return fail('WEAK_PASSWORD');
    const { error } = await (await this.supabase.db()).auth.updateUser({ password: newPassword });
    return error ? fail(mapAuthError(error)) : ok(undefined);
  }

  // ── WhatsApp OTP ───────────────────────────────────────────────────────────
  /** Step 1: send a code on WhatsApp. Returns the normalised number to show and verify with. */
  async requestWhatsappOtp(phoneRaw: string): Promise<AuthResult<{ phone: string }>> {
    if (!this.methods().whatsappOtp) return fail('METHOD_DISABLED');
    const phone = normalizePhone(phoneRaw);
    if (!phone) return fail('INVALID_PHONE');
    const slug = this.shop.slug();
    if (!slug) return fail('NOT_AVAILABLE');

    // 1a. Register the request with the shop (rate limits + which shop's WhatsApp sender to use).
    const { data, error } = await (await this.supabase.db()).functions.invoke('whatsapp-otp-request', { body: { shop: slug, phone } });
    if (error) {
      const body = await readFunctionError(error);
      const code = body?.error;
      if (code === 'RATE_LIMITED') return fail('RATE_LIMITED', body?.retryAfterSeconds);
      if (code === 'INVALID_PHONE') return fail('INVALID_PHONE');
      if (code === 'METHOD_DISABLED') return fail('METHOD_DISABLED');
      return fail(code ? 'NOT_AVAILABLE' : 'NETWORK');
    }
    const confirmed = (data as { phone?: string })?.phone ?? phone;

    // 1b. Ask Supabase Auth for the code; it calls our hook, which delivers it on WhatsApp.
    const { error: otpError } = await (await this.supabase.db()).auth.signInWithOtp({ phone: confirmed, options: { channel: 'sms' } });
    if (otpError) return fail(mapAuthError(otpError));
    return ok({ phone: confirmed });
  }

  /** Step 2: verify the code the shopper received. */
  async verifyWhatsappOtp(phone: string, code: string): Promise<AuthResult> {
    if (!this.methods().whatsappOtp) return fail('METHOD_DISABLED');
    const normalized = normalizePhone(phone);
    if (!normalized) return fail('INVALID_PHONE');
    if (!/^[0-9]{4,10}$/.test(code.trim())) return fail('INVALID_CODE');
    const { data, error } = await (await this.supabase.db()).auth.verifyOtp({ phone: normalized, token: code.trim(), type: 'sms' });
    if (error) return fail(error.status === 403 || error.status === 400 ? 'INVALID_CODE' : mapAuthError(error));
    await this.applySession(data.session, true);
    return ok(undefined);
  }

  // ── Session ────────────────────────────────────────────────────────────────
  async signOut(): Promise<void> {
    await (await this.supabase.db()).auth.signOut();
    await this.applySession(null);
  }

  /** Update the customer's own name/phone (RLS allows only these columns). */
  async updateProfile(patch: { fullName?: string; phone?: string | null }): Promise<AuthResult> {
    const customer = this._customer();
    if (!customer) return fail('NOT_AVAILABLE');
    const update: Record<string, string | null> = {};
    if (patch.fullName !== undefined) update['full_name'] = patch.fullName.trim().slice(0, 120) || null;
    if (patch.phone !== undefined) {
      const p = patch.phone ? normalizePhone(patch.phone) : null;
      if (patch.phone && !p) return fail('INVALID_PHONE');
      update['phone'] = p;
    }
    const { data, error } = await (await this.supabase.db())
      .from('customers')
      .update(update)
      .eq('id', customer.id)
      .select('id, full_name, email, phone')
      .single();
    if (error) return fail('UNKNOWN');
    this._customer.set(toCustomer(data as CustomerRow));
    return ok(undefined);
  }

  private async applySession(session: Session | null, refreshProfile = false): Promise<void> {
    const prevUser = this._session()?.user.id;
    this._session.set(session);
    if (!session) {
      this._customer.set(null);
      this._adminRole.set(null);
      return;
    }
    if (!refreshProfile && prevUser === session.user.id && this._customer()) return;

    const slug = this.shop.slug();
    const shopId = this.shop.shopId();
    if (!slug || !shopId) return;
    const [customerRes, adminRes] = await Promise.all([
      (await this.supabase.db()).rpc('ensure_customer', { p_shop_slug: slug }),
      (await this.supabase.db()).rpc('my_admin_role', { p_shop_id: shopId }),
    ]);
    this._customer.set(customerRes.error || !customerRes.data ? null : toCustomer(customerRes.data as CustomerRow));
    this._adminRole.set(adminRes.data === 'owner' || adminRes.data === 'staff' ? adminRes.data : null);
  }

  private origin(): string {
    return this.doc.location?.origin ?? '';
  }
}

/** Edge Function errors carry the JSON body in error.context (a Response). */
async function readFunctionError(error: unknown): Promise<{ error?: string; retryAfterSeconds?: number } | null> {
  const ctx = (error as { context?: unknown })?.context;
  if (ctx && typeof (ctx as Response).json === 'function') {
    try {
      return await (ctx as Response).clone().json();
    } catch {
      return null;
    }
  }
  return null;
}
