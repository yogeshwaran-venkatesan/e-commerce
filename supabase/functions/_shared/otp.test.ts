import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RATE_LIMITS, handleOtpRequest, handleSendSmsHook, type OtpRequestDeps, type SmsHookDeps } from './otp.ts';

const SHOP = { id: 'shop-1', status: 'active', whatsappOtpEnabled: true };

function requestDeps(overrides: Partial<OtpRequestDeps> = {}) {
  const recorded: unknown[] = [];
  const deps: OtpRequestDeps = {
    getShopBySlug: vi.fn(async (slug: string) => (slug === 'thottam-fresh' ? SHOP : null)),
    countRequests: vi.fn(async () => 0),
    recordRequest: vi.fn(async (r) => {
      recorded.push(r);
    }),
    ...overrides,
  };
  return { deps, recorded };
}

describe('handleOtpRequest', () => {
  it('records a valid request with the normalised phone', async () => {
    const { deps, recorded } = requestDeps();
    const res = await handleOtpRequest({ shop: 'thottam-fresh', phone: '98765 43210' }, '1.2.3.4', deps);
    expect(res).toEqual({ status: 200, body: { ok: true, phone: '+919876543210' } });
    expect(recorded).toEqual([{ shopId: 'shop-1', phone: '+919876543210', ip: '1.2.3.4' }]);
  });

  it.each([
    [null, 400, 'INVALID_INPUT'],
    ['string', 400, 'INVALID_INPUT'],
    [{ shop: '../x', phone: '9876543210' }, 400, 'INVALID_INPUT'],
    [{ shop: 'thottam-fresh', phone: '123' }, 400, 'INVALID_PHONE'],
    [{ shop: 'no-shop', phone: '9876543210' }, 404, 'SHOP_NOT_FOUND'],
  ])('rejects %j', async (body, status, code) => {
    const { deps, recorded } = requestDeps();
    const res = await handleOtpRequest(body, null, deps);
    expect(res.status).toBe(status);
    expect(res.body['error']).toBe(code);
    expect(recorded).toHaveLength(0);
  });

  it('refuses when the shop has WhatsApp login switched off', async () => {
    const { deps } = requestDeps({ getShopBySlug: vi.fn(async () => ({ ...SHOP, whatsappOtpEnabled: false })) });
    expect((await handleOtpRequest({ shop: 'thottam-fresh', phone: '9876543210' }, null, deps)).body['error']).toBe('METHOD_DISABLED');
  });

  it('refuses suspended shops', async () => {
    const { deps } = requestDeps({ getShopBySlug: vi.fn(async () => ({ ...SHOP, status: 'suspended' })) });
    expect((await handleOtpRequest({ shop: 'thottam-fresh', phone: '9876543210' }, null, deps)).status).toBe(404);
  });

  it('enforces the 60s cooldown, hourly phone cap and per-IP cap', async () => {
    const cases: Array<[(f: { phone?: string; ip?: string; sinceSeconds: number }) => number, number]> = [
      [(f) => (f.phone && f.sinceSeconds === RATE_LIMITS.perPhoneCooldownSeconds ? 1 : 0), 60],
      [(f) => (f.phone && f.sinceSeconds === 3600 ? RATE_LIMITS.perPhonePerHour : 0), 3600],
      [(f) => (f.ip ? RATE_LIMITS.perIpPerHour : 0), 3600],
    ];
    for (const [count, retry] of cases) {
      const { deps, recorded } = requestDeps({ countRequests: vi.fn(async (f) => count(f)) });
      const res = await handleOtpRequest({ shop: 'thottam-fresh', phone: '9876543210' }, '9.9.9.9', deps);
      expect(res).toEqual({ status: 429, body: { error: 'RATE_LIMITED', retryAfterSeconds: retry } });
      expect(recorded).toHaveLength(0);
    }
  });
});

describe('handleSendSmsHook', () => {
  let deps: SmsHookDeps;
  let sent: Array<{ phone: string; otp: string }>;

  beforeEach(() => {
    sent = [];
    deps = {
      findPendingRequest: vi.fn(async (phone: string) => (phone === '+919876543210' ? { id: 'req-1', shopId: 'shop-1' } : null)),
      markConsumed: vi.fn(async () => {}),
      getShopById: vi.fn(async () => SHOP),
      getWhatsappSettings: vi.fn(async () => ({ provider: 'log' as const })),
      send: vi.fn(async (_s, phone: string, otp: string) => {
        sent.push({ phone, otp });
      }),
      log: vi.fn(),
    };
  });

  const payload = (phone: string, otp = '482913') => ({ user: { phone }, sms: { otp } });

  it('delivers via the shop that requested it and consumes the request', async () => {
    const res = await handleSendSmsHook(payload('919876543210'), deps);
    expect(res).toEqual({ status: 200, body: {} });
    expect(sent).toEqual([{ phone: '+919876543210', otp: '482913' }]);
    expect(deps.markConsumed).toHaveBeenCalledWith('req-1');
  });

  it('refuses OTPs nobody requested through a shop (direct /otp abuse)', async () => {
    const res = await handleSendSmsHook(payload('919999999999'), deps);
    expect(res.status).toBe(403);
    expect(sent).toHaveLength(0);
  });

  it('refuses when the shop has since disabled WhatsApp login', async () => {
    deps.getShopById = vi.fn(async () => ({ ...SHOP, whatsappOtpEnabled: false }));
    expect((await handleSendSmsHook(payload('919876543210'), deps)).status).toBe(403);
    expect(sent).toHaveLength(0);
  });

  it('reports missing settings and provider failures without consuming', async () => {
    deps.getWhatsappSettings = vi.fn(async () => null);
    expect((await handleSendSmsHook(payload('919876543210'), deps)).status).toBe(500);
    deps.getWhatsappSettings = vi.fn(async () => ({ provider: 'log' as const }));
    deps.send = vi.fn(async () => {
      throw new Error('boom');
    });
    expect((await handleSendSmsHook(payload('919876543210'), deps)).status).toBe(502);
    expect(deps.markConsumed).not.toHaveBeenCalled();
  });

  it.each([null, {}, payload('abc'), payload('919876543210', ''), payload('919876543210', '12ab56')])(
    'rejects malformed payload %j',
    async (p) => {
      expect((await handleSendSmsHook(p, deps)).status).toBe(400);
    },
  );

  it('error bodies use the Supabase hook shape and never echo the code', async () => {
    const res = await handleSendSmsHook(payload('919999999999'), deps);
    expect(res.body).toMatchObject({ error: { http_code: 403 } });
    expect(JSON.stringify(res.body)).not.toContain('482913');
  });
});
