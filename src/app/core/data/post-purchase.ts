import type { OrderStatus, OrderStatusChange } from '../models/commerce';

/**
 * Pure rules for "after the order" (cancel, returns) — the database decides again
 * (customer_cancel_order, customer_request_return); these only shape the order page.
 */

/** Customers may cancel until the order is shipped (mirrors customer_cancel_order). */
export const CANCELLABLE_STATUSES: readonly OrderStatus[] = ['pending_payment', 'new', 'packing'];
export const CANCEL_REASON_MAX = 300;
export const RETURN_NOTE_MAX = 1000;

export const RETURN_REASONS = ['damaged', 'wrong_item', 'not_as_described', 'quality', 'other'] as const;
export type ReturnReason = (typeof RETURN_REASONS)[number];
export type ReturnStatus = 'requested' | 'approved' | 'rejected' | 'received' | 'refunded';
/** A request in one of these states blocks a new one (one open request per order). */
export const OPEN_RETURN_STATUSES: readonly ReturnStatus[] = ['requested', 'approved', 'received'];

export function canCancel(status: OrderStatus | null | undefined): boolean {
  return !!status && CANCELLABLE_STATUSES.includes(status);
}

/** The shop's return window from config (0–90 days; anything else = no returns). */
export function returnWindowDays(config: { returns?: { windowDays?: number } } | null | undefined): number {
  const d = config?.returns?.windowDays;
  return typeof d === 'number' && Number.isInteger(d) && d > 0 ? Math.min(d, 90) : 0;
}

/**
 * Can the customer ask for a return right now?
 *  - off:          the shop does not accept returns (window 0)
 *  - not_delivered the order is not delivered (yet)
 *  - open          within the window (`deadline` = last day)
 *  - closed        the window has passed
 *  - unknown       delivered, but no "delivered" time in the history: let the server decide
 */
export type ReturnWindow = { state: 'off' | 'not_delivered' | 'closed' | 'unknown'; deadline: Date | null } | { state: 'open'; deadline: Date };

export function returnWindow(input: { status: OrderStatus; windowDays: number; history: readonly OrderStatusChange[]; now: Date }): ReturnWindow {
  if (input.windowDays <= 0) return { state: 'off', deadline: null };
  if (input.status !== 'delivered') return { state: 'not_delivered', deadline: null };
  const times = input.history
    .filter((h) => h.status === 'delivered')
    .map((h) => new Date(h.createdAt).getTime())
    .filter((t) => Number.isFinite(t));
  if (!times.length) return { state: 'unknown', deadline: null };
  const deadline = new Date(Math.max(...times) + input.windowDays * 86_400_000);
  return input.now.getTime() > deadline.getTime() ? { state: 'closed', deadline } : { state: 'open', deadline };
}

/**
 * How many of each order item can still be returned: bought − quantities in earlier requests
 * that were not rejected (same rule as customer_request_return). Keyed by order item id.
 */
export function returnableQuantities(
  items: readonly { id?: string; quantity: number }[],
  requests: readonly { status: ReturnStatus; items: readonly { orderItemId: string; quantity: number }[] }[],
): Record<string, number> {
  const used: Record<string, number> = {};
  for (const r of requests) {
    if (r.status === 'rejected') continue;
    for (const it of r.items) used[it.orderItemId] = (used[it.orderItemId] ?? 0) + it.quantity;
  }
  const out: Record<string, number> = {};
  for (const it of items) if (it.id) out[it.id] = Math.max(0, it.quantity - (used[it.id] ?? 0));
  return out;
}

export function hasOpenReturn(requests: readonly { status: ReturnStatus }[]): boolean {
  return requests.some((r) => OPEN_RETURN_STATUSES.includes(r.status));
}
