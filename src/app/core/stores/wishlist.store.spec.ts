import { MAX_WISHLIST, cleanWishlist } from './wishlist.store';

describe('cleanWishlist', () => {
  it('keeps valid unique slugs in order', () => {
    expect(cleanWishlist(['nova-6', 'bad slug', 'nova-6', 'x', 42, 'pulse-anc'])).toEqual(['nova-6', 'pulse-anc']);
  });

  it('rejects non-arrays and caps the length', () => {
    expect(cleanWishlist({ a: 1 })).toEqual([]);
    expect(cleanWishlist(null)).toEqual([]);
    const many = Array.from({ length: MAX_WISHLIST + 10 }, (_, i) => `item-${i}`);
    expect(cleanWishlist(many)).toHaveLength(MAX_WISHLIST);
  });
});
