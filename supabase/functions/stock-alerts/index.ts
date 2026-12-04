/**
 * POST /functions/v1/stock-alerts   { shopId }   (Bearer: a shop admin's token)
 * Sends "back in stock" messages for every alert whose variant has stock again (email + WhatsApp
 * template `backInStock`), once per subscription. The admin panel calls this after saving a product;
 * the stock-sync function does the same after applying counts.
 * → 200 { sent: number } | 400 INVALID_INPUT | 401 | 403 FORBIDDEN | 429
 */
import { json, readJson, withCors } from '../_shared/http.ts';
import { adminRole, allowRequest, callerFromRequest, dispatchStockAlerts, serviceClient, shopOrigins } from '../_shared/db.ts';
import { parseShopIdInput } from '../_shared/post-purchase.ts';

const admin = serviceClient();

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'METHOD_NOT_ALLOWED' });
  const caller = await callerFromRequest(admin, req);
  if (!caller || caller === 'invalid') return json(401, { error: 'UNAUTHORIZED' });
  if (!(await allowRequest(admin, `stock-alerts:${caller.id}`, 60, 600))) return json(429, { error: 'RATE_LIMITED' });
  const shopId = parseShopIdInput(await readJson(req));
  if (!shopId) return json(400, { error: 'INVALID_INPUT' });
  try {
    if (!(await adminRole(admin, shopId, caller.id))) return json(403, { error: 'FORBIDDEN' });
    return json(200, { sent: await dispatchStockAlerts(admin, shopId) });
  } catch (e) {
    console.error('stock-alerts failed:', (e as Error).message);
    return json(500, { error: 'FAILED' });
  }
}, () => shopOrigins(admin)));
