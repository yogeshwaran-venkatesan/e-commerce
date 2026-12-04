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

// ── order messages (business-initiated → approved UTILITY templates) ─────────────
export const ORDER_TEMPLATE_KEYS = ['orderPlaced', 'orderStatus', 'ownerNewOrder', 'ownerOrderUpdate', 'returnUpdate', 'backInStock'] as const;
export type OrderTemplateKey = (typeof ORDER_TEMPLATE_KEYS)[number];

export interface OrderTemplate {
  name: string;
  /** Meta language code per shopper language, e.g. {"en":"en","ta":"ta","ml":"ml"}; falls back to "en". */
  languages: Partial<Record<'en' | 'ta' | 'ml', string>>;
}

/**
 * shop_secrets.whatsapp.orderTemplates = {
 *   "orderPlaced":   {"name":"order_placed",    "languages":{"en":"en","ta":"ta"}},
 *   "orderStatus":   {"name":"order_status",    "languages":{"en":"en"}},
 *   "ownerNewOrder": {"name":"owner_new_order", "languages":{"en":"en"}} }
 */
export function parseOrderTemplates(raw: unknown): Partial<Record<OrderTemplateKey, OrderTemplate>> {
  const out: Partial<Record<OrderTemplateKey, OrderTemplate>> = {};
  if (!raw || typeof raw !== 'object') return out;
  const t = (raw as Record<string, unknown>)['orderTemplates'];
  if (!t || typeof t !== 'object') return out;
  for (const key of ORDER_TEMPLATE_KEYS) {
    const v = (t as Record<string, unknown>)[key];
    if (!v || typeof v !== 'object') continue;
    const name = (v as Record<string, unknown>)['name'];
    if (typeof name !== 'string' || !/^[a-z0-9_]{1,512}$/.test(name)) continue;
    const langsRaw = (v as Record<string, unknown>)['languages'];
    const languages: OrderTemplate['languages'] = {};
    if (langsRaw && typeof langsRaw === 'object') {
      for (const l of ['en', 'ta', 'ml'] as const) {
        const code = (langsRaw as Record<string, unknown>)[l];
        if (typeof code === 'string' && /^[a-z]{2,3}(_[A-Z]{2})?$/.test(code)) languages[l] = code;
      }
    }
    out[key] = { name, languages };
  }
  return out;
}

/** Sends one approved template with body parameters ({{1}}, {{2}}, …). */
export async function sendWhatsappTemplate(
  settings: WhatsappSettings,
  toE164: string,
  template: { name: string; language: string },
  params: string[],
  deps: SendDeps,
): Promise<void> {
  if (settings.provider === 'log') {
    if (!deps.allowLogProvider) throw new WhatsappSendError('log provider is disabled in this environment');
    deps.log(`[DEV WHATSAPP] ${maskPhone(toE164)} ${template.name}(${template.language}) ${JSON.stringify(params)}`);
    return;
  }
  const url = `https://graph.facebook.com/${settings.graphApiVersion}/${settings.phoneNumberId}/messages`;
  const res = await deps.fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${settings.accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: toE164.replace(/^\+/, ''),
      type: 'template',
      template: {
        name: template.name,
        language: { code: template.language },
        components: [{ type: 'body', parameters: params.map((p) => ({ type: 'text', text: p.slice(0, 200) })) }],
      },
    }),
  });
  if (!res.ok) {
    const text = (await res.text().catch(() => '')).slice(0, 300);
    throw new WhatsappSendError(`WhatsApp API ${res.status}: ${text}`);
  }
}
