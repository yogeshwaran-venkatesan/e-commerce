/** Small HTTP helpers for Deno Edge Functions (no dependencies). */

/** CORS headers for allowed browser origins (Access-Control-Allow-Origin is added per request by withCors). */
export const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Max-Age': '600',
};

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-store',
};

export function json(status: number, body: unknown, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...SECURITY_HEADERS, ...extraHeaders },
  });
}

/** First client IP from the proxy chain, or null. */
export function clientIp(req: Request): string | null {
  const fwd = req.headers.get('x-forwarded-for') ?? req.headers.get('cf-connecting-ip') ?? '';
  const ip = fwd.split(',')[0]?.trim() ?? '';
  return /^[0-9a-fA-F:.]{3,45}$/.test(ip) ? ip : null;
}

/** Reads a JSON body with a size cap. Returns undefined on bad JSON/oversize. */
export async function readJson(req: Request, maxBytes = 4096): Promise<unknown> {
  const text = await req.text();
  if (text.length > maxBytes) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

// ── CORS allow-list ──────────────────────────────────────────────────────────────
/**
 * Parses ALLOWED_ORIGINS: comma-separated origins, e.g.
 *   "https://shop.example.com,https://*.vercel.app,http://localhost:4200"
 * "*." matches exactly one or more sub-domain labels of that domain (never the bare domain
 * from another scheme). Anything that is not scheme://host[:port] is dropped.
 */
export function parseAllowedOrigins(raw: string | undefined | null): string[] {
  return (raw ?? '')
    .split(',')
    .map((o) => o.trim().toLowerCase().replace(/\/+$/, ''))
    .filter((o) => /^https?:\/\/(\*\.)?[a-z0-9.-]+(:\d{1,5})?$/.test(o));
}

export function originAllowed(origin: string | null, allowList: readonly string[]): boolean {
  if (!origin) return false;
  const o = origin.toLowerCase();
  if (!/^https?:\/\/[a-z0-9.-]+(:\d{1,5})?$/.test(o)) return false;
  return allowList.some((a) => {
    if (!a.includes('*.')) return a === o;
    const [scheme, rest] = a.split('://');
    const suffix = rest.slice(1); // ".vercel.app"
    if (!o.startsWith(`${scheme}://`)) return false;
    const host = o.slice(scheme.length + 3);
    return host.endsWith(suffix) && host.length > suffix.length && /^[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(host.slice(0, -suffix.length));
  });
}

/**
 * Wraps a function handler with an Origin allow-list:
 *  • no Origin header (server-to-server: Razorpay webhook, Auth hook, curl) → passes through;
 *  • browser call from an allowed origin → normal response + Access-Control-Allow-Origin;
 *  • browser call from any other site → 403, and the browser gets no CORS grant.
 * Allowed = ALLOWED_ORIGINS env + every shop's registered domain (loadExtra).
 */
export function withCors(
  handler: (req: Request) => Promise<Response>,
  loadExtra: () => Promise<string[]> = async () => [],
): (req: Request) => Promise<Response> {
  const fromEnv = parseAllowedOrigins(Deno.env.get('ALLOWED_ORIGINS'));
  return async (req) => {
    const origin = req.headers.get('origin');
    if (origin !== null) {
      let allowed = originAllowed(origin, fromEnv);
      if (!allowed) {
        try {
          allowed = originAllowed(origin, await loadExtra());
        } catch {
          allowed = false;
        }
      }
      if (!allowed) return json(403, { error: 'ORIGIN_NOT_ALLOWED' });
      const grant = { ...corsHeaders, 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: grant });
      const res = await handler(req);
      const headers = new Headers(res.headers);
      for (const [k, v] of Object.entries(grant)) headers.set(k, v);
      return new Response(res.body, { status: res.status, headers });
    }
    if (req.method === 'OPTIONS') return new Response(null, { status: 204 });
    return handler(req);
  };
}

/**
 * True when a bearer token is a PUBLIC project key rather than a user session: a legacy anon JWT
 * (role "anon", no subject) or a new `sb_publishable_…` key. supabase-js sends the public key as the
 * bearer token for signed-out visitors. (Decoding without verifying is fine here: a forged "anon"
 * token only ever gets guest rights — the same as sending no token at all.)
 */
export function isPublicKeyToken(token: string): boolean {
  if (token.startsWith('sb_publishable_')) return true;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))) as { role?: unknown; sub?: unknown };
    return payload.role === 'anon' && !payload.sub;
  } catch {
    return false;
  }
}
