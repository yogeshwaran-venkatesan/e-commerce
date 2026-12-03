/**
 * WhatsApp OTP sign-in — pure, unit-tested handlers. The Deno entry points
 * (whatsapp-otp-request/index.ts, auth-send-sms-hook/index.ts) only wire real
 * dependencies (DB, Supabase Auth, fetch) into these functions.
 *
 * Flow:
 *  1. Browser → whatsapp-otp-request {shop, phone}
 *       validate → shop has WhatsApp login on → rate limits → record otp_request
 *     Browser → supabase.auth.signInWithOtp({phone}) (directly, so Supabase's own
 *       per-IP limits and captcha apply to the real shopper, not to this function)
 *  2. Supabase Auth → auth-send-sms-hook {user.phone, sms.otp}   (signed webhook)
 *       find the pending otp_request for that phone → that shop's WhatsApp sender → deliver
 *       (no pending request ⇒ refuse: blocks anyone calling Auth's /otp directly to spam)
 *  3. Browser → supabase.auth.verifyOtp({phone, token, type:'sms'}) → session
 *     → rpc ensure_customer(shop) → customer of this shop.
 */
import { maskPhone, normalizePhone } from './phone.ts';
import type { WhatsappSettings } from './whatsapp.ts';

export const RATE_LIMITS = {
  perPhoneCooldownSeconds: 60,
  perPhonePerHour: 5,
  perIpPerHour: 30,
  /** How long a recorded request can be matched by the hook. */
  pendingWindowSeconds: 300,
} as const;

const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])$/;

export type OtpErrorCode =
  | 'INVALID_INPUT'
  | 'INVALID_PHONE'
  | 'SHOP_NOT_FOUND'
  | 'METHOD_DISABLED'
  | 'RATE_LIMITED'
  | 'OTP_FAILED';

export interface HandlerResult {
  status: number;
  body: Record<string, unknown>;
}

export interface ShopAuthInfo {
  id: string;
  status: string;
  whatsappOtpEnabled: boolean;
}

// ── 1. request ────────────────────────────────────────────────────────────────
export interface OtpRequestDeps {
  getShopBySlug(slug: string): Promise<ShopAuthInfo | null>;
  countRequests(filter: { phone?: string; ip?: string; sinceSeconds: number }): Promise<number>;
  recordRequest(r: { shopId: string; phone: string; ip: string | null }): Promise<void>;
}

const err = (status: number, code: OtpErrorCode, extra: Record<string, unknown> = {}): HandlerResult => ({
  status,
  body: { error: code, ...extra },
});

export async function handleOtpRequest(body: unknown, ip: string | null, deps: OtpRequestDeps): Promise<HandlerResult> {
  if (!body || typeof body !== 'object') return err(400, 'INVALID_INPUT');
  const { shop, phone: rawPhone } = body as Record<string, unknown>;
  if (typeof shop !== 'string' || !SLUG.test(shop)) return err(400, 'INVALID_INPUT');

  const phone = normalizePhone(rawPhone);
  if (!phone) return err(400, 'INVALID_PHONE');

  const shopInfo = await deps.getShopBySlug(shop);
  if (!shopInfo || shopInfo.status !== 'active') return err(404, 'SHOP_NOT_FOUND');
  if (!shopInfo.whatsappOtpEnabled) return err(403, 'METHOD_DISABLED');

  const [lastMinute, lastHour, ipHour] = await Promise.all([
    deps.countRequests({ phone, sinceSeconds: RATE_LIMITS.perPhoneCooldownSeconds }),
    deps.countRequests({ phone, sinceSeconds: 3600 }),
    ip ? deps.countRequests({ ip, sinceSeconds: 3600 }) : Promise.resolve(0),
  ]);
  if (lastMinute > 0) return err(429, 'RATE_LIMITED', { retryAfterSeconds: RATE_LIMITS.perPhoneCooldownSeconds });
  if (lastHour >= RATE_LIMITS.perPhonePerHour || ipHour >= RATE_LIMITS.perIpPerHour) {
    return err(429, 'RATE_LIMITED', { retryAfterSeconds: 3600 });
  }

  await deps.recordRequest({ shopId: shopInfo.id, phone, ip });
  // The browser now calls supabase.auth.signInWithOtp({ phone }) with this exact E.164 number.
  return { status: 200, body: { ok: true, phone } };
}

// ── 2. Send-SMS hook ────────────────────────────────────────────────────────────
export interface SmsHookDeps {
  findPendingRequest(phone: string, withinSeconds: number): Promise<{ id: string; shopId: string } | null>;
  markConsumed(id: string): Promise<void>;
  getShopById(id: string): Promise<ShopAuthInfo | null>;
  getWhatsappSettings(shopId: string): Promise<WhatsappSettings | null>;
  send(settings: WhatsappSettings, phone: string, otp: string): Promise<void>;
  log(msg: string): void;
}

/** Supabase Auth hook error shape. */
const hookErr = (status: number, message: string): HandlerResult => ({
  status,
  body: { error: { http_code: status, message } },
});

export async function handleSendSmsHook(payload: unknown, deps: SmsHookDeps): Promise<HandlerResult> {
  const p = payload as { user?: { phone?: unknown }; sms?: { otp?: unknown } } | null;
  const rawPhone = typeof p?.user?.phone === 'string' ? p.user.phone : '';
  const otp = typeof p?.sms?.otp === 'string' ? p.sms.otp : '';
  const phone = normalizePhone(rawPhone.startsWith('+') ? rawPhone : `+${rawPhone}`);
  if (!phone || !/^[0-9]{4,10}$/.test(otp)) return hookErr(400, 'invalid hook payload');

  const pending = await deps.findPendingRequest(phone, RATE_LIMITS.pendingWindowSeconds);
  if (!pending) {
    deps.log(`OTP refused for ${maskPhone(phone)}: no pending shop request`);
    return hookErr(403, 'Please request the code from the shop website.');
  }

  const shop = await deps.getShopById(pending.shopId);
  if (!shop || shop.status !== 'active' || !shop.whatsappOtpEnabled) return hookErr(403, 'WhatsApp sign-in is not available.');

  const settings = await deps.getWhatsappSettings(pending.shopId);
  if (!settings) {
    deps.log(`OTP not sent: shop ${pending.shopId} has no valid WhatsApp settings`);
    return hookErr(500, 'WhatsApp sign-in is not configured for this shop.');
  }

  try {
    await deps.send(settings, phone, otp);
  } catch (e) {
    deps.log(`OTP send failed for ${maskPhone(phone)}: ${(e as Error).message}`);
    return hookErr(502, 'Could not deliver the code on WhatsApp. Please try again.');
  }
  await deps.markConsumed(pending.id);
  return { status: 200, body: {} };
}
