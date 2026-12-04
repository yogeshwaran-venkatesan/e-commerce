/**
 * POST /functions/v1/admin-refund   { orderId, note? }   (Bearer: the admin's token)   OWNER only.
 * For a cancelled order that was paid. How the refund happens is the shop's PLAN (shop_plans.refund_mode,
 * set by the platform, never by the shop):
 *   • 'manual'   — the owner has returned the money themselves (UPI/cash/bank); we record it.
 *   • 'razorpay' — we ask Razorpay to refund the captured payment in full, then record it.
 * The customer is notified (status "refunded").
 * → 200 { order: { id, status }, method, refundId }
 * → 400 INVALID_INPUT | 401 | 403 OWNER_ONLY | 404 NOT_FOUND | 409 NOT_REFUNDABLE | 502 RAZORPAY_FAILED | 429
 */
import { json, readJson, withCors } from '../_shared/http.ts';
import { adminRole, allowRequest, callerFromRequest, getShopSecrets, notifyOrder, serviceClient, shopOrigins } from '../_shared/db.ts';
import { parseRefundInput } from '../_shared/admin-input.ts';
import { createRazorpayRefund } from '../_shared/razorpay.ts';

const admin = serviceClient();

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'METHOD_NOT_ALLOWED' });
  const caller = await callerFromRequest(admin, req);
  if (!caller || caller === 'invalid') return json(401, { error: 'UNAUTHORIZED' });
  if (!(await allowRequest(admin, `admin-refund:${caller.id}`, 30, 600))) return json(429, { error: 'RATE_LIMITED' });

  const input = parseRefundInput(await readJson(req));
  if (!input) return json(400, { error: 'INVALID_INPUT' });

  try {
    const { data: order, error } = await admin
      .from('orders')
      .select('id, shop_id, order_number, status, payment_status, total, shops(config)')
      .eq('id', input.orderId)
      .maybeSingle();
    if (error) throw error;
    if (!order) return json(404, { error: 'NOT_FOUND' });
    if ((await adminRole(admin, order.shop_id, caller.id)) !== 'owner') return json(403, { error: 'OWNER_ONLY' });
    if (order.status !== 'cancelled' || order.payment_status !== 'paid') return json(409, { error: 'NOT_REFUNDABLE' });

    const { data: limits, error: le } = await admin.rpc('shop_limits', { p_shop_id: order.shop_id }).single();
    if (le) throw le;
    const mode = (limits as { refund_mode: string }).refund_mode === 'razorpay' ? 'razorpay' : 'manual';

    let refundId: string | null = null;
    if (mode === 'razorpay') {
      const { data: pay, error: pe } = await admin
        .from('payments')
        .select('razorpay_payment_id, amount')
        .eq('order_id', order.id)
        .eq('status', 'captured')
        .maybeSingle();
      if (pe) throw pe;
      // COD orders marked paid on delivery have no Razorpay payment: the owner refunds them by hand.
      if (!pay?.razorpay_payment_id) return json(409, { error: 'NO_ONLINE_PAYMENT' });
      const keyId = ((order as { shops?: { config?: { payments?: { razorpay?: { keyId?: string } } } } }).shops?.config?.payments?.razorpay?.keyId) ?? '';
      const secret = (await getShopSecrets(admin, order.shop_id)).razorpayKeySecret;
      if (!keyId || !secret) return json(409, { error: 'RAZORPAY_NOT_CONFIGURED' });
      try {
        refundId = (
          await createRazorpayRefund({
            keyId,
            keySecret: secret,
            paymentId: pay.razorpay_payment_id,
            amount: pay.amount,
            notes: { order: String(order.order_number) },
          })
        ).id;
      } catch (e) {
        console.error('razorpay refund failed:', (e as Error).message);
        return json(502, { error: 'RAZORPAY_FAILED' });
      }
    }

    const { data: rec, error: re } = await admin.rpc('record_refund', {
      p_order_id: order.id,
      p_method: mode,
      p_refund_id: refundId,
      p_note: input.note,
      p_by: caller.id,
    });
    if (re) {
      if (/NOT_REFUNDABLE/.test(re.message)) return json(409, { error: 'NOT_REFUNDABLE' });
      throw re;
    }
    if ((rec as { newly_refunded?: boolean })?.newly_refunded) await notifyOrder(admin, order.shop_id, order.id, 'status_changed');
    return json(200, { order: { id: order.id, status: 'refunded' }, method: mode, refundId });
  } catch (e) {
    console.error('admin-refund failed:', (e as Error).message);
    return json(500, { error: 'REFUND_FAILED' });
  }
}, () => shopOrigins(admin)));
