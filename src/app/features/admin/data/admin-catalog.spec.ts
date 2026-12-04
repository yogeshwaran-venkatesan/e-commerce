import { CATEGORY_SLUG_RE, HSN_RE, PRODUCT_SLUG_RE, SKU_RE, productSearchTerm, takenSku } from './admin-catalog';

describe('admin catalog helpers', () => {
  it('keeps only letters, digits and spaces in a search', () => {
    expect(productSearchTerm('  Silk %_saree*, (red) ')).toBe('silk saree red');
    expect(productSearchTerm('பட்டு புடவை')).toBe('பட்டு புடவை');
    expect(productSearchTerm('a.b,c')).toBe('a b c');
    expect(productSearchTerm('%%%')).toBe('');
  });

  it('reads the SKU out of SKU_TAKEN errors', () => {
    expect(takenSku({ message: 'SKU_TAKEN:SAREE-RED.M' })).toBe('SAREE-RED.M');
    expect(takenSku({ message: 'SKU_TAKEN' })).toBeNull();
    expect(takenSku(null)).toBeNull();
  });

  it('matches the database checks', () => {
    expect(PRODUCT_SLUG_RE.test('silk-saree')).toBe(true);
    expect(PRODUCT_SLUG_RE.test('a')).toBe(false);
    expect(PRODUCT_SLUG_RE.test('-bad')).toBe(false);
    expect(CATEGORY_SLUG_RE.test('x'.repeat(81))).toBe(false);
    expect(SKU_RE.test('ABC_1.2-x')).toBe(true);
    expect(SKU_RE.test('has space')).toBe(false);
    expect(HSN_RE.test('5007')).toBe(true);
    expect(HSN_RE.test('500')).toBe(false);
  });
});
