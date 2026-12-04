/**
 * Supabase Auth "Send SMS" hook → delivers the phone OTP over WhatsApp using the
 * requesting shop's own sender.
 *
 * Security: the request is a Standard Webhooks–signed call from Supabase Auth.
 * The signature is verified with SEND_SMS_HOOK_SECRET ("v1,whsec_…", set with
 * `supabase secrets set`). Unsigned or tampered calls are rejected.
 * Logic + tests: ../_shared/otp.ts
 */
import { withCors } from '../_shared/http.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { Webhook } from 'npm:standardwebhooks@1.0.0';
import { handleSendSmsHook } from '../_shared/otp.ts';
import { parseWhatsappSettings, sendWhatsappOtp } from '../_shared/whatsapp.ts';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const hookSecret = (Deno.env.get('SEND_SMS_HOOK_SECRET') ?? '').replace(/^v1,whsec_/, '');
const allowLogProvider = Deno.env.get('ALLOW_LOG_OTP_PROVIDER') === 'true';

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// Server-to-server only: browser calls (with an Origin header) are refused by withCors.
Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return reply(405, { error: { http_code: 405, message: 'method not allowed' } });
  if (!hookSecret) return reply(500, { error: { http_code: 500, message: 'hook secret not configured' } });

  const raw = await req.text();
  let payload: unknown;
  try {
    payload = new Webhook(hookSecret).verify(raw, Object.fromEntries(req.headers));
  } catch {
    return reply(401, { error: { http_code: 401, message: 'invalid signature' } });
  }

  try {
    const result = await handleSendSmsHook(payload, {
      async findPendingRequest(phone, withinSeconds) {
        const { data, error } = await admin
          .from('otp_requests')
          .select('id, shop_id')
          .eq('phone', phone)
          .is('consumed_at', null)
          .gte('created_at', new Date(Date.now() - withinSeconds * 1000).toISOString())
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (error) throw error;
        return data ? { id: data.id, shopId: data.shop_id } : null;
      },
      async markConsumed(id) {
        const { error } = await admin.from('otp_requests').update({ consumed_at: new Date().toISOString() }).eq('id', id);
        if (error) throw error;
      },
      async getShopById(id) {
        const { data, error } = await admin.from('shops').select('id, status, config').eq('id', id).maybeSingle();
        if (error) throw error;
        return data
          ? { id: data.id, status: data.status, whatsappOtpEnabled: data.config?.auth?.methods?.whatsappOtp === true }
          : null;
      },
      async getWhatsappSettings(shopId) {
        const { data, error } = await admin.from('shop_secrets').select('whatsapp').eq('shop_id', shopId).maybeSingle();
        if (error) throw error;
        return parseWhatsappSettings(data?.whatsapp);
      },
      send: (settings, phone, otp) => sendWhatsappOtp(settings, phone, otp, { fetch, allowLogProvider, log: console.log }),
      log: console.log,
    });
    return reply(result.status, result.body);
  } catch (e) {
    console.error('auth-send-sms-hook failed:', (e as Error).message);
    return reply(500, { error: { http_code: 500, message: 'Could not send the code. Please try again.' } });
  }
}));
