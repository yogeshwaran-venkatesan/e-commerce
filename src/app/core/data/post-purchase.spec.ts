import { canCancel, hasOpenReturn, returnWindow, returnWindowDays, returnableQuantities } from './post-purchase';

describe('post-purchase rules', () => {
  it('allows cancelling only until the order is shipped', () => {
    expect(canCancel('pending_payment')).toBe(true);
    expect(canCancel('new')).toBe(true);
    expect(canCancel('packing')).toBe(true);
    expect(canCancel('shipped')).toBe(false);
    expect(canCancel('delivered')).toBe(false);
    expect(canCancel('cancelled')).toBe(false);
    expect(canCancel(null)).toBe(false);
  });

  it('reads the return window from config (missing, 0 or invalid = no returns)', () => {
    expect(returnWindowDays(null)).toBe(0);
    expect(returnWindowDays({})).toBe(0);
    expect(returnWindowDays({ returns: { windowDays: 0 } })).toBe(0);
    expect(returnWindowDays({ returns: { windowDays: 7 } })).toBe(7);
    expect(returnWindowDays({ returns: { windowDays: 2.5 } })).toBe(0);
    expect(returnWindowDays({ returns: { windowDays: 500 } })).toBe(90);
  });

  describe('returnWindow', () => {
    const delivered = { status: 'delivered' as const, note: null, createdAt: '2026-12-01T10:00:00Z' };
    const base = { status: 'delivered' as const, windowDays: 7, history: [delivered], now: new Date('2026-12-05T10:00:00Z') };

    it('is off when the shop takes no returns, and waits for delivery', () => {
      expect(returnWindow({ ...base, windowDays: 0 }).state).toBe('off');
      expect(returnWindow({ ...base, status: 'shipped' }).state).toBe('not_delivered');
    });

    it('is open until window days after the (latest) delivered time', () => {
      const w = returnWindow(base);
      expect(w.state).toBe('open');
      expect(w.deadline?.toISOString()).toBe('2026-12-08T10:00:00.000Z');
      expect(returnWindow({ ...base, now: new Date('2026-12-08T10:00:00Z') }).state).toBe('open');
      expect(returnWindow({ ...base, now: new Date('2026-12-08T10:00:01Z') }).state).toBe('closed');
      const later = { ...delivered, createdAt: '2026-12-04T10:00:00Z' };
      expect(returnWindow({ ...base, history: [delivered, later], now: new Date('2026-12-10T10:00:00Z') }).state).toBe('open');
    });

    it('is unknown (server decides) without a delivered time', () => {
      expect(returnWindow({ ...base, history: [] }).state).toBe('unknown');
    });
  });

  it('subtracts earlier, not rejected requests from what can still be returned', () => {
    const items = [
      { id: 'a', quantity: 3 },
      { id: 'b', quantity: 1 },
      { quantity: 2 },
    ];
    const requests = [
      { status: 'refunded' as const, items: [{ orderItemId: 'a', quantity: 1 }] },
      { status: 'rejected' as const, items: [{ orderItemId: 'b', quantity: 1 }] },
      { status: 'requested' as const, items: [{ orderItemId: 'a', quantity: 1 }] },
    ];
    expect(returnableQuantities(items, requests)).toEqual({ a: 1, b: 1 });
    expect(hasOpenReturn(requests)).toBe(true);
    expect(hasOpenReturn([requests[0], requests[1]])).toBe(false);
  });
});
