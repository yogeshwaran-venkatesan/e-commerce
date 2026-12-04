/**
 * POST /functions/v1/admin-staff   (Bearer: the admin's token)   OWNER only.
 *   { shopId, action: 'list' }                → 200 { team: [{ userId, email, role, createdAt }] }
 *   { shopId, action: 'add', email }          → 200 { invited: boolean }  adds a STAFF member;
 *        a new e-mail gets a Supabase invite link that opens the "set password" page.
 *   { shopId, action: 'remove', userId }      → 200 { removed: true }     staff only (never an owner)
 * Errors: 400 INVALID_INPUT | 401 | 403 OWNER_ONLY | 409 ALREADY_MEMBER | 422 TEAM_FULL | NOT_STAFF | 429
 * Owners are set up by the platform (grant_shop_admin), not here.
 */
import { json, readJson, withCors } from '../_shared/http.ts';
import { adminRole, allowRequest, callerFromRequest, serviceClient, shopOrigins } from '../_shared/db.ts';
import { parseStaffInput } from '../_shared/admin-input.ts';

const admin = serviceClient();
const MAX_STAFF = 20;

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'METHOD_NOT_ALLOWED' });
  const caller = await callerFromRequest(admin, req);
  if (!caller || caller === 'invalid') return json(401, { error: 'UNAUTHORIZED' });
  if (!(await allowRequest(admin, `admin-staff:${caller.id}`, 60, 600))) return json(429, { error: 'RATE_LIMITED' });

  const input = parseStaffInput(await readJson(req));
  if (!input) return json(400, { error: 'INVALID_INPUT' });

  try {
    if ((await adminRole(admin, input.shopId, caller.id)) !== 'owner') return json(403, { error: 'OWNER_ONLY' });

    if (input.action === 'list') {
      const { data, error } = await admin.rpc('shop_team', { p_shop_id: input.shopId });
      if (error) throw error;
      const team = ((data ?? []) as { user_id: string; email: string | null; role: string; created_at: string }[]).map((r) => ({
        userId: r.user_id,
        email: r.email,
        role: r.role,
        createdAt: r.created_at,
      }));
      return json(200, { team });
    }

    if (input.action === 'remove') {
      if (input.userId === caller.id) return json(422, { error: 'NOT_STAFF' });
      const { data, error } = await admin
        .from('admin_users')
        .delete()
        .eq('shop_id', input.shopId)
        .eq('user_id', input.userId)
        .eq('role', 'staff')
        .select('user_id');
      if (error) throw error;
      return data?.length ? json(200, { removed: true }) : json(422, { error: 'NOT_STAFF' });
    }

    // add
    const { count, error: ce } = await admin.from('admin_users').select('user_id', { count: 'exact', head: true }).eq('shop_id', input.shopId).eq('role', 'staff');
    if (ce) throw ce;
    if ((count ?? 0) >= MAX_STAFF) return json(422, { error: 'TEAM_FULL' });

    const { data: found, error: fe } = await admin.rpc('find_auth_user_by_email', { p_email: input.email });
    if (fe) throw fe;
    let userId = (found as string | null) ?? null;
    let invited = false;
    if (!userId) {
      // withCors only lets allowed origins through, so this is our own site.
      const origin = req.headers.get('origin');
      const { data: inv, error: ie } = await admin.auth.admin.inviteUserByEmail(input.email, {
        redirectTo: origin ? `${origin}/account/reset-password` : undefined,
      });
      if (ie || !inv.user) throw ie ?? new Error('invite returned no user');
      userId = inv.user.id;
      invited = true;
    }
    if (await adminRole(admin, input.shopId, userId)) return json(409, { error: 'ALREADY_MEMBER' });
    const { error: ae } = await admin.from('admin_users').insert({ shop_id: input.shopId, user_id: userId, role: 'staff' });
    if (ae) throw ae;
    return json(200, { invited });
  } catch (e) {
    console.error('admin-staff failed:', (e as Error).message);
    return json(500, { error: 'STAFF_FAILED' });
  }
}, () => shopOrigins(admin)));
