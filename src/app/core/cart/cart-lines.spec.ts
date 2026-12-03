import { addToLines, clampQuantity, mergeLines, parseStoredLines, setLineQuantity } from './cart-lines';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

describe('cart lines', () => {
  it('adds new lines and increments existing ones', () => {
    let lines = addToLines([], A, 2);
    lines = addToLines(lines, A, 3);
    lines = addToLines(lines, B, 1);
    expect(lines).toEqual([
      { variantId: A, quantity: 5 },
      { variantId: B, quantity: 1 },
    ]);
  });

  it('caps quantity at stock and at 99', () => {
    expect(addToLines([], A, 10, 4)[0].quantity).toBe(4);
    expect(addToLines([{ variantId: A, quantity: 98 }], A, 50)[0].quantity).toBe(99);
    expect(clampQuantity(-5)).toBe(1);
    expect(clampQuantity(Number.NaN)).toBe(1);
    expect(clampQuantity(2.9)).toBe(2);
  });

  it('setting quantity to 0 removes the line', () => {
    expect(setLineQuantity([{ variantId: A, quantity: 2 }], A, 0)).toEqual([]);
    expect(setLineQuantity([{ variantId: A, quantity: 2 }], A, 7)).toEqual([{ variantId: A, quantity: 7 }]);
  });

  it('merges guest cart into server cart at sign-in', () => {
    expect(
      mergeLines(
        [{ variantId: A, quantity: 1 }],
        [
          { variantId: A, quantity: 2 },
          { variantId: B, quantity: 1 },
        ],
      ),
    ).toEqual([
      { variantId: A, quantity: 3 },
      { variantId: B, quantity: 1 },
    ]);
  });

  it('parses untrusted localStorage safely', () => {
    expect(parseStoredLines(null)).toEqual([]);
    expect(parseStoredLines('not json')).toEqual([]);
    expect(parseStoredLines('{"a":1}')).toEqual([]);
    expect(
      parseStoredLines(
        JSON.stringify([
          { variantId: A, quantity: 500 },
          { variantId: A, quantity: 1 },
          { variantId: '../../etc', quantity: 1 },
          { variantId: B, quantity: -1 },
          { variantId: B, quantity: 'x' },
        ]),
      ),
    ).toEqual([{ variantId: A, quantity: 99 }]);
  });
});
