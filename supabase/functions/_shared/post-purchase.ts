/** Input checks for customer-order, admin-return and stock-alerts (pure — tested by vitest). */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// deno-lint-ignore no-control-regex
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export const RETURN_REASONS = ['damaged', 'wrong_item', 'not_as_described', 'quality', 'other'] as const;
export type ReturnReason = (typeof RETURN_REASONS)[number];

function text(v: unknown, max: number): string | null | 'invalid' {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string' || v.length > max || CONTROL.test(v)) return 'invalid';
  return v.trim() || null;
}

export type CustomerOrderInput =
  | { action: 'cancel'; orderId: string; reason: string | null }
  | { action: 'requestReturn'; orderId: string; reason: ReturnReason; note: string | null; items: { order_item_id: string; quantity: number }[] };

export function parseCustomerOrderInput(body: unknown): CustomerOrderInput | null {
  if (!isObj(body)) return null;
  const orderId = body['orderId'];
  if (typeof orderId !== 'string' || !UUID.test(orderId)) return null;
  if (body['action'] === 'cancel') {
    const reason = text(body['reason'], 300);
    return reason === 'invalid' ? null : { action: 'cancel', orderId, reason };
  }
  if (body['action'] === 'requestReturn') {
    const reason = body['reason'];
    if (typeof reason !== 'string' || !(RETURN_REASONS as readonly string[]).includes(reason)) return null;
    const note = text(body['note'], 1000);
    if (note === 'invalid') return null;
    const raw = body['items'];
    if (!Array.isArray(raw) || raw.length < 1 || raw.length > 50) return null;
    const items: { order_item_id: string; quantity: number }[] = [];
    const seen = new Set<string>();
    for (const it of raw) {
      if (!isObj(it)) return null;
      const id = it['orderItemId'];
      const q = it['quantity'];
      if (typeof id !== 'string' || !UUID.test(id) || seen.has(id.toLowerCase())) return null;
      if (typeof q !== 'number' || !Number.isInteger(q) || q < 1 || q > 99) return null;
      seen.add(id.toLowerCase());
      items.push({ order_item_id: id, quantity: q });
    }
    return { action: 'requestReturn', orderId, reason: reason as ReturnReason, note, items };
  }
  return null;
}

export interface AdminReturnInput {
  returnId: string;
  status: 'approved' | 'rejected' | 'received';
  note: string | null;
  restock: boolean;
  /** Paise; null = keep. */
  refundAmount: number | null;
}

export function parseAdminReturnInput(body: unknown): AdminReturnInput | null {
  if (!isObj(body)) return null;
  const returnId = body['returnId'];
  const status = body['status'];
  if (typeof returnId !== 'string' || !UUID.test(returnId)) return null;
  if (status !== 'approved' && status !== 'rejected' && status !== 'received') return null;
  const note = text(body['note'], 1000);
  if (note === 'invalid') return null;
  const restock = body['restock'];
  if (restock !== undefined && typeof restock !== 'boolean') return null;
  const amt = body['refundAmount'];
  if (amt !== undefined && amt !== null && (typeof amt !== 'number' || !Number.isInteger(amt) || amt < 0 || amt > 1_000_000_000)) return null;
  return { returnId, status, note, restock: restock === true, refundAmount: typeof amt === 'number' ? amt : null };
}

export function parseShopIdInput(body: unknown): string | null {
  if (!isObj(body)) return null;
  const shopId = body['shopId'];
  return typeof shopId === 'string' && UUID.test(shopId) ? shopId : null;
}
