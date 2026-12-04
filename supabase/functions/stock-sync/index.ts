/**
 * POST /functions/v1/stock-sync — set stock from the shop's billing software.
 *
 * A) Admin panel (Authorization: Bearer <shop admin's token>; owner or staff):
 *    { action: 'preview' | 'apply', shopId, items: [{ code, quantity, unit? }], countedAt?, subtractOnline?, looseUnit? }
 *        → 200 { result }   (preview writes nothing; apply writes and logs a run)
 *    { action: 'createKey', shopId, name }  OWNER → 200 { key, id, keyPrefix }   (the key is shown only now)
 *    { action: 'revokeKey', shopId, id }    OWNER → 200 { ok: true }
 * B) Sync agent / billing integration (header X-Sync-Key: angsync_…; no browser, no CORS):
 *    { items: [{ code, quantity, unit? }], countedAt?, subtractOnline?, looseUnit?, dryRun? } → 200 { result }
 *
 * result = apply_stock_counts() output (see 20261206000100_stock_sync.sql). Missing options use the
 * shop's saved stock_sync_settings (subtract online orders: on; loose unit: kg).
 * Errors: 400 INVALID_INPUT {issues} | 401 UNAUTHORIZED | 403 FORBIDDEN | OWNER_ONLY | 409 TOO_MANY_KEYS |
 *         413 TOO_LARGE | 429 RATE_LIMITED | 500 SYNC_FAILED
 * Full guide for integrators: docs/STOCK_SYNC_API.md
 */
import { clientIp, json, withCors } from '../_shared/http.ts';
import { adminRole, allowRequest, callerFromRequest, dispatchStockAlerts, serviceClient, shopOrigins } from '../_shared/db.ts';
import {
  MAX_ACTIVE_KEYS,
  MAX_SYNC_BODY_BYTES,
  SYNC_KEY_RE,
  generateSyncKey,
  hashSyncKey,
  keyPrefix,
  parseAgentInput,
  parseUserInput,
  type SyncCounts,
} from '../_shared/stock-sync.ts';

const admin = serviceClient();

async function readBody(req: Request): Promise<unknown | 'too_large'> {
  const text = await req.text();
  if (text.length > MAX_SYNC_BODY_BYTES) return 'too_large';
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

async function runCounts(
  shopId: string,
  counts: SyncCounts,
  dryRun: boolean,
  who: { source: 'upload' | 'agent'; userId?: string; keyId?: string },
): Promise<Response> {
  const { data: saved, error: se } = await admin
    .from('stock_sync_settings')
    .select('subtract_online, loose_unit')
    .eq('shop_id', shopId)
    .maybeSingle();
  if (se) throw se;
  const { data, error } = await admin.rpc('apply_stock_counts', {
    p: {
      shop_id: shopId,
      items: counts.items,
      counted_at: counts.countedAt,
      subtract_online: counts.subtractOnline ?? saved?.subtract_online ?? true,
      loose_unit: counts.looseUnit ?? saved?.loose_unit ?? 'kg',
      dry_run: dryRun,
      source: who.source,
      user_id: who.userId ?? null,
      key_id: who.keyId ?? null,
    },
  });
  if (error) {
    if (/INVALID_INPUT/.test(error.message)) return json(400, { error: 'INVALID_INPUT' });
    throw error;
  }
  // Stock may be back: tell customers waiting for it.
  if (!dryRun) await dispatchStockAlerts(admin, shopId);
  return json(200, { result: data });
}

async function handleAgent(req: Request, key: string): Promise<Response> {
  const ip = clientIp(req) ?? 'unknown';
  if (!(await allowRequest(admin, `stock-sync-ip:${ip}`, 120, 600))) return json(429, { error: 'RATE_LIMITED' });
  if (!SYNC_KEY_RE.test(key)) return json(401, { error: 'UNAUTHORIZED' });
  const { data: row, error } = await admin
    .from('stock_sync_keys')
    .select('id, shop_id, revoked_at')
    .eq('key_hash', await hashSyncKey(key))
    .maybeSingle();
  if (error) throw error;
  if (!row || row.revoked_at) return json(401, { error: 'UNAUTHORIZED' });
  if (!(await allowRequest(admin, `stock-sync-key:${row.id}`, 30, 600))) return json(429, { error: 'RATE_LIMITED' });

  const body = await readBody(req);
  if (body === 'too_large') return json(413, { error: 'TOO_LARGE' });
  const input = parseAgentInput(body, new Date());
  if (!input.ok) return json(400, { error: 'INVALID_INPUT', issues: input.issues });

  await admin.from('stock_sync_keys').update({ last_used_at: new Date().toISOString() }).eq('id', row.id);
  return runCounts(row.shop_id as string, input.value, input.value.dryRun, { source: 'agent', keyId: row.id as string });
}

async function handleAdmin(req: Request): Promise<Response> {
  const caller = await callerFromRequest(admin, req);
  if (!caller || caller === 'invalid') return json(401, { error: 'UNAUTHORIZED' });
  if (!(await allowRequest(admin, `stock-sync-user:${caller.id}`, 60, 600))) return json(429, { error: 'RATE_LIMITED' });

  const body = await readBody(req);
  if (body === 'too_large') return json(413, { error: 'TOO_LARGE' });
  const input = parseUserInput(body, new Date());
  if (!input.ok) return json(400, { error: 'INVALID_INPUT', issues: input.issues });
  const v = input.value;

  const role = await adminRole(admin, v.shopId, caller.id);
  if (!role) return json(403, { error: 'FORBIDDEN' });

  if (v.action === 'preview' || v.action === 'apply') {
    return runCounts(v.shopId, v, v.action === 'preview', { source: 'upload', userId: caller.id });
  }
  if (role !== 'owner') return json(403, { error: 'OWNER_ONLY' });

  if (v.action === 'createKey') {
    const { count, error: ce } = await admin
      .from('stock_sync_keys')
      .select('id', { count: 'exact', head: true })
      .eq('shop_id', v.shopId)
      .is('revoked_at', null);
    if (ce) throw ce;
    if ((count ?? 0) >= MAX_ACTIVE_KEYS) return json(409, { error: 'TOO_MANY_KEYS' });
    const key = generateSyncKey();
    const { data, error } = await admin
      .from('stock_sync_keys')
      .insert({ shop_id: v.shopId, name: v.name, key_hash: await hashSyncKey(key), key_prefix: keyPrefix(key), created_by: caller.id })
      .select('id')
      .single();
    if (error) throw error;
    return json(200, { key, id: data.id, keyPrefix: keyPrefix(key) });
  }

  if (v.action !== 'revokeKey') return json(400, { error: 'INVALID_INPUT' });
  const { data, error } = await admin
    .from('stock_sync_keys')
    .update({ revoked_at: new Date().toISOString() })
    .eq('shop_id', v.shopId)
    .eq('id', v.id)
    .is('revoked_at', null)
    .select('id');
  if (error) throw error;
  return data?.length ? json(200, { ok: true }) : json(400, { error: 'INVALID_INPUT', issues: ['id'] });
}

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'METHOD_NOT_ALLOWED' });
  try {
    const key = req.headers.get('x-sync-key');
    return key !== null ? await handleAgent(req, key.trim()) : await handleAdmin(req);
  } catch (e) {
    console.error('stock-sync failed:', (e as Error).message);
    return json(500, { error: 'SYNC_FAILED' });
  }
}, () => shopOrigins(admin)));
