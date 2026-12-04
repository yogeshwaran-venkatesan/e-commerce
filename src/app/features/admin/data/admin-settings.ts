import { Injectable, inject, signal } from '@angular/core';
import type { ShopConfig } from '../../../core/config/shop-config.model';
import { AdminContext } from './admin-context';

/**
 * Data for the OWNER-only pages: shop settings (admin-settings Edge Function) and the team
 * (admin-staff Edge Function). Validation rules below mirror
 * supabase/functions/_shared/shop-config.schema.ts so the owner sees field errors before saving;
 * the Edge Function validates everything again (the client checks are UX only).
 */

/** Sections the owner may replace (admin-settings OWNER_SECTIONS). */
export type OwnerSection = 'name' | 'tagline' | 'contact' | 'social' | 'payments' | 'shipping' | 'returns' | 'features' | 'auth' | 'i18n' | 'seo' | 'business';
export type SettingsPatch = Partial<Record<OwnerSection, unknown>>;

export interface TeamMember {
  userId: string;
  email: string | null;
  role: 'owner' | 'staff' | string;
  createdAt: string;
}

/** Max staff per shop (admin-staff MAX_STAFF). */
export const MAX_STAFF = 20;

// ---- Field rules (copied from the zod schema; browser code must not import zod) ----
export const PHONE_PATTERN = /^\+?[0-9 -]{6,20}$/;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** International format, digits only, e.g. 919876543210. */
export const WHATSAPP_PATTERN = /^[1-9][0-9]{7,14}$/;
export const HTTPS_URL_PATTERN = /^https:\/\/[^\s"'<>]+$/;
export const MAP_EMBED_PATTERN = /^https:\/\/www\.google\.com\/maps\/embed\?[^\s"'<>]+$/;
export const RAZORPAY_KEY_PATTERN = /^rzp_(test|live)_[A-Za-z0-9]{8,32}$/;
export const PINCODE_PATTERN = /^[1-9][0-9]{2,5}$/;
export const SHIPPING_ID_PATTERN = /^[a-z0-9-]{1,30}$/;
export const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const MAX_PINCODES = 2000;
export const MAX_PAISE = 100_000_000;

/** Razorpay key id: empty (not set up) or rzp_<mode>_… matching the chosen mode. */
export function razorpayKeyValid(keyId: string, mode: 'test' | 'live'): boolean {
  return keyId === '' || (RAZORPAY_KEY_PATTERN.test(keyId) && keyId.startsWith(`rzp_${mode}_`));
}

/** "682, 600017\n641" → list + the entries that are not 3–6 digit pincodes/prefixes. */
export function parsePincodes(text: string): { list: string[]; invalid: string[] } {
  const parts = text
    .split(/[\s,;]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const list = [...new Set(parts.filter((p) => PINCODE_PATTERN.test(p)))];
  return { list, invalid: parts.filter((p) => !PINCODE_PATTERN.test(p)) };
}

/** Whole number in [min, max] typed in a field; null otherwise. */
export function parseWhole(input: string | number | null | undefined, min: number, max: number): number | null {
  const s = String(input ?? '').trim();
  if (!/^\d{1,3}$/.test(s)) return null;
  const n = Number(s);
  return n >= min && n <= max ? n : null;
}

/** A shipping option id that is unique among `taken`, derived from the English label. */
export function shippingOptionId(label: string, taken: readonly string[]): string {
  const base =
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 24)
      .replace(/-+$/g, '') || 'option';
  let id = base;
  for (let i = 2; taken.includes(id); i++) id = `${base}-${i}`;
  return id;
}

/** True when `issues` (server or client paths like "contact.whatsapp") touch `path`. */
export function hasIssue(issues: readonly string[], path: string): boolean {
  return issues.some((i) => i === path || i.startsWith(path + '.'));
}

/** Indian states and union territories (value = name printed on invoices; key = i18n label). */
export const INDIAN_STATES: readonly { code: string; name: string }[] = [
  { code: 'AN', name: 'Andaman and Nicobar Islands' },
  { code: 'AP', name: 'Andhra Pradesh' },
  { code: 'AR', name: 'Arunachal Pradesh' },
  { code: 'AS', name: 'Assam' },
  { code: 'BR', name: 'Bihar' },
  { code: 'CH', name: 'Chandigarh' },
  { code: 'CT', name: 'Chhattisgarh' },
  { code: 'DH', name: 'Dadra and Nagar Haveli and Daman and Diu' },
  { code: 'DL', name: 'Delhi' },
  { code: 'GA', name: 'Goa' },
  { code: 'GJ', name: 'Gujarat' },
  { code: 'HR', name: 'Haryana' },
  { code: 'HP', name: 'Himachal Pradesh' },
  { code: 'JK', name: 'Jammu and Kashmir' },
  { code: 'JH', name: 'Jharkhand' },
  { code: 'KA', name: 'Karnataka' },
  { code: 'KL', name: 'Kerala' },
  { code: 'LA', name: 'Ladakh' },
  { code: 'LD', name: 'Lakshadweep' },
  { code: 'MP', name: 'Madhya Pradesh' },
  { code: 'MH', name: 'Maharashtra' },
  { code: 'MN', name: 'Manipur' },
  { code: 'ML', name: 'Meghalaya' },
  { code: 'MZ', name: 'Mizoram' },
  { code: 'NL', name: 'Nagaland' },
  { code: 'OD', name: 'Odisha' },
  { code: 'PY', name: 'Puducherry' },
  { code: 'PB', name: 'Punjab' },
  { code: 'RJ', name: 'Rajasthan' },
  { code: 'SK', name: 'Sikkim' },
  { code: 'TN', name: 'Tamil Nadu' },
  { code: 'TG', name: 'Telangana' },
  { code: 'TR', name: 'Tripura' },
  { code: 'UP', name: 'Uttar Pradesh' },
  { code: 'UK', name: 'Uttarakhand' },
  { code: 'WB', name: 'West Bengal' },
];

const ADMIN_ERROR_CODES = new Set(['FORBIDDEN', 'OWNER_ONLY', 'DUPLICATE', 'INVALID_INPUT', 'NETWORK', 'RATE_LIMITED', 'UNKNOWN', 'UNAUTHORIZED', 'NOT_FOUND']);
const PAGE_ERROR_CODES = new Set(['ALREADY_MEMBER', 'TEAM_FULL', 'NOT_STAFF', 'STAFF_FAILED', 'INVALID_SETTINGS', 'NOT_EDITABLE', 'SETTINGS_FAILED']);

/** Translation key for an error code from these pages' Edge Functions. */
export function settingsErrorKey(code: string): string {
  if (PAGE_ERROR_CODES.has(code)) return `adminSettings.errors.${code}`;
  if (ADMIN_ERROR_CODES.has(code)) return `admin.errors.${code}`;
  return 'admin.errors.UNKNOWN';
}

export type SaveOutcome = { ok: true } | { ok: false; error: string; issues: string[] };

/**
 * The shop config being edited on /admin/settings (one per page). Each section saves its own
 * whole section; the returned config replaces `config` so other sections see the saved values.
 */
@Injectable()
export class AdminSettingsStore {
  private readonly ctx = inject(AdminContext);
  readonly config = signal<ShopConfig | null>(null);
  readonly state = signal<'loading' | 'ready' | 'error'>('loading');

  async load(): Promise<void> {
    this.state.set('loading');
    try {
      const { data, error } = await (await this.ctx.db()).from('shops').select('config').eq('id', this.ctx.shopId()).single();
      if (error || !data?.config) throw error ?? new Error('no config');
      this.config.set(data.config as ShopConfig);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  async save(settings: SettingsPatch): Promise<SaveOutcome> {
    const res = await this.ctx.invoke<{ config: ShopConfig }>('admin-settings', { shopId: this.ctx.shopId(), settings });
    if (!res.ok) return { ok: false, error: res.error, issues: res.issues ?? [] };
    if (res.data?.config) this.config.set(res.data.config);
    return { ok: true };
  }
}

/** The shop's team (owner only). */
@Injectable({ providedIn: 'root' })
export class AdminStaffApi {
  private readonly ctx = inject(AdminContext);

  async list() {
    const res = await this.ctx.invoke<{ team: TeamMember[] }>('admin-staff', { shopId: this.ctx.shopId(), action: 'list' });
    return res.ok ? { ok: true as const, team: res.data.team ?? [] } : res;
  }

  add(email: string) {
    return this.ctx.invoke<{ invited: boolean }>('admin-staff', { shopId: this.ctx.shopId(), action: 'add', email });
  }

  remove(userId: string) {
    return this.ctx.invoke<{ removed: true }>('admin-staff', { shopId: this.ctx.shopId(), action: 'remove', userId });
  }
}
