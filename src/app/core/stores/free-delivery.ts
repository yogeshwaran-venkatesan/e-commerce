/**
 * Free-delivery progress for the cart drawer (pure, unit-tested). Money in paise.
 * `null` when the shop has no threshold, the chosen delivery option never becomes free,
 * or the cart is empty — then the drawer shows no bar.
 */
export interface FreeDeliveryProgress {
  /** 0–100, whole percent (floored, so 100 only when unlocked). */
  percent: number;
  /** Paise still needed (0 when unlocked). */
  remaining: number;
  unlocked: boolean;
}

export function freeDeliveryProgress(input: {
  threshold: number | null | undefined;
  /** Goods value the threshold is judged on (subtotal − discount). */
  goods: number;
  /** Does the selected delivery option become free above the threshold? */
  optionQualifies: boolean;
}): FreeDeliveryProgress | null {
  const threshold = input.threshold;
  if (!input.optionQualifies || threshold === null || threshold === undefined || !Number.isFinite(threshold) || threshold <= 0) return null;
  const goods = Math.max(0, Math.trunc(input.goods));
  if (goods <= 0) return null;
  if (goods >= threshold) return { percent: 100, remaining: 0, unlocked: true };
  return { percent: Math.min(99, Math.floor((goods / threshold) * 100)), remaining: threshold - goods, unlocked: false };
}
