import { firstSentence, restAfterFirstSentence, toFeatureList } from './product-facts';
import { cleanNote, MAX_NOTE_LENGTH } from './cart.store';

describe('product facts', () => {
  it('turns a list sentence into bullets', () => {
    expect(toFeatureList('The Brewhaus One brewer with a borosilicate carafe, 100 paper filters and a 250 g bag of house blend.')).toEqual([
      'The Brewhaus One brewer with a borosilicate carafe',
      '100 paper filters',
      'A 250 g bag of house blend',
    ]);
  });

  it('splits "plus" and keeps sentence order', () => {
    expect(toFeatureList('Everything in Standard plus a gooseneck kettle, burr grinder and a coffee subscription. Ships free.')).toEqual([
      'Everything in Standard',
      'A gooseneck kettle',
      'Burr grinder',
      'A coffee subscription',
      'Ships free',
    ]);
  });

  it('keeps non-list text whole, caps the count and handles empty input', () => {
    expect(toFeatureList('Flat, honest sound for mixing.', 1)).toEqual(['Flat, honest sound for mixing']);
    expect(toFeatureList('Seven picks across treats, tea, home and self-care.')).toEqual(['Seven picks across treats, tea, home and self-care']);
    expect(toFeatureList('தூய பருத்தி வேட்டி.')).toEqual(['தூய பருத்தி வேட்டி']);
    expect(toFeatureList(null)).toEqual([]);
  });

  it('separates the first sentence from the rest', () => {
    expect(firstSentence('One. Two three.')).toBe('One.');
    expect(restAfterFirstSentence('One. Two three.')).toBe('Two three.');
    expect(firstSentence('No full stop')).toBe('No full stop');
  });
});

describe('cart notes', () => {
  it('strips control characters and caps the length', () => {
    expect(cleanNote('  less\u0000 spicy\u0007 ')).toBe('less spicy');
    expect(cleanNote('x'.repeat(500))).toHaveLength(MAX_NOTE_LENGTH);
  });
});
