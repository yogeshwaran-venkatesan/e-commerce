import { parseShopConfig, shopConfigSchema } from './shop-config.schema';
import kaveri from '../../../shops/kaveri-silks.json';
import thottam from '../../../shops/thottam-fresh.json';
import meridian from '../../../shops/meridian-mart.json';
import greenbasket from '../../../shops/greenbasket.json';
import quickbite from '../../../shops/quickbite.json';
import maisonNoir from '../../../shops/maison-noir.json';
import brewhaus from '../../../shops/brewhaus.json';
import cratecraft from '../../../shops/cratecraft.json';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const clone = (v: unknown): any => JSON.parse(JSON.stringify(v));

describe('shop config schema', () => {
  it.each([
    ['kaveri-silks', kaveri],
    ['thottam-fresh', thottam],
    ['meridian-mart', meridian],
    ['greenbasket', greenbasket],
    ['quickbite', quickbite],
    ['maison-noir', maisonNoir],
    ['brewhaus', brewhaus],
    ['cratecraft', cratecraft],
  ])('sample shop %s is valid', (slug, cfg) => {
    expect(parseShopConfig(cfg).slug).toBe(slug);
  });

  it('rejects CSS injection in colours', () => {
    const cfg = clone(kaveri);
    cfg.theme.colors.primary = 'red;}</style><script>alert(1)</script>';
    expect(() => parseShopConfig(cfg)).toThrow(/theme.colors.primary/);
  });

  it('rejects CSS injection in font names', () => {
    const cfg = clone(kaveri);
    cfg.theme.fonts.heading = "Inter'; } body { display:none";
    expect(() => parseShopConfig(cfg)).toThrow(/theme.fonts.heading/);
  });

  it('rejects javascript:, data: and plain-http asset URLs', () => {
    for (const url of ['javascript:alert(1)', 'data:image/svg+xml,<svg onload=alert(1)>', 'http://insecure.example/logo.png']) {
      const cfg = clone(kaveri);
      cfg.branding.logoUrl = url;
      expect(shopConfigSchema.safeParse(cfg).success).toBe(false);
    }
  });

  it('only allows Google Fonts and Google Maps embed URLs', () => {
    const a = clone(kaveri);
    a.theme.fonts.googleFontsHref = 'https://evil.example/fonts.css';
    expect(shopConfigSchema.safeParse(a).success).toBe(false);
    const b = clone(kaveri);
    b.contact.mapEmbedUrl = 'https://evil.example/maps/embed?x';
    expect(shopConfigSchema.safeParse(b).success).toBe(false);
  });

  it('never accepts extra fields such as a Razorpay secret', () => {
    const cfg = clone(kaveri);
    cfg.razorpayKeySecret = 'shhh';
    expect(shopConfigSchema.safeParse(cfg).success).toBe(false);
  });

  it('requires the keyId prefix to match the mode', () => {
    const cfg = clone(kaveri);
    cfg.payments.razorpay.keyId = 'rzp_live_ABCDEFGH1234';
    expect(() => parseShopConfig(cfg)).toThrow(/keyId/);
  });

  it('requires defaultLanguage to be enabled', () => {
    const cfg = clone(kaveri);
    cfg.i18n.enabledLanguages = ['en'];
    expect(() => parseShopConfig(cfg)).toThrow(/defaultLanguage/);
  });

  it('the six demo brands cover every layout preset exactly once', () => {
    const presets = [meridian, greenbasket, quickbite, maisonNoir, brewhaus, cratecraft].map((c) => parseShopConfig(c).layout.preset);
    expect(new Set(presets).size).toBe(6);
  });

  it('validates the optional button radius like any other CSS length', () => {
    const ok = clone(kaveri);
    ok.theme.buttonRadius = '9999px';
    expect(shopConfigSchema.safeParse(ok).success).toBe(true);
    const bad = clone(kaveri);
    bad.theme.buttonRadius = '1px;}body{display:none';
    expect(shopConfigSchema.safeParse(bad).success).toBe(false);
  });

  it('requires integer paise amounts', () => {
    const cfg = clone(kaveri);
    cfg.shipping.options[0].fee = 99.5;
    expect(shopConfigSchema.safeParse(cfg).success).toBe(false);
  });
});
