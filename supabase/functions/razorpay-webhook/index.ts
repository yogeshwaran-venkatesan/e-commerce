/**
 * POST /functions/v1/razorpay-webhook?shop=<slug>
 * Configure in Razorpay Dashboard → Webhooks: events payment.captured, payment.failed,
 * order.paid; secret = shop_secrets.razorpay_webhook_secret. Deployed with verify_jwt off
 * (Razorpay sends no Supabase token) — the HMAC signature is the authentication.
 * Logic + tests: ../_shared/razorpay.ts
 */
import { json, withCors } from '../_shared/http.ts';
import { handleRazorpayWebhook } from '../_shared/razorpay.ts';
import { getShopSecrets, notifyOrder, serviceClient } from '../_shared/db.ts';

const admin = serviceClient();

// Server-to-server only: browser calls (with an Origin header) are refused by withCors.
Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'METHOD_NOT_ALLOWED' });
  try {
    const raw = await req.text();
    const result = await handleRazorpayWebhook(new URL(req.url).searchParams.get('shop'), raw, req.headers.get('x-razorpay-signature'), {
      async getShopIdBySlug(slug) {
        const { data } = await admin.from('shops').select('id').eq('slug', slug).maybeSingle();
        return data?.id ?? null;
      },
      getWebhookSecret: async (shopId) => (await getShopSecrets(admin, shopId)).razorpayWebhookSecret,
      async getPayment(razorpayOrderId) {
        const { data, error } = await admin.from('payments').select('shop_id, order_id, amount').eq('razorpay_order_id', razorpayOrderId).maybeSingle();
        if (error) throw error;
        return data ? { shopId: data.shop_id, orderId: data.order_id, amount: data.amount } : null;
      },
      async markPaid(razorpayOrderId, paymentId, amount, method, rawEvent) {
        const { data, error } = await admin.rpc('mark_order_paid', {
          p_razorpay_order_id: razorpayOrderId,
          p_razorpay_payment_id: paymentId,
          p_amount: amount,
          p_method: method,
          p_raw: rawEvent,
        });
        if (error) throw new Error(error.message);
        return data;
      },
      async markFailed(razorpayOrderId, paymentId, rawEvent) {
        const { error } = await admin.rpc('mark_payment_failed', { p_razorpay_order_id: razorpayOrderId, p_razorpay_payment_id: paymentId, p_raw: rawEvent });
        if (error) throw new Error(error.message);
      },
      notifyOrderPlaced: (shopId, orderId) => notifyOrder(admin, shopId, orderId, 'order_placed'),
    });
    return json(result.status, result.body);
  } catch (e) {
    console.error('razorpay-webhook failed:', (e as Error).message);
    return json(500, { error: 'WEBHOOK_FAILED' });
  }
}));
