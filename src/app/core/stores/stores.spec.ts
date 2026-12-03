import type { Category } from '../models/catalog';
import { buildCategoryTree, parseCatalogQuery, toCatalogParams } from './catalog-query';
import { buildDeliverySlots, checkPincode, EMPTY_ADDRESS, validateAddress } from './checkout-rules';

const cat = (id: string, parentId: string | null, sortOrder: number): Category => ({
  id,
  slug: id,
  parentId,
  name: { en: id },
  description: null,
  imageUrl: null,
  sortOrder,
});

describe('catalog query (URL ⇄ store)', () => {
  it('parses and normalises untrusted params', () => {
    expect(parseCatalogQuery({ q: '  headphones ', category: 'audio', sort: 'price_asc', page: '3' })).toEqual({
      search: 'headphones',
      category: 'audio',
      sort: 'price_asc',
      page: 3,
      min: null,
      max: null,
    });
    expect(parseCatalogQuery({ category: '../etc', sort: 'drop table', page: '-4' })).toEqual({
      search: '',
      category: null,
      sort: 'newest',
      page: 1,
      min: null,
      max: null,
    });
    expect(parseCatalogQuery({ q: 'x'.repeat(200) }).search).toHaveLength(80);
    expect(parseCatalogQuery({ q: ['a', 'b'] }).search).toBe('a');
  });

  it('omits defaults when writing the URL', () => {
    expect(toCatalogParams({ search: '', category: null, sort: 'newest', page: 1, min: null, max: null })).toEqual({ q: null, category: null, sort: null, page: null, min: null, max: null });
    expect(toCatalogParams({ search: 'tea', category: 'tea', sort: 'popular', page: 2, min: 0, max: 500 })).toEqual({ q: 'tea', category: 'tea', sort: 'popular', page: '2', min: '0', max: '500' });
  });

  it('parses a safe price range (whole rupees, swapped when reversed)', () => {
    expect(parseCatalogQuery({ min: '500', max: '2000' })).toMatchObject({ min: 500, max: 2000 });
    expect(parseCatalogQuery({ min: '3000', max: '100' })).toMatchObject({ min: 100, max: 3000 });
    expect(parseCatalogQuery({ min: '-5', max: '1.5' })).toMatchObject({ min: null, max: null });
    expect(parseCatalogQuery({ min: 'abc', max: '99999999999' })).toMatchObject({ min: null, max: null });
  });

  it('builds a sorted category tree; orphans become roots', () => {
    const tree = buildCategoryTree([cat('b', null, 2), cat('a', null, 1), cat('a2', 'a', 2), cat('a1', 'a', 1), cat('x', 'missing', 0)]);
    expect(tree.map((n) => n.id)).toEqual(['x', 'a', 'b']);
    expect(tree[1].children.map((n) => n.id)).toEqual(['a1', 'a2']);
  });
});

describe('checkout rules', () => {
  it('checks pincodes against full codes and prefixes', () => {
    expect(checkPincode('', ['682'])).toBe('empty');
    expect(checkPincode('68203', ['682'])).toBe('invalid');
    expect(checkPincode('012345', null)).toBe('invalid');
    expect(checkPincode('682 031', ['682'])).toBe('serviceable');
    expect(checkPincode('600017', ['682'])).toBe('not_serviceable');
    expect(checkPincode('600017', null)).toBe('serviceable');
  });

  it('builds IST delivery slots regardless of the machine time zone', () => {
    // 2026-12-03 10:30 IST = 05:00 UTC → today's 09–12 slot is gone, 12–15 needs 60 min lead (90 min away: ok)
    const slots = buildDeliverySlots(new Date('2026-12-03T05:00:00Z'), 2);
    expect(slots[0]).toEqual({ id: '2026-12-03T12:00', date: '2026-12-03', dayOffset: 0, window: { start: '12:00', end: '15:00' } });
    expect(slots.filter((s) => s.dayOffset === 0)).toHaveLength(3);
    expect(slots.filter((s) => s.dayOffset === 1)).toHaveLength(4);
  });

  it('rolls over to the next IST day near midnight', () => {
    // 2026-12-03 23:30 IST = 18:00 UTC
    const slots = buildDeliverySlots(new Date('2026-12-03T18:00:00Z'), 1);
    expect(slots).toEqual([]);
    expect(buildDeliverySlots(new Date('2026-12-03T18:00:00Z'), 2)[0].date).toBe('2026-12-04');
  });

  it('validates the delivery address', () => {
    expect(validateAddress(EMPTY_ADDRESS, null)).toMatchObject({ fullName: 'required', phone: 'required', pincode: 'required' });
    const ok = { ...EMPTY_ADDRESS, fullName: 'Asha', phone: '98765 43210', line1: '12 MG Road', city: 'Kochi', state: 'Kerala', pincode: '682031' };
    expect(validateAddress(ok, ['682'])).toEqual({});
    expect(validateAddress({ ...ok, phone: '12345' }, ['682']).phone).toBe('invalid');
    expect(validateAddress({ ...ok, pincode: '600017' }, ['682']).pincode).toBe('not_serviceable');
  });
});
