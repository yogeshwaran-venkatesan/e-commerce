import {
  GSTIN_PATTERN,
  WHATSAPP_PATTERN,
  hasIssue,
  parsePincodes,
  parseWhole,
  razorpayKeyValid,
  settingsErrorKey,
  shippingOptionId,
} from './admin-settings';

describe('admin settings helpers', () => {
  it('checks the Razorpay key id against the mode', () => {
    expect(razorpayKeyValid('', 'live')).toBe(true);
    expect(razorpayKeyValid('rzp_test_ABCdef12', 'test')).toBe(true);
    expect(razorpayKeyValid('rzp_test_ABCdef12', 'live')).toBe(false);
    expect(razorpayKeyValid('rzp_live_short', 'live')).toBe(false);
  });

  it('parses pincodes and prefixes', () => {
    expect(parsePincodes('682, 600017\n600017;641 ')).toEqual({ list: ['682', '600017', '641'], invalid: [] });
    expect(parsePincodes('12, 0123, 6820001').invalid).toEqual(['12', '0123', '6820001']);
    expect(parsePincodes('  ')).toEqual({ list: [], invalid: [] });
  });

  it('parses whole days in range', () => {
    expect(parseWhole('0', 0, 60)).toBe(0);
    expect(parseWhole('61', 0, 60)).toBeNull();
    expect(parseWhole('1.5', 0, 60)).toBeNull();
    expect(parseWhole('', 0, 60)).toBeNull();
  });

  it('makes unique shipping option ids', () => {
    expect(shippingOptionId('Same-day Express!', [])).toBe('same-day-express');
    expect(shippingOptionId('Standard', ['standard', 'standard-2'])).toBe('standard-3');
    expect(shippingOptionId('தபால்', [])).toBe('option');
  });

  it('matches issue paths by prefix', () => {
    expect(hasIssue(['shipping.options.0.etaDays'], 'shipping.options.0')).toBe(true);
    expect(hasIssue(['shipping.options.10.fee'], 'shipping.options.1')).toBe(false);
    expect(hasIssue(['contact'], 'contact')).toBe(true);
  });

  it('validates WhatsApp numbers and GSTINs', () => {
    expect(WHATSAPP_PATTERN.test('919876543210')).toBe(true);
    expect(WHATSAPP_PATTERN.test('+91 98765 43210')).toBe(false);
    expect(GSTIN_PATTERN.test('33ABCDE1234F1Z5')).toBe(true);
    expect(GSTIN_PATTERN.test('33ABCDE1234F1X5')).toBe(false);
  });

  it('maps error codes to translation keys', () => {
    expect(settingsErrorKey('TEAM_FULL')).toBe('adminSettings.errors.TEAM_FULL');
    expect(settingsErrorKey('OWNER_ONLY')).toBe('admin.errors.OWNER_ONLY');
    expect(settingsErrorKey('WHATEVER')).toBe('admin.errors.UNKNOWN');
  });
});
