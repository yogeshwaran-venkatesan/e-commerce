/**
 * POST /functions/v1/create-order
 * Body: { shop, items:[{variantId, quantity}], couponCode?, shippingOptionId, address,
 *         email?, notes?, slotId?, paymentMethod:'cod'|'razorpay', language?, saveAddress?, expectedTotal?, preview? }
 * preview:true → 200 { preview, totals, coupon, payment:{cod, codMaxOrderValue, online}, lines } (no order)
 * Auth: optional (Bearer user token → customer order; none → guest, if the shop allows it).
 * → 200 { orderId, orderNumber, total, paymentMethod, guestToken|null, razorpay? }
 * → 4xx { error: <CheckoutErrorCode>, … }
 * Logic + tests: ../_shared/checkout.ts
 */
import { clientIp, json, readJson, withCors } from '../_shared/http.ts';
import { handleCreateOrder } from '../_shared/checkout.ts';
import { createRazorpayOrder, randomTokenHex, sha256Hex } from '../_shared/razorpay.ts';
import { callerFromRequest, getCoupon, getCustomerId, getShop, getShopSecrets, getVariants, notifyOrder, saveAddress, serviceClient, shopOrigins } from '../_shared/db.ts';

const admin = serviceClient();

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'METHOD_NOT_ALLOWED' });

  try {
    const user = await callerFromRequest(admin, req);
    // An expired/forged session must sign in again — never silently become a guest order.
    if (user === 'invalid') return json(401, { error: 'SIGN_IN_REQUIRED' });
    const result = await handleCreateOrder(await readJson(req, 16_384), { userId: user?.id ?? null, email: user?.email ?? null, ip: clientIp(req) }, {
      getShop: (slug) => getShop(admin, slug),
      getCustomerId: (shopId, userId) => getCustomerId(admin, shopId, userId),
      async countRecentAttempts(shopId, ip, sinceSeconds, kind) {
        const { count, error } = await admin
          .from('order_attempts')
          .select('id', { count: 'exact', head: true })
          .eq('shop_id', shopId)
          .eq('ip', ip)
          .eq('kind', kind)
          .gte('created_at', new Date(Date.now() - sinceSeconds * 1000).toISOString());
        if (error) throw error;
        return count ?? 0;
      },
      async recordAttempt(shopId, ip, kind) {
        const { error } = await admin.from('order_attempts').insert({ shop_id: shopId, ip, kind });
        if (error) throw error;
      },
      async expireUnpaid(shopId, minutes) {
        const { error } = await admin.rpc('expire_unpaid_orders', { p_shop_id: shopId, p_minutes: minutes });
        if (error) console.error('expire_unpaid_orders failed:', error.message);
      },
      getVariants: (shopId, ids) => getVariants(admin, shopId, ids),
      getCoupon: (shopId, code) => getCoupon(admin, shopId, code),
      async placeOrder(payload) {
        const { data, error } = await admin.rpc('place_order', { p: payload });
        if (error) throw new Error(error.message);
        const r = data as { order_id: string; order_number: string; status: string };
        return { orderId: r.order_id, orderNumber: r.order_number, status: r.status };
      },
      getRazorpaySecret: async (shopId) => (await getShopSecrets(admin, shopId)).razorpayKeySecret,
      createRazorpayOrder: (input) => createRazorpayOrder(input),
      async recordPayment({ shopId, orderId, razorpayOrderId, amount }) {
        const { error } = await admin.from('payments').insert({ shop_id: shopId, order_id: orderId, razorpay_order_id: razorpayOrderId, amount });
        if (error) throw error;
      },
      async cancelUnpaid(orderId, note) {
        await admin.rpc('cancel_unpaid_order', { p_order_id: orderId, p_note: note });
      },
      saveAddress: (shopId, customerId, address) => saveAddress(admin, shopId, customerId, address),
      notifyOrderPlaced: (shopId, orderId) => notifyOrder(admin, shopId, orderId, 'order_placed'),
      randomToken: () => randomTokenHex(),
      sha256Hex,
      now: () => new Date(),
    });
    return json(result.status, result.body);
  } catch (e) {
    console.error('create-order failed:', (e as Error).message);
    return json(500, { error: 'ORDER_FAILED' });
  }
}, () => shopOrigins(admin)));
