/** Owner settings merge + validation (admin-settings.ts). */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { applyOwnerSettings } from './admin-settings.ts';

const shop = () => JSON.parse(readFileSync(join(__dirname, '../../../src/shops/kaveri-silks.json'), 'utf8'));

describe('applyOwnerSettings', () => {
  it('replaces owner sections and keeps platform sections', () => {
    const cur = shop();
    const r = applyOwnerSettings(cur, {
      contact: { ...cur.contact, phone: '+91 98400 11111' },
      features: { ...cur.features, wishlist: !cur.features.wishlist },
      business: { legalName: 'Kaveri Silks Pvt Ltd', gstin: '33ABCDE1234F1Z5', address: 'Chennai', state: 'Tamil Nadu' },
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect((r.config['contact'] as { phone: string }).phone).toBe('+91 98400 11111');
    expect(r.config['theme']).toEqual(cur.theme);
    expect(r.config['slug']).toBe(cur.slug);
    expect((r.config['business'] as { gstin: string }).gstin).toBe('33ABCDE1234F1Z5');
  });

  it('refuses platform sections (slug, theme, layout, branding)', () => {
    for (const k of ['slug', 'theme', 'layout', 'branding', 'storefront', 'schemaVersion', 'plan']) {
      const r = applyOwnerSettings(shop(), { [k]: {} });
      expect(r).toMatchObject({ ok: false, error: 'NOT_EDITABLE', issues: [k] });
    }
  });

  it('rejects anything the storefront schema would reject, with the field paths', () => {
    const cur = shop();
    const bad = applyOwnerSettings(cur, { contact: { ...cur.contact, whatsapp: 'not-a-number' }, business: { legalName: 'X', gstin: 'BAD', address: 'a', state: 'TN' } });
    expect(bad).toMatchObject({ ok: false, error: 'INVALID_SETTINGS' });
    if (bad.ok) return;
    expect(bad.issues).toEqual(expect.arrayContaining(['contact.whatsapp', 'business.gstin']));
    // Cross-field rules too: at least one sign-in method.
    const noAuth = applyOwnerSettings(cur, { auth: { ...cur.auth, methods: { emailPassword: false, whatsappOtp: false } } });
    expect(noAuth.ok).toBe(false);
    // Unknown keys inside a section are dropped (we save the parsed result), so nothing is smuggled in.
    const extra = applyOwnerSettings(cur, { social: { ...cur.social, onclick: 'x' } });
    expect(extra.ok && 'onclick' in (extra.config['social'] as object)).toBe(false);
  });

  it('business: null removes seller details; empty GSTIN is allowed (bill of supply)', () => {
    const withBiz = applyOwnerSettings(shop(), { business: { legalName: 'K', gstin: '', address: 'a', state: 'Kerala' } });
    expect(withBiz.ok).toBe(true);
    if (!withBiz.ok) return;
    const removed = applyOwnerSettings(withBiz.config, { business: null });
    expect(removed.ok && 'business' in removed.config).toBe(false);
  });

  it('rejects non-objects and empty patches', () => {
    expect(applyOwnerSettings(shop(), null).ok).toBe(false);
    expect(applyOwnerSettings(shop(), []).ok).toBe(false);
    expect(applyOwnerSettings(shop(), {}).ok).toBe(false);
  });
});
