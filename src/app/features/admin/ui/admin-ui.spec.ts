import { cleanLocalized, paiseToRupees, rupeesToPaise, slugify } from './admin-ui';

describe('admin form helpers', () => {
  it('converts rupees to paise strictly', () => {
    expect(rupeesToPaise('1,180.50')).toBe(118050);
    expect(rupeesToPaise('₹ 99')).toBe(9900);
    expect(rupeesToPaise(12.5)).toBe(1250);
    expect(rupeesToPaise('-5')).toBeNull();
    expect(rupeesToPaise('1.234')).toBeNull();
    expect(rupeesToPaise('abc')).toBeNull();
    expect(rupeesToPaise('')).toBeNull();
    expect(paiseToRupees(118050)).toBe('1180.50');
    expect(paiseToRupees(9900)).toBe('99');
    expect(paiseToRupees(null)).toBe('');
  });

  it('makes URL-safe slugs', () => {
    expect(slugify('  Kanchipuram Silk Saree – Red! ')).toBe('kanchipuram-silk-saree-red');
    expect(slugify('Café Crème')).toBe('cafe-creme');
    expect(slugify('தமிழ்')).toBe('');
  });

  it('cleans localized text', () => {
    expect(cleanLocalized({ en: ' Rice ', ta: ' ', ml: 'അരി' })).toEqual({ en: 'Rice', ml: 'അരി' });
    expect(cleanLocalized({ en: '  ' })).toBeNull();
    expect(cleanLocalized(null)).toBeNull();
  });
});
