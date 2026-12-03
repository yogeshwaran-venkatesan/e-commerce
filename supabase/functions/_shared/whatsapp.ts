/**
 * WhatsApp OTP delivery — provider adapters. Each shop sends from its OWN
 * WhatsApp sender; settings live in shop_secrets.whatsapp (service role only).
 *
 * Providers:
 *  • "meta" — Meta WhatsApp Cloud API with an approved AUTHENTICATION template.
 *  • "log"  — DEV ONLY: writes the OTP to the Edge Function log. Refused unless the
 *             function env has ALLOW_LOG_OTP_PROVIDER=true.
 * Add MSG91 / Gupshup / Twilio later by adding a case here.
 */
import { maskPhone } from './phone.ts';

export type WhatsappSettings =
  | {
      provider: 'meta';
      phoneNumberId: string;
      accessToken: string;
      templateName: string;
      templateLanguage: string;
      graphApiVersion: string;
      /** Authentication templates with a "Copy code" button need the code passed to the button too. */
      copyCodeButton: boolean;
    }
  | { provider: 'log' };

export function parseWhatsappSettings(raw: unknown): WhatsappSettings | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r['provider'] === 'log') return { provider: 'log' };
  if (r['provider'] === 'meta') {
    const s = (k: string) => (typeof r[k] === 'string' && (r[k] as string).trim() ? (r[k] as string).trim() : null);
    const phoneNumberId = s('phoneNumberId');
    const accessToken = s('accessToken');
    const templateName = s('templateName');
    if (!phoneNumberId || !/^[0-9]{5,30}$/.test(phoneNumberId) || !accessToken || !templateName) return null;
    const version = s('graphApiVersion') ?? 'v23.0';
    if (!/^v[0-9]{1,3}\.[0-9]$/.test(version)) return null;
    return {
      provider: 'meta',
      phoneNumberId,
      accessToken,
      templateName,
      templateLanguage: s('templateLanguage') ?? 'en',
      graphApiVersion: version,
      copyCodeButton: r['copyCodeButton'] !== false,
    };
  }
  return null;
}

export interface SendDeps {
  fetch: typeof fetch;
  allowLogProvider: boolean;
  log: (msg: string) => void;
}

export class WhatsappSendError extends Error {}

export async function sendWhatsappOtp(settings: WhatsappSettings, toE164: string, otp: string, deps: SendDeps): Promise<void> {
  if (settings.provider === 'log') {
    if (!deps.allowLogProvider) throw new WhatsappSendError('log provider is disabled in this environment');
    deps.log(`[DEV OTP] ${maskPhone(toE164)} → ${otp}`);
    return;
  }

  const components: unknown[] = [{ type: 'body', parameters: [{ type: 'text', text: otp }] }];
  if (settings.copyCodeButton) {
    components.push({ type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: otp }] });
  }

  const url = `https://graph.facebook.com/${settings.graphApiVersion}/${settings.phoneNumberId}/messages`;
  const res = await deps.fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${settings.accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: toE164.replace(/^\+/, ''),
      type: 'template',
      template: { name: settings.templateName, language: { code: settings.templateLanguage }, components },
    }),
  });
  if (!res.ok) {
    // Never include the token or OTP in errors/logs.
    const text = (await res.text().catch(() => '')).slice(0, 300);
    throw new WhatsappSendError(`WhatsApp API ${res.status}: ${text}`);
  }
}
