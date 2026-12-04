/** Admin Edge Function input parsing (admin-input.ts). */
import { describe, expect, it } from 'vitest';
import { parseRefundInput, parseSettingsInput, parseStaffInput, parseTracking } from './admin-input.ts';

const SHOP = '0b5e1f3a-1111-4222-8333-444455556666';
const USER = '0b5e1f3a-aaaa-4bbb-8ccc-ddddeeeeffff';

describe('parseStaffInput', () => {
  it('accepts list / add / remove', () => {
    expect(parseStaffInput({ shopId: SHOP, action: 'list' })).toEqual({ action: 'list', shopId: SHOP });
    expect(parseStaffInput({ shopId: SHOP, action: 'add', email: ' Ravi@Example.com ' })).toEqual({ action: 'add', shopId: SHOP, email: 'ravi@example.com' });
    expect(parseStaffInput({ shopId: SHOP, action: 'remove', userId: USER })).toEqual({ action: 'remove', shopId: SHOP, userId: USER });
  });

  it('rejects bad shops, actions, e-mails and ids', () => {
    const bad: unknown[] = [
      null,
      [],
      { shopId: 'x', action: 'list' },
      { shopId: SHOP, action: 'promote' },
      { shopId: SHOP, action: 'add', email: 'nope' },
      { shopId: SHOP, action: 'remove', userId: '1' },
    ];
    for (const b of bad) expect(parseStaffInput(b)).toBeNull();
  });
});

describe('parseRefundInput / parseSettingsInput', () => {
  it('validates ids and the optional note', () => {
    expect(parseRefundInput({ orderId: USER, note: '  sent by UPI ' })).toEqual({ orderId: USER, note: 'sent by UPI' });
    expect(parseRefundInput({ orderId: USER })).toEqual({ orderId: USER, note: null });
    expect(parseRefundInput({ orderId: USER, note: 'x'.repeat(501) })).toBeNull();
    expect(parseRefundInput({ orderId: 'abc' })).toBeNull();
    expect(parseSettingsInput({ shopId: SHOP, settings: { features: {} } })).toEqual({ shopId: SHOP, settings: { features: {} } });
    expect(parseSettingsInput({ shopId: SHOP, settings: [] })).toBeNull();
  });
});

describe('parseTracking', () => {
  it('accepts empty or https tracking, refuses other links and junk', () => {
    expect(parseTracking(undefined)).toBeNull();
    expect(parseTracking({ courier: 'DTDC', number: 'D123', url: 'https://track.example.com/D123' })).toEqual({
      courier: 'DTDC',
      number: 'D123',
      url: 'https://track.example.com/D123',
    });
    expect(parseTracking({ courier: '', number: 'X1' })).toEqual({ courier: null, number: 'X1', url: null });
    expect(parseTracking({ url: 'javascript:alert(1)' })).toBe('invalid');
    expect(parseTracking({ courier: 5 })).toBe('invalid');
    expect(parseTracking('DTDC')).toBe('invalid');
  });
});
