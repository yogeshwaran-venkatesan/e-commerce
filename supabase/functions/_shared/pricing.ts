/**
 * THE pricing rules for Angadi. DEPENDENCY-FREE: imported by the checkout Edge
 * Function (authoritative — it recomputes everything from DB prices) and by the
 * Angular cart (display only). Same code ⇒ the shopper sees exactly what they pay.
 *
 * All amounts are integer paise.
 *
 * Rules:
 *  • subtotal      = Σ unitPrice × quantity
 *  • coupon        = applies only if subtotal ≥ minOrder;
 *                    percent → floor(subtotal × value / 100), capped by maxDiscount;
 *                    flat    → value, never more than the subtotal
 *  • free shipping = if the option has freeAboveThreshold and
 *                    (subtotal − discount) ≥ freeShippingThreshold
 *  • total         = subtotal − discount + shippingFee   (DB enforces the same identity)
 */

export const MAX_LINE_QUANTITY = 99;
export const MAX_LINES = 50;

export interface PricingLine {
  unitPrice: number;
  quantity: number;
}

export interface PricingCoupon {
  discountType: 'percent' | 'flat';
  discountValue: number;
  minOrder: number;
  maxDiscount: number | null;
}

export interface PricingShippingOption {
  fee: number;
  freeAboveThreshold: boolean;
}

export interface PricingInput {
  lines: PricingLine[];
  shipping: PricingShippingOption | null;
  freeShippingThreshold: number | null;
  coupon?: PricingCoupon | null;
}

export type CouponStatus = 'none' | 'applied' | 'min_order_not_met';

export interface PricingResult {
  subtotal: number;
  discount: number;
  shippingFee: number;
  total: number;
  couponStatus: CouponStatus;
  /** Paise still needed for free shipping (0 if already free or not applicable). */
  amountToFreeShipping: number;
}

const isPaise = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 1_000_000_000;

export function computeTotals(input: PricingInput): PricingResult {
  if (!Array.isArray(input.lines) || input.lines.length > MAX_LINES) {
    throw new RangeError('invalid number of lines');
  }

  let subtotal = 0;
  for (const line of input.lines) {
    if (!isPaise(line.unitPrice)) throw new RangeError('invalid unit price');
    if (!Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > MAX_LINE_QUANTITY) {
      throw new RangeError('invalid quantity');
    }
    subtotal += line.unitPrice * line.quantity;
  }

  let discount = 0;
  let couponStatus: CouponStatus = 'none';
  const c = input.coupon;
  if (c) {
    if (subtotal < c.minOrder) {
      couponStatus = 'min_order_not_met';
    } else {
      couponStatus = 'applied';
      if (c.discountType === 'percent') {
        const pct = Math.min(Math.max(c.discountValue, 0), 100);
        discount = Math.floor((subtotal * pct) / 100);
        if (c.maxDiscount !== null && c.maxDiscount !== undefined) discount = Math.min(discount, c.maxDiscount);
      } else {
        discount = Math.min(Math.max(c.discountValue, 0), subtotal);
      }
    }
  }

  const goods = subtotal - discount;
  let shippingFee = 0;
  let amountToFreeShipping = 0;
  if (input.shipping && input.lines.length > 0) {
    shippingFee = input.shipping.fee;
    const threshold = input.freeShippingThreshold;
    if (input.shipping.freeAboveThreshold && threshold !== null) {
      if (goods >= threshold) shippingFee = 0;
      else amountToFreeShipping = threshold - goods;
    }
  }

  return {
    subtotal,
    discount,
    shippingFee,
    total: goods + shippingFee,
    couponStatus,
    amountToFreeShipping,
  };
}

/** Effective unit price of a variant: its own price if set, else the product price. */
export function effectiveUnitPrice(productPrice: number, variantPrice: number | null | undefined): number {
  return variantPrice ?? productPrice;
}
