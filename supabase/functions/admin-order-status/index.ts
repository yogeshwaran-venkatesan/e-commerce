/**
 * POST /functions/v1/admin-order-status   { orderId, status, note?, tracking? }   (Bearer: the admin's token)
 * tracking = { courier?, number?, url? (https) } — stored only when the new status is 'shipped'.
 * Runs the DB function admin_update_order_status AS THE CALLER (so is_shop_admin and the
 * allowed transitions are enforced by the database), then notifies the customer.
 * → 200 { order: { id, status, payment_status } }
 * → 401 UNAUTHORIZED | 404 NOT_FOUND | 422 INVALID_STATUS
 */
import { createClient } from 'npm:@supabase/supabase-js@2';
import { clientIp, json, readJson, withCors } from '../_shared/http.ts';
import { allowRequest, notifyOrder, serviceClient, shopOrigins } from '../_shared/db.ts';
import { parseTracking } from '../_shared/admin-input.ts';

const admin = serviceClient();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATUSES = ['packing', 'shipped', 'delivered', 'cancelled'];

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'METHOD_NOT_ALLOWED' });
  if (!(await allowRequest(admin, `admin-status:${clientIp(req) ?? 'unknown'}`, 300, 600))) return json(429, { error: 'RATE_LIMITED' });

  const auth = req.headers.get('authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return json(401, { error: 'UNAUTHORIZED' });

  const body = (await readJson(req)) as Record<string, unknown> | undefined;
  const orderId = body?.['orderId'];
  const status = body?.['status'];
  const note = body?.['note'];
  if (typeof orderId !== 'string' || !UUID.test(orderId) || typeof status !== 'string' || !STATUSES.includes(status)) {
    return json(400, { error: 'INVALID_INPUT' });
  }
  if (note !== undefined && note !== null && (typeof note !== 'string' || note.length > 500)) return json(400, { error: 'INVALID_INPUT' });
  const tracking = parseTracking(body?.['tracking']);
  if (tracking === 'invalid') return json(400, { error: 'INVALID_INPUT' });

  try {
    const asCaller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: auth } },
    });
    const { data, error } = await asCaller.rpc('admin_update_order_status', {
      p_order_id: orderId,
      p_status: status,
      p_note: typeof note === 'string' && note.trim() ? note.trim() : null,
      p_tracking: status === 'shipped' ? tracking : null,
    });
    if (error) {
      if (error.code === 'P0002' || /order not found/.test(error.message)) return json(404, { error: 'NOT_FOUND' });
      if (/invalid tracking/.test(error.message)) return json(400, { error: 'INVALID_INPUT' });
      if (error.code === '22023' || /invalid status change/.test(error.message)) return json(422, { error: 'INVALID_STATUS' });
      if (/JWT|jwt|not authenticated/.test(error.message)) return json(401, { error: 'UNAUTHORIZED' });
      throw new Error(error.message);
    }
    const order = data as { id: string; shop_id: string; status: string; payment_status: string };
    await notifyOrder(admin, order.shop_id, order.id, 'status_changed');
    return json(200, { order: { id: order.id, status: order.status, payment_status: order.payment_status } });
  } catch (e) {
    console.error('admin-order-status failed:', (e as Error).message);
    return json(500, { error: 'STATUS_FAILED' });
  }
}, () => shopOrigins(admin)));
