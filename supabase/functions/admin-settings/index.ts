/**
 * POST /functions/v1/admin-settings   { shopId, settings: { <section>: … } }   (Bearer: the admin's token)
 * OWNER only. Replaces the owner-editable sections of the shop config (contact, payments, shipping,
 * features, sign-in, languages, SEO, GST business details, …). Platform sections (slug, theme,
 * branding, layout) cannot be changed here. The merged config must pass the storefront schema.
 * → 200 { config }   → 400 INVALID_INPUT | NOT_EDITABLE | INVALID_SETTINGS {issues}   → 401 | 403 | 429
 * Logic + tests: ../_shared/admin-settings.ts
 */
import { json, readJson, withCors } from '../_shared/http.ts';
import { adminRole, allowRequest, callerFromRequest, serviceClient, shopOrigins } from '../_shared/db.ts';
import { parseSettingsInput } from '../_shared/admin-input.ts';
import { applyOwnerSettings } from '../_shared/admin-settings.ts';

const admin = serviceClient();

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'METHOD_NOT_ALLOWED' });
  const caller = await callerFromRequest(admin, req);
  if (!caller || caller === 'invalid') return json(401, { error: 'UNAUTHORIZED' });
  if (!(await allowRequest(admin, `admin-settings:${caller.id}`, 60, 600))) return json(429, { error: 'RATE_LIMITED' });

  const input = parseSettingsInput(await readJson(req, 64 * 1024));
  if (!input) return json(400, { error: 'INVALID_INPUT' });

  try {
    if ((await adminRole(admin, input.shopId, caller.id)) !== 'owner') return json(403, { error: 'OWNER_ONLY' });
    const { data: shop, error } = await admin.from('shops').select('config').eq('id', input.shopId).maybeSingle();
    if (error) throw error;
    if (!shop) return json(404, { error: 'NOT_FOUND' });

    const result = applyOwnerSettings(shop.config, input.settings);
    if (!result.ok) return json(400, { error: result.error, issues: result.issues });

    const { error: ue } = await admin.from('shops').update({ config: result.config }).eq('id', input.shopId);
    if (ue) throw ue;
    return json(200, { config: result.config });
  } catch (e) {
    console.error('admin-settings failed:', (e as Error).message);
    return json(500, { error: 'SETTINGS_FAILED' });
  }
}, () => shopOrigins(admin)));
