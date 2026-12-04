import {
  BANNER_LINK_RE,
  couponToForm,
  dateInputToIso,
  emptyCouponForm,
  isoToDateInput,
  normalizeCouponCode,
  scheduleState,
  validateCoupon,
  type Coupon,
  type CouponForm,
} from './admin-marketing';

const form = (over: Partial<CouponForm>): CouponForm => ({ ...emptyCouponForm(), code: 'SAVE10', value: '10', ...over });

describe('admin marketing helpers', () => {
  it('upper-cases coupon codes and drops spaces', () => {
    expect(normalizeCouponCode(' save 10 ')).toBe('SAVE10');
  });

  it('validates percent coupons like the database', () => {
    expect(validateCoupon(form({ value: '0' })).errors.value).toBe('percent');
    expect(validateCoupon(form({ value: '101' })).errors.value).toBe('percent');
    expect(validateCoupon(form({ value: '12.5' })).errors.value).toBe('percent');
    const ok = validateCoupon(form({ code: 'diwali-25', value: '25', maxDiscount: '200', minOrder: '999.50' }));
    expect(ok.row).toEqual(
      expect.objectContaining({ code: 'DIWALI-25', discount_type: 'percent', discount_value: 25, max_discount: 20000, min_order: 99950 }),
    );
  });

  it('stores flat amounts in paise and ignores the cap for flat coupons', () => {
    const r = validateCoupon(form({ discountType: 'flat', value: '100', maxDiscount: '50' }));
    expect(r.row?.discount_value).toBe(10000);
    expect(r.row?.max_discount).toBeNull();
    expect(validateCoupon(form({ discountType: 'flat', value: '0' })).errors.value).toBe('flat');
  });

  it('rejects bad codes, limits and date ranges', () => {
    expect(validateCoupon(form({ code: 'AB' })).errors.code).toBe('code');
    expect(validateCoupon(form({ code: 'NO$WAY' })).errors.code).toBe('code');
    expect(validateCoupon(form({ usageLimit: '0' })).errors.usageLimit).toBe('usageLimit');
    expect(validateCoupon(form({ startDate: '2026-12-10', endDate: '2026-12-09' })).errors.endDate).toBe('endBeforeStart');
    expect(validateCoupon(form({ startDate: '2026-12-10', endDate: '2026-12-10' })).row).not.toBeNull();
  });

  it('round-trips dates through the form (end date = last valid day)', () => {
    const start = dateInputToIso('2026-12-10')!;
    const end = dateInputToIso('2026-12-31', true)!;
    expect(isoToDateInput(start)).toBe('2026-12-10');
    expect(isoToDateInput(end, true)).toBe('2026-12-31');
    const c: Coupon = {
      id: '1', code: 'X1Y', description: null, discountType: 'flat', discountValue: 12950, minOrder: 0, maxDiscount: null,
      startsAt: start, endsAt: end, usageLimit: 5, usedCount: 2, isPublic: true, isActive: true,
    };
    const f = couponToForm(c);
    expect(f.value).toBe('129.50');
    expect(f.endDate).toBe('2026-12-31');
    expect(f.usageLimit).toBe('5');
  });

  it('knows whether a window is live, scheduled or ended', () => {
    const now = Date.parse('2026-12-04T12:00:00Z');
    expect(scheduleState(null, null, now)).toBe('live');
    expect(scheduleState('2026-12-05T00:00:00Z', null, now)).toBe('scheduled');
    expect(scheduleState(null, '2026-12-04T00:00:00Z', now)).toBe('ended');
  });

  it('accepts only store paths or https links for banners', () => {
    expect(BANNER_LINK_RE.test('/products?category=tea')).toBe(true);
    expect(BANNER_LINK_RE.test('https://example.com/sale')).toBe(true);
    expect(BANNER_LINK_RE.test('http://example.com')).toBe(false);
    expect(BANNER_LINK_RE.test('javascript:alert(1)')).toBe(false);
    expect(BANNER_LINK_RE.test('/with space')).toBe(false);
  });
});
