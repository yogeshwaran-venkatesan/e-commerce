/**
 * POST /functions/v1/whatsapp-otp-request   { "shop": "<slug>", "phone": "<any format>" }
 * → 200 { ok: true, phone: "+91…" }   then the browser calls supabase.auth.signInWithOtp({ phone })
 * → 4xx { error: INVALID_INPUT | INVALID_PHONE | SHOP_NOT_FOUND | METHOD_DISABLED | RATE_LIMITED }
 *
 * Called by anonymous shoppers (verify_jwt = false). Uses the service role ONLY
 * for the otp_requests table and reading the shop's auth flags.
 * Logic + tests: ../_shared/otp.ts
 */
import { createClient } from 'npm:@supabase/supabase-js@2';
import { clientIp, corsHeaders, json, readJson } from '../_shared/http.ts';
import { handleOtpRequest } from '../_shared/otp.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json(405, { error: 'METHOD_NOT_ALLOWED' });

  try {
    const result = await handleOtpRequest(await readJson(req), clientIp(req), {
      async getShopBySlug(slug) {
        const { data, error } = await admin.from('shops').select('id, status, config').eq('slug', slug).maybeSingle();
        if (error) throw error;
        return data
          ? { id: data.id, status: data.status, whatsappOtpEnabled: data.config?.auth?.methods?.whatsappOtp === true }
          : null;
      },
      async countRequests({ phone, ip, sinceSeconds }) {
        let q = admin
          .from('otp_requests')
          .select('id', { count: 'exact', head: true })
          .gte('created_at', new Date(Date.now() - sinceSeconds * 1000).toISOString());
        if (phone) q = q.eq('phone', phone);
        if (ip) q = q.eq('ip', ip);
        const { count, error } = await q;
        if (error) throw error;
        return count ?? 0;
      },
      async recordRequest({ shopId, phone, ip }) {
        const { error } = await admin.from('otp_requests').insert({ shop_id: shopId, phone, ip });
        if (error) throw error;
      },
    });
    return json(result.status, result.body);
  } catch (e) {
    console.error('whatsapp-otp-request failed:', (e as Error).message);
    return json(500, { error: 'OTP_FAILED' });
  }
});
