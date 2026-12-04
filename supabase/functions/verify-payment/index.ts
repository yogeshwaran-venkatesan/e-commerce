/**
 * POST /functions/v1/verify-payment
 * Body: { orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature } (from Razorpay Checkout's handler)
 * → 200 { ok, status, refundNeeded }   → 400 { error: INVALID_INPUT | INVALID_SIGNATURE }
 * The signature proves the payment; the DB function re-checks the amount and is idempotent.
 * Logic + tests: ../_shared/razorpay.ts
 */
import { clientIp, json, readJson, withCors } from '../_shared/http.ts';
import { handleVerifyPayment } from '../_shared/razorpay.ts';
import { allowRequest, getShopSecrets, notifyOrder, serviceClient, shopOrigins } from '../_shared/db.ts';

const admin = serviceClient();

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'METHOD_NOT_ALLOWED' });
  if (!(await allowRequest(admin, `verify:${clientIp(req) ?? 'unknown'}`, 30, 600))) return json(429, { error: 'RATE_LIMITED' });
  try {
    const result = await handleVerifyPayment(await readJson(req), {
      async getPayment(razorpayOrderId) {
        const { data, error } = await admin.from('payments').select('shop_id, order_id, amount').eq('razorpay_order_id', razorpayOrderId).maybeSingle();
        if (error) throw error;
        return data ? { shopId: data.shop_id, orderId: data.order_id, amount: data.amount } : null;
      },
      getRazorpaySecret: async (shopId) => (await getShopSecrets(admin, shopId)).razorpayKeySecret,
      async markPaid(razorpayOrderId, paymentId, amount, method, raw) {
        const { data, error } = await admin.rpc('mark_order_paid', {
          p_razorpay_order_id: razorpayOrderId,
          p_razorpay_payment_id: paymentId,
          p_amount: amount,
          p_method: method,
          p_raw: raw,
        });
        if (error) throw new Error(error.message);
        return data;
      },
      notifyOrderPlaced: (shopId, orderId) => notifyOrder(admin, shopId, orderId, 'order_placed'),
    });
    return json(result.status, result.body);
  } catch (e) {
    console.error('verify-payment failed:', (e as Error).message);
    return json(500, { error: 'VERIFY_FAILED' });
  }
}, () => shopOrigins(admin)));
