/** stock-sync Edge Function input parsing and device keys (stock-sync.ts). */
import { describe, expect, it } from 'vitest';
import { MAX_SYNC_ITEMS, SYNC_KEY_RE, generateSyncKey, hashSyncKey, keyPrefix, parseAgentInput, parseUserInput } from './stock-sync.ts';

const SHOP = '0b5e1f3a-1111-4222-8333-444455556666';
const NOW = new Date('2026-12-06T10:00:00Z');

describe('parseUserInput', () => {
  it('accepts a preview with items, units and options', () => {
    const r = parseUserInput(
      {
        action: 'preview',
        shopId: SHOP,
        items: [{ code: ' TD01 ', quantity: 12.5, unit: 'KG' }, { code: 8901234567890, quantity: -2 }],
        countedAt: '2026-12-06T09:00:00Z',
        subtractOnline: false,
        looseUnit: 'g',
      },
      NOW,
    );
    expect(r).toEqual({
      ok: true,
      value: {
        action: 'preview',
        shopId: SHOP,
        items: [{ code: 'TD01', quantity: 12.5, unit: 'kg' }, { code: '8901234567890', quantity: -2 }],
        countedAt: '2026-12-06T09:00:00.000Z',
        subtractOnline: false,
        looseUnit: 'g',
      },
    });
  });

  it('leaves options null so the shop settings apply', () => {
    const r = parseUserInput({ action: 'apply', shopId: SHOP, items: [{ code: 'A', quantity: 1 }] }, NOW);
    expect(r).toMatchObject({ ok: true, value: { countedAt: null, subtractOnline: null, looseUnit: null } });
  });

  it('rejects bad rows, units, times and sizes', () => {
    const bad = (body: Record<string, unknown>) => parseUserInput({ action: 'apply', shopId: SHOP, items: [{ code: 'A', quantity: 1 }], ...body }, NOW).ok;
    expect(bad({ items: [] })).toBe(false);
    expect(bad({ items: [{ code: '', quantity: 1 }] })).toBe(false);
    expect(bad({ items: [{ code: 'x'.repeat(65), quantity: 1 }] })).toBe(false);
    expect(bad({ items: [{ code: 'A\nB', quantity: 1 }] })).toBe(false);
    expect(bad({ items: [{ code: 'A', quantity: '5' }] })).toBe(false);
    expect(bad({ items: [{ code: 'A', quantity: Number.NaN }] })).toBe(false);
    expect(bad({ items: [{ code: 'A', quantity: 1, unit: 'box' }] })).toBe(false);
    expect(bad({ items: Array.from({ length: MAX_SYNC_ITEMS + 1 }, () => ({ code: 'A', quantity: 1 })) })).toBe(false);
    expect(bad({ countedAt: '2026-12-07T10:00:00Z' })).toBe(false); // future
    expect(bad({ countedAt: '2026-11-20T10:00:00Z' })).toBe(false); // > 7 days ago
    expect(bad({ countedAt: 'yesterday' })).toBe(false);
    expect(bad({ looseUnit: 'lb' })).toBe(false);
    expect(bad({ subtractOnline: 'yes' })).toBe(false);
    expect(parseUserInput({ action: 'apply', shopId: 'nope', items: [{ code: 'A', quantity: 1 }] }, NOW).ok).toBe(false);
    expect(parseUserInput({ action: 'drop', shopId: SHOP }, NOW).ok).toBe(false);
  });

  it('parses key actions', () => {
    expect(parseUserInput({ action: 'createKey', shopId: SHOP, name: ' Billing PC ' }, NOW)).toEqual({
      ok: true,
      value: { action: 'createKey', shopId: SHOP, name: 'Billing PC' },
    });
    expect(parseUserInput({ action: 'createKey', shopId: SHOP, name: '' }, NOW).ok).toBe(false);
    expect(parseUserInput({ action: 'revokeKey', shopId: SHOP, id: SHOP }, NOW)).toMatchObject({ ok: true });
    expect(parseUserInput({ action: 'revokeKey', shopId: SHOP, id: '1' }, NOW).ok).toBe(false);
  });
});

describe('parseAgentInput', () => {
  it('needs no shop id (the key decides) and defaults dryRun to false', () => {
    expect(parseAgentInput({ items: [{ code: 'A', quantity: 3 }] }, NOW)).toMatchObject({ ok: true, value: { dryRun: false } });
    expect(parseAgentInput({ items: [{ code: 'A', quantity: 3 }], dryRun: true }, NOW)).toMatchObject({ ok: true, value: { dryRun: true } });
    expect(parseAgentInput({ items: [{ code: 'A', quantity: 3 }], dryRun: 'no' }, NOW).ok).toBe(false);
    expect(parseAgentInput('x', NOW).ok).toBe(false);
  });
});

describe('device keys', () => {
  it('are 32 random bytes, base64url, with a recognisable prefix', () => {
    const key = generateSyncKey();
    expect(key).toMatch(SYNC_KEY_RE);
    expect(generateSyncKey()).not.toBe(key);
    expect(keyPrefix(key)).toBe(key.slice(0, 12));
    expect(generateSyncKey(() => new Uint8Array(32).fill(255))).toBe('angsync_' + '_'.repeat(42) + '8');
  });

  it('are stored as a SHA-256 hex digest', async () => {
    expect(await hashSyncKey('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});
