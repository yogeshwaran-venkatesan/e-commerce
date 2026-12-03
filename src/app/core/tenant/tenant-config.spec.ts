import { LAYOUT_PRESETS, parseShopConfig } from '../config/shop-config.schema';
import kaveri from '../../../shops/kaveri-silks.json';
import quickbite from '../../../shops/quickbite.json';
import { LAYOUT_PRESET_IDS, PRESET_LETTER, toTenantConfig } from './tenant-config';

describe('toTenantConfig', () => {
  it('maps shop config to the Layout Layer shape without inventing values', () => {
    const t = toTenantConfig(parseShopConfig(kaveri), 'shop-1', 'ta');
    expect(t.tenant_id).toBe('shop-1');
    expect(t.brand_name).toBe('காவேரி சில்க்ஸ்');
    expect(t.layout_preset).toBe('modern-editorial');
    expect(t.tokens.primary).toBe(kaveri.theme.colors.primary);
    expect(t.tokens.radius_btn).toBe(kaveri.theme.radius); // no buttonRadius → falls back
    expect(t.features.enable_reviews).toBe(kaveri.features.reviews);
    expect(t.features.enable_bulk_quote).toBe(kaveri.features.bulkQuote);
  });

  it('uses the button radius and falls back to English names', () => {
    const t = toTenantConfig(parseShopConfig(quickbite), null, 'ml');
    expect(t.tokens.radius_btn).toBe('9999px');
    expect(t.brand_name).toBe('QuickBite');
    expect(t.features.enable_delivery_zone_check).toBe(true);
  });

  it('keeps the browser preset list in sync with the schema', () => {
    expect([...LAYOUT_PRESET_IDS].sort()).toEqual([...LAYOUT_PRESETS].sort());
    expect(Object.keys(PRESET_LETTER).sort()).toEqual([...LAYOUT_PRESETS].sort());
  });
});
