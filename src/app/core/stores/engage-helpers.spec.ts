import { freeDeliveryProgress } from './free-delivery';
import { absoluteUrl, cleanWhatsappNumber, whatsappChatLink, whatsappShareLink } from './share-links';
import { MAX_RECENT, cleanRecent, pushRecent } from './recently-viewed.store';
import { mergeWishlists } from './wishlist.store';

describe('freeDeliveryProgress', () => {
  it('is null without a threshold, a qualifying option or goods', () => {
    expect(freeDeliveryProgress({ threshold: null, goods: 5000, optionQualifies: true })).toBeNull();
    expect(freeDeliveryProgress({ threshold: 0, goods: 5000, optionQualifies: true })).toBeNull();
    expect(freeDeliveryProgress({ threshold: 99900, goods: 5000, optionQualifies: false })).toBeNull();
    expect(freeDeliveryProgress({ threshold: 99900, goods: 0, optionQualifies: true })).toBeNull();
  });

  it('computes floored percent and the remaining paise', () => {
    expect(freeDeliveryProgress({ threshold: 100000, goods: 33333, optionQualifies: true })).toEqual({ percent: 33, remaining: 66667, unlocked: false });
  });

  it('never shows 100% before the threshold is reached', () => {
    expect(freeDeliveryProgress({ threshold: 100000, goods: 99999, optionQualifies: true })).toEqual({ percent: 99, remaining: 1, unlocked: false });
  });

  it('is unlocked at and above the threshold', () => {
    expect(freeDeliveryProgress({ threshold: 100000, goods: 100000, optionQualifies: true })).toEqual({ percent: 100, remaining: 0, unlocked: true });
    expect(freeDeliveryProgress({ threshold: 100000, goods: 250000, optionQualifies: true })?.unlocked).toBe(true);
  });
});

describe('share links', () => {
  it('cleans WhatsApp numbers', () => {
    expect(cleanWhatsappNumber('+91 90000 00015')).toBe('919000000015');
    expect(cleanWhatsappNumber('')).toBeNull();
    expect(cleanWhatsappNumber('12345')).toBeNull();
    expect(cleanWhatsappNumber(undefined)).toBeNull();
  });

  it('builds a chat link with an encoded message', () => {
    expect(whatsappChatLink('919000000015', 'Hi & bye?')).toBe('https://wa.me/919000000015?text=Hi%20%26%20bye%3F');
    expect(whatsappChatLink('919000000015', '')).toBe('https://wa.me/919000000015');
    expect(whatsappChatLink('', 'hello')).toBeNull();
  });

  it('builds a share link and absolute URLs for plain paths only', () => {
    expect(whatsappShareLink('a b')).toBe('https://wa.me/?text=a%20b');
    expect(absoluteUrl('https://shop.example', '/products/x')).toBe('https://shop.example/products/x');
    expect(absoluteUrl('https://shop.example', '//evil.example')).toBeNull();
    expect(absoluteUrl('javascript:', '/x')).toBeNull();
  });
});

describe('recently viewed helpers', () => {
  it('moves a viewed product to the front without duplicates', () => {
    expect(pushRecent(['a-1', 'b-2', 'c-3'], 'b-2')).toEqual(['b-2', 'a-1', 'c-3']);
    expect(pushRecent([], 'a-1')).toEqual(['a-1']);
  });

  it('caps the list and drops invalid entries', () => {
    const many = Array.from({ length: MAX_RECENT + 5 }, (_, i) => `item-${i}`);
    expect(pushRecent(many, 'new-one')).toHaveLength(MAX_RECENT);
    expect(pushRecent(many, 'new-one')[0]).toBe('new-one');
    expect(cleanRecent(['ok-1', 'Bad Slug', 7, 'ok-1'])).toEqual(['ok-1']);
    expect(cleanRecent('nope')).toEqual([]);
  });
});

describe('mergeWishlists', () => {
  it('puts device items first and uploads only the ones the account lacks', () => {
    expect(mergeWishlists(['a-1', 'b-2'], ['b-2', 'c-3'])).toEqual({ merged: ['a-1', 'b-2', 'c-3'], upload: ['a-1'] });
  });

  it('handles empty sides', () => {
    expect(mergeWishlists([], ['c-3'])).toEqual({ merged: ['c-3'], upload: [] });
    expect(mergeWishlists(['a-1'], [])).toEqual({ merged: ['a-1'], upload: ['a-1'] });
  });
});
