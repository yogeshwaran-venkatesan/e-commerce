import type { ProductVariant } from '../models/catalog';
import { findVariant, initialSelection, isOptionAvailable, selectOption } from './variant-selection';

const v = (id: string, options: Record<string, string>, quantity: number): ProductVariant => ({
  id,
  sku: id,
  options,
  price: 100,
  stock: { quantity, lowStockThreshold: 2, status: quantity <= 0 ? 'out_of_stock' : quantity <= 2 ? 'low_stock' : 'in_stock' },
});

const variants = [
  v('red-s', { colour: 'Red', size: 'S' }, 0),
  v('red-m', { colour: 'Red', size: 'M' }, 5),
  v('blue-m', { colour: 'Blue', size: 'M' }, 1),
];

describe('variant selection', () => {
  it('starts at the first in-stock variant', () => {
    expect(initialSelection({ variants })).toEqual({ colour: 'Red', size: 'M' });
    expect(initialSelection({ variants: [] })).toEqual({});
  });

  it('finds exact matches only', () => {
    expect(findVariant(variants, { colour: 'Blue', size: 'M' })?.id).toBe('blue-m');
    expect(findVariant(variants, { colour: 'Blue', size: 'S' })).toBeNull();
    expect(findVariant(variants, { colour: 'Red' })).toBeNull();
  });

  it('never lands on an impossible combination', () => {
    // Blue only exists in M → selecting Blue while on Red/S jumps to Blue/M
    expect(selectOption(variants, { colour: 'Red', size: 'S' }, 'colour', 'Blue')).toEqual({ colour: 'Blue', size: 'M' });
    expect(selectOption(variants, { colour: 'Red', size: 'M' }, 'size', 'S')).toEqual({ colour: 'Red', size: 'S' });
    expect(selectOption(variants, { colour: 'Red', size: 'M' }, 'size', 'XXL')).toEqual({ colour: 'Red', size: 'M' });
  });

  it('marks sold-out choices as unavailable', () => {
    expect(isOptionAvailable(variants, { colour: 'Red', size: 'M' }, 'size', 'S')).toBe(false);
    expect(isOptionAvailable(variants, { colour: 'Red', size: 'M' }, 'colour', 'Blue')).toBe(true);
  });
});
