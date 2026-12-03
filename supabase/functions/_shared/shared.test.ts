import { describe, expect, it, vi } from 'vitest';
import { maskPhone, normalizePhone } from './phone.ts';
import { computeTotals } from './pricing.ts';
import { parseWhatsappSettings, sendWhatsappOtp } from './whatsapp.ts';

describe('normalizePhone', () => {
  it.each([
    ['9876543210', '+919876543210'],
    ['98765 43210', '+919876543210'],
    ['098765-43210', '+919876543210'],
    ['91 98765 43210', '+919876543210'],
    ['+91-98765-43210', '+919876543210'],
    ['+44 7700 900123', '+447700900123'],
  ])('%s → %s', (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });

  it.each(['', '12345', '5876543210', '+91 5876543210', '+0123456789', 'abc9876543210', '9876543210; drop table', null, 42, '+1'.repeat(20)])(
    'rejects %s',
    (input) => {
      expect(normalizePhone(input)).toBeNull();
    },
  );

  it('masks for logs', () => {
    expect(maskPhone('+919876543210')).toBe('+91 ••••• •3210');
  });
});

describe('computeTotals', () => {
  const standard = { fee: 9900, freeAboveThreshold: true };

  it('adds lines and shipping', () => {
    const r = computeTotals({ lines: [{ unitPrice: 50000, quantity: 2 }], shipping: standard, freeShippingThreshold: 199900 });
    expect(r).toMatchObject({ subtotal: 100000, discount: 0, shippingFee: 9900, total: 109900, amountToFreeShipping: 99900 });
  });

  it('free shipping at/above threshold, judged after discount', () => {
    expect(computeTotals({ lines: [{ unitPrice: 199900, quantity: 1 }], shipping: standard, freeShippingThreshold: 199900 }).shippingFee).toBe(0);
    const withCoupon = computeTotals({
      lines: [{ unitPrice: 199900, quantity: 1 }],
      shipping: standard,
      freeShippingThreshold: 199900,
      coupon: { discountType: 'flat', discountValue: 100, minOrder: 0, maxDiscount: null },
    });
    expect(withCoupon.shippingFee).toBe(9900);
  });

  it('options without freeAboveThreshold always charge', () => {
    const r = computeTotals({ lines: [{ unitPrice: 999900, quantity: 1 }], shipping: { fee: 19900, freeAboveThreshold: false }, freeShippingThreshold: 199900 });
    expect(r.shippingFee).toBe(19900);
  });

  it('percent coupon is floored and capped', () => {
    const r = computeTotals({
      lines: [{ unitPrice: 1249900, quantity: 1 }],
      shipping: null,
      freeShippingThreshold: null,
      coupon: { discountType: 'percent', discountValue: 10, minOrder: 300000, maxDiscount: 100000 },
    });
    expect(r.discount).toBe(100000);
    expect(r.total).toBe(1149900);
    const small = computeTotals({
      lines: [{ unitPrice: 333333, quantity: 1 }],
      shipping: null,
      freeShippingThreshold: null,
      coupon: { discountType: 'percent', discountValue: 10, minOrder: 0, maxDiscount: null },
    });
    expect(small.discount).toBe(33333);
  });

  it('coupon below min order does nothing', () => {
    const r = computeTotals({
      lines: [{ unitPrice: 1000, quantity: 1 }],
      shipping: null,
      freeShippingThreshold: null,
      coupon: { discountType: 'flat', discountValue: 5000, minOrder: 49900, maxDiscount: null },
    });
    expect(r).toMatchObject({ discount: 0, couponStatus: 'min_order_not_met', total: 1000 });
  });

  it('flat coupon never exceeds subtotal (no negative totals)', () => {
    const r = computeTotals({
      lines: [{ unitPrice: 1000, quantity: 1 }],
      shipping: null,
      freeShippingThreshold: null,
      coupon: { discountType: 'flat', discountValue: 999999, minOrder: 0, maxDiscount: null },
    });
    expect(r.total).toBe(0);
  });

  it('rejects tampered quantities and prices', () => {
    const base = { shipping: null, freeShippingThreshold: null };
    for (const line of [
      { unitPrice: 100, quantity: 0 },
      { unitPrice: 100, quantity: -1 },
      { unitPrice: 100, quantity: 1.5 },
      { unitPrice: 100, quantity: 100 },
      { unitPrice: -100, quantity: 1 },
      { unitPrice: 10.5, quantity: 1 },
      { unitPrice: Number.NaN, quantity: 1 },
    ]) {
      expect(() => computeTotals({ ...base, lines: [line] })).toThrow(RangeError);
    }
  });

  it('empty cart has no shipping', () => {
    expect(computeTotals({ lines: [], shipping: standard, freeShippingThreshold: 1 }).total).toBe(0);
  });
});

describe('WhatsApp provider', () => {
  const meta = {
    provider: 'meta',
    phoneNumberId: '123456789',
    accessToken: 'EAAG-secret',
    templateName: 'login_code',
    templateLanguage: 'ta',
  };

  it('parses valid settings and rejects broken ones', () => {
    expect(parseWhatsappSettings({ provider: 'log' })).toEqual({ provider: 'log' });
    expect(parseWhatsappSettings(meta)).toMatchObject({ provider: 'meta', graphApiVersion: 'v23.0', copyCodeButton: true });
    expect(parseWhatsappSettings({ ...meta, phoneNumberId: '../evil' })).toBeNull();
    expect(parseWhatsappSettings({ ...meta, accessToken: '' })).toBeNull();
    expect(parseWhatsappSettings({ provider: 'smtp' })).toBeNull();
    expect(parseWhatsappSettings(null)).toBeNull();
  });

  it('sends the template with the code to Meta', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    await sendWhatsappOtp(parseWhatsappSettings(meta)!, '+919876543210', '482913', { fetch: fetchMock, allowLogProvider: false, log: () => {} });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://graph.facebook.com/v23.0/123456789/messages');
    const body = JSON.parse(init.body);
    expect(body.to).toBe('919876543210');
    expect(body.template.name).toBe('login_code');
    expect(JSON.stringify(body)).toContain('482913');
    expect(init.headers.Authorization).toBe('Bearer EAAG-secret');
  });

  it('errors never leak the access token or code', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"error":"bad"}', { status: 400 }));
    const p = sendWhatsappOtp(parseWhatsappSettings(meta)!, '+919876543210', '482913', { fetch: fetchMock, allowLogProvider: false, log: () => {} });
    await expect(p).rejects.toThrow(/WhatsApp API 400/);
    await p.catch((e: Error) => {
      expect(e.message).not.toContain('EAAG');
      expect(e.message).not.toContain('482913');
    });
  });

  it('log provider is refused unless explicitly allowed', async () => {
    const log = vi.fn();
    await expect(sendWhatsappOtp({ provider: 'log' }, '+919876543210', '111111', { fetch, allowLogProvider: false, log })).rejects.toThrow();
    await sendWhatsappOtp({ provider: 'log' }, '+919876543210', '111111', { fetch, allowLogProvider: true, log });
    expect(log.mock.calls[0][0]).toContain('111111');
    expect(log.mock.calls[0][0]).not.toContain('9876543210');
  });
});
