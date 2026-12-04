/**
 * Razorpay — signature checks, order creation, and the pure handlers behind the
 * verify-payment and razorpay-webhook Edge Functions. Web Crypto only (works in Deno
 * and Node), no SDK. Secrets come from shop_secrets (service role) and are never logged.
 *
 *  verify-payment   (browser, right after Razorpay Checkout succeeds)
 *    HMAC_SHA256(razorpay_order_id + "|" + razorpay_payment_id, key_secret) == signature
 *  razorpay-webhook (Razorpay → us, source of truth for late/failed events)
 *    HMAC_SHA256(raw body, webhook_secret) == X-Razorpay-Signature
 * Both then call the idempotent DB function mark_order_paid (amount re-checked there).
 */

const enc = new TextEncoder();

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Constant-time comparison of two hex/ASCII strings. */
export function safeEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verifyPaymentSignature(orderId: string, paymentId: string, signature: string, keySecret: string): Promise<boolean> {
  return safeEqual(await hmacSha256Hex(keySecret, `${orderId}|${paymentId}`), signature);
}

export async function verifyWebhookSignature(rawBody: string, signature: string, webhookSecret: string): Promise<boolean> {
  return safeEqual(await hmacSha256Hex(webhookSecret, rawBody), signature);
}

/** 32 random bytes as hex (guest order tokens). */
export function randomTokenHex(bytes = 32): string {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export class RazorpayError extends Error {}

/** POST /v1/orders — amount in paise. */
export async function createRazorpayOrder(
  input: { keyId: string; keySecret: string; amount: number; receipt: string; notes: Record<string, string> },
  fetchFn: typeof fetch = fetch,
): Promise<{ id: string }> {
  const res = await fetchFn('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${btoa(`${input.keyId}:${input.keySecret}`)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ amount: input.amount, currency: 'INR', receipt: input.receipt, notes: input.notes }),
  });
  if (!res.ok) {
    const text = (await res.text().catch(() => '')).slice(0, 300);
    throw new RazorpayError(`Razorpay ${res.status}: ${text}`);
  }
  const body = (await res.json()) as { id?: unknown };
  if (typeof body.id !== 'string' || !/^order_[A-Za-z0-9]{6,40}$/.test(body.id)) throw new RazorpayError('Razorpay: bad order id');
  return { id: body.id };
}

/**
 * POST /v1/payments/{id}/refund — full refund of a captured payment (amount in paise).
 * Razorpay refuses a second full refund of the same payment, so a repeated click cannot pay out twice.
 */
export async function createRazorpayRefund(
  input: { keyId: string; keySecret: string; paymentId: string; amount: number; notes: Record<string, string> },
  fetchFn: typeof fetch = fetch,
): Promise<{ id: string }> {
  if (!/^pay_[A-Za-z0-9]{6,40}$/.test(input.paymentId)) throw new RazorpayError('Razorpay: bad payment id');
  const res = await fetchFn(`https://api.razorpay.com/v1/payments/${input.paymentId}/refund`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${btoa(`${input.keyId}:${input.keySecret}`)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ amount: input.amount, speed: 'normal', notes: input.notes }),
  });
  if (!res.ok) {
    const text = (await res.text().catch(() => '')).slice(0, 300);
    throw new RazorpayError(`Razorpay ${res.status}: ${text}`);
  }
  const body = (await res.json()) as { id?: unknown };
  if (typeof body.id !== 'string' || !/^rfnd_[A-Za-z0-9]{6,40}$/.test(body.id)) throw new RazorpayError('Razorpay: bad refund id');
  return { id: body.id };
}

// ── verify-payment ────────────────────────────────────────────────────────────
const RZP_ORDER = /^order_[A-Za-z0-9]{6,40}$/;
const RZP_PAYMENT = /^pay_[A-Za-z0-9]{6,40}$/;
const HEX_SIG = /^[0-9a-f]{64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface HandlerResult {
  status: number;
  body: Record<string, unknown>;
}

export interface PaymentRecord {
  shopId: string;
  orderId: string;
  amount: number;
}

export interface PaidResult {
  order_id: string;
  newly_paid: boolean;
  status: string;
  refund_needed: boolean;
}

export interface VerifyPaymentDeps {
  getPayment(razorpayOrderId: string): Promise<PaymentRecord | null>;
  getRazorpaySecret(shopId: string): Promise<string | null>;
  markPaid(razorpayOrderId: string, paymentId: string, amount: number, method: string | null, raw: unknown): Promise<PaidResult>;
  notifyOrderPlaced(shopId: string, orderId: string): Promise<void>;
}

export async function handleVerifyPayment(raw: unknown, deps: VerifyPaymentDeps): Promise<HandlerResult> {
  if (!raw || typeof raw !== 'object') return { status: 400, body: { error: 'INVALID_INPUT' } };
  const r = raw as Record<string, unknown>;
  const orderId = r['orderId'];
  const rzpOrder = r['razorpayOrderId'];
  const rzpPayment = r['razorpayPaymentId'];
  const signature = r['razorpaySignature'];
  if (
    typeof orderId !== 'string' ||
    !UUID.test(orderId) ||
    typeof rzpOrder !== 'string' ||
    !RZP_ORDER.test(rzpOrder) ||
    typeof rzpPayment !== 'string' ||
    !RZP_PAYMENT.test(rzpPayment) ||
    typeof signature !== 'string' ||
    !HEX_SIG.test(signature)
  ) {
    return { status: 400, body: { error: 'INVALID_INPUT' } };
  }

  const payment = await deps.getPayment(rzpOrder);
  // Same answer whether the payment is unknown or belongs to another order (no oracle).
  if (!payment || payment.orderId.toLowerCase() !== orderId.toLowerCase()) return { status: 400, body: { error: 'INVALID_SIGNATURE' } };
  const secret = await deps.getRazorpaySecret(payment.shopId);
  if (!secret) return { status: 503, body: { error: 'PAYMENT_UNAVAILABLE' } };
  if (!(await verifyPaymentSignature(rzpOrder, rzpPayment, signature, secret))) {
    return { status: 400, body: { error: 'INVALID_SIGNATURE' } };
  }

  const result = await deps.markPaid(rzpOrder, rzpPayment, payment.amount, null, { source: 'verify-payment' });
  if (result.newly_paid && !result.refund_needed) await deps.notifyOrderPlaced(payment.shopId, payment.orderId);
  return { status: 200, body: { ok: true, status: result.status, refundNeeded: result.refund_needed } };
}

// ── razorpay-webhook ──────────────────────────────────────────────────────────
export interface WebhookDeps {
  getShopIdBySlug(slug: string): Promise<string | null>;
  getWebhookSecret(shopId: string): Promise<string | null>;
  getPayment(razorpayOrderId: string): Promise<PaymentRecord | null>;
  markPaid(razorpayOrderId: string, paymentId: string, amount: number, method: string | null, raw: unknown): Promise<PaidResult>;
  markFailed(razorpayOrderId: string, paymentId: string | null, raw: unknown): Promise<void>;
  notifyOrderPlaced(shopId: string, orderId: string): Promise<void>;
}

/**
 * Webhook URL per shop: /functions/v1/razorpay-webhook?shop=<slug>. Always answers 200
 * for well-signed events we do not act on (Razorpay retries non-2xx).
 */
export async function handleRazorpayWebhook(shopSlug: string | null, rawBody: string, signature: string | null, deps: WebhookDeps): Promise<HandlerResult> {
  if (!shopSlug || !/^[a-z0-9-]{2,50}$/.test(shopSlug) || !signature || rawBody.length > 100_000) {
    return { status: 400, body: { error: 'INVALID_INPUT' } };
  }
  const shopId = await deps.getShopIdBySlug(shopSlug);
  const secret = shopId ? await deps.getWebhookSecret(shopId) : null;
  if (!shopId || !secret) return { status: 400, body: { error: 'INVALID_INPUT' } };
  if (!(await verifyWebhookSignature(rawBody, signature, secret))) return { status: 401, body: { error: 'INVALID_SIGNATURE' } };

  let event: { event?: string; payload?: { payment?: { entity?: Record<string, unknown> } } };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return { status: 400, body: { error: 'INVALID_INPUT' } };
  }
  const entity = event.payload?.payment?.entity ?? {};
  const rzpOrder = typeof entity['order_id'] === 'string' ? entity['order_id'] : null;
  const rzpPayment = typeof entity['id'] === 'string' ? entity['id'] : null;
  if (!rzpOrder || !RZP_ORDER.test(rzpOrder)) return { status: 200, body: { ok: true, ignored: true } };

  const payment = await deps.getPayment(rzpOrder);
  if (!payment || payment.shopId !== shopId) return { status: 200, body: { ok: true, ignored: true } };

  const slim = { event: event.event, id: rzpPayment, method: entity['method'], status: entity['status'] };
  if (event.event === 'payment.captured' || event.event === 'order.paid') {
    if (!rzpPayment || !RZP_PAYMENT.test(rzpPayment)) return { status: 200, body: { ok: true, ignored: true } };
    const amount = typeof entity['amount'] === 'number' ? entity['amount'] : -1;
    const method = typeof entity['method'] === 'string' ? entity['method'] : null;
    try {
      const result = await deps.markPaid(rzpOrder, rzpPayment, amount, method, slim);
      if (result.newly_paid && !result.refund_needed) await deps.notifyOrderPlaced(shopId, payment.orderId);
    } catch (e) {
      if ((e as Error).message?.includes('AMOUNT_MISMATCH')) {
        console.error('razorpay-webhook: amount mismatch for', rzpOrder);
        return { status: 200, body: { ok: true, ignored: true } };
      }
      throw e;
    }
    return { status: 200, body: { ok: true } };
  }
  if (event.event === 'payment.failed') {
    await deps.markFailed(rzpOrder, rzpPayment, slim);
    return { status: 200, body: { ok: true } };
  }
  return { status: 200, body: { ok: true, ignored: true } };
}
