/**
 * Shop settings edited by the OWNER in the admin panel (pure; unit-tested).
 * The owner replaces whole sections; everything else in the config — slug, branding, theme,
 * layout, storefront credit — is set up by the platform and kept as it is. The merged config
 * must pass the same schema the storefront uses, so a bad edit can never break the shop.
 */
import { shopConfigSchema } from './shop-config.schema.ts';

export const OWNER_SECTIONS = [
  'name',
  'tagline',
  'contact',
  'social',
  'payments',
  'shipping',
  'features',
  'auth',
  'i18n',
  'seo',
  'business',
  'returns',
] as const;
export type OwnerSection = (typeof OWNER_SECTIONS)[number];

export type SettingsResult =
  | { ok: true; config: Record<string, unknown> }
  | { ok: false; error: 'INVALID_INPUT' | 'NOT_EDITABLE' | 'INVALID_SETTINGS'; issues: string[] };

export function applyOwnerSettings(current: unknown, patch: unknown): SettingsResult {
  if (!current || typeof current !== 'object' || Array.isArray(current)) return { ok: false, error: 'INVALID_INPUT', issues: ['current config'] };
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return { ok: false, error: 'INVALID_INPUT', issues: ['(root)'] };
  const keys = Object.keys(patch);
  const locked = keys.filter((k) => !(OWNER_SECTIONS as readonly string[]).includes(k));
  if (locked.length) return { ok: false, error: 'NOT_EDITABLE', issues: locked };
  if (!keys.length) return { ok: false, error: 'INVALID_INPUT', issues: ['(empty)'] };

  const next: Record<string, unknown> = { ...(current as Record<string, unknown>) };
  for (const k of keys) {
    const v = (patch as Record<string, unknown>)[k];
    // business: null removes the seller details (invoices become bills of supply).
    if (k === 'business' && v === null) delete next[k];
    else next[k] = v;
  }
  const parsed = shopConfigSchema.safeParse(next);
  if (!parsed.success) {
    return { ok: false, error: 'INVALID_SETTINGS', issues: parsed.error.issues.map((i) => i.path.join('.') || '(root)').slice(0, 20) };
  }
  return { ok: true, config: parsed.data as Record<string, unknown> };
}
