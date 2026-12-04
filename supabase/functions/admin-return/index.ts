/**
 * POST /functions/v1/admin-return   (Bearer: a shop admin's token — owner or staff)
 *   { returnId, status: 'approved' | 'rejected' | 'received', note?, restock?, refundAmount? (paise) }
 *   → 200 { returnRequest: { id, status, refundAmount, restocked } }
 * Runs admin_update_return AS THE CALLER (is_shop_admin + allowed transitions enforced by the database),
 * then tells the customer. Refunding a return is done by admin-refund { returnId } (owner).
 * Errors: 400 INVALID_INPUT | 401 | 404 NOT_FOUND | 422 INVALID_STATUS | 429 | 500
 */
import { createClient } from 'npm:@supabase/supabase-js@2';
import { json, readJson, withCors } from '../_shared/http.ts';
import { allowRequest, callerFromRequest, notifyOrder, serviceClient, shopOrigins } from '../_shared/db.ts';
import { parseAdminReturnInput } from '../_shared/post-purchase.ts';

const admin = serviceClient();

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'METHOD_NOT_ALLOWED' });
  const caller = await callerFromRequest(admin, req);
  if (!caller || caller === 'invalid') return json(401, { error: 'UNAUTHORIZED' });
  if (!(await allowRequest(admin, `admin-return:${caller.id}`, 120, 600))) return json(429, { error: 'RATE_LIMITED' });

  const input = parseAdminReturnInput(await readJson(req));
  if (!input) return json(400, { error: 'INVALID_INPUT' });

  try {
    const asCaller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: req.headers.get('authorization')! } },
    });
    const { data, error } = await asCaller.rpc('admin_update_return', {
      p_return_id: input.returnId,
      p_status: input.status,
      p_note: input.note,
      p_restock: input.restock,
      p_refund_amount: input.refundAmount,
    });
    if (error) {
      if (error.code === 'P0002' || /return not found/.test(error.message)) return json(404, { error: 'NOT_FOUND' });
      if (error.code === '22023' || /invalid return change/.test(error.message)) return json(422, { error: 'INVALID_STATUS' });
      if (/INVALID_INPUT/.test(error.message)) return json(400, { error: 'INVALID_INPUT' });
      if (/JWT|jwt|not authenticated/.test(error.message)) return json(401, { error: 'UNAUTHORIZED' });
      throw new Error(error.message);
    }
    const r = data as { id: string; shop_id: string; order_id: string; status: string; refund_amount: number; restocked: boolean };
    await notifyOrder(admin, r.shop_id, r.order_id, 'return_updated', r.status);
    return json(200, { returnRequest: { id: r.id, status: r.status, refundAmount: r.refund_amount, restocked: r.restocked } });
  } catch (e) {
    console.error('admin-return failed:', (e as Error).message);
    return json(500, { error: 'RETURN_FAILED' });
  }
}, () => shopOrigins(admin)));
