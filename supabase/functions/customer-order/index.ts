/**
 * POST /functions/v1/customer-order   (Bearer: the signed-in customer's token)
 *   { action: 'cancel', orderId, reason? }
 *       → 200 { order: { id, status, refundDue } }   allowed until the order is shipped;
 *         stock goes back; a paid online order is flagged for refund; customer + owner are told.
 *   { action: 'requestReturn', orderId, reason, note?, items: [{ orderItemId, quantity }] }
 *       → 200 { returnRequest: { id, status, refundAmount } }   within the shop's return window; owner is told.
 * Runs the DB functions AS THE CALLER (ownership is checked by the database).
 * Errors: 400 INVALID_INPUT | 401 UNAUTHORIZED | 404 NOT_FOUND | 409 NOT_CANCELLABLE | RETURNS_NOT_ACCEPTED |
 *         NOT_DELIVERED | RETURN_WINDOW_CLOSED | RETURN_ALREADY_OPEN | 429 RATE_LIMITED | 500 FAILED
 */
import { createClient } from 'npm:@supabase/supabase-js@2';
import { json, readJson, withCors } from '../_shared/http.ts';
import { allowRequest, callerFromRequest, notifyOrder, serviceClient, shopOrigins } from '../_shared/db.ts';
import { parseCustomerOrderInput } from '../_shared/post-purchase.ts';

const admin = serviceClient();
const CONFLICTS = ['NOT_CANCELLABLE', 'RETURNS_NOT_ACCEPTED', 'NOT_DELIVERED', 'RETURN_WINDOW_CLOSED', 'RETURN_ALREADY_OPEN'];

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'METHOD_NOT_ALLOWED' });
  const caller = await callerFromRequest(admin, req);
  if (!caller || caller === 'invalid') return json(401, { error: 'UNAUTHORIZED' });
  if (!(await allowRequest(admin, `customer-order:${caller.id}`, 20, 600))) return json(429, { error: 'RATE_LIMITED' });

  const input = parseCustomerOrderInput(await readJson(req, 16_384));
  if (!input) return json(400, { error: 'INVALID_INPUT' });

  try {
    const asCaller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: req.headers.get('authorization')! } },
    });
    const { data, error } =
      input.action === 'cancel'
        ? await asCaller.rpc('customer_cancel_order', { p_order_id: input.orderId, p_reason: input.reason })
        : await asCaller.rpc('customer_request_return', {
            p_order_id: input.orderId,
            p_items: input.items,
            p_reason: input.reason,
            p_note: input.note,
          });
    if (error) {
      if (error.code === 'P0002' || /not found/.test(error.message)) return json(404, { error: 'NOT_FOUND' });
      const code = CONFLICTS.find((c) => error.message.includes(c));
      if (code) return json(409, { error: code });
      if (/INVALID_INPUT/.test(error.message)) return json(400, { error: 'INVALID_INPUT' });
      if (/JWT|jwt|not authenticated/.test(error.message)) return json(401, { error: 'UNAUTHORIZED' });
      throw new Error(error.message);
    }
    if (input.action === 'cancel') {
      const o = data as { id: string; shop_id: string; status: string; refund_due: boolean };
      await notifyOrder(admin, o.shop_id, o.id, 'customer_cancelled');
      return json(200, { order: { id: o.id, status: o.status, refundDue: o.refund_due } });
    }
    const r = data as { id: string; shop_id: string; order_id: string; status: string; refund_amount: number };
    await notifyOrder(admin, r.shop_id, r.order_id, 'return_requested', 'requested');
    return json(200, { returnRequest: { id: r.id, status: r.status, refundAmount: r.refund_amount } });
  } catch (e) {
    console.error('customer-order failed:', (e as Error).message);
    return json(500, { error: 'FAILED' });
  }
}, () => shopOrigins(admin)));
