/**
 * HTTP security headers for the SSR server (see PROJECT_GUIDE.md §16).
 *
 * Content-Security-Policy, per HTML response:
 *   • scripts: our own files, Razorpay Checkout, the per-request NONCE (Angular puts it on the
 *     event-replay bootstrap script via CSP_NONCE) and the SHA-256 hashes of the inline scripts
 *     baked into the built index template (Angular's event-dispatch contract). Nothing else —
 *     an injected <script> or inline handler does not run.
 *   • styles: 'unsafe-inline' is needed (Angular component styles, the per-shop theme <style>,
 *     NgOptimizedImage style attributes). Style injection cannot run code.
 *   • images: any https (Unsplash, Supabase Storage, owner-provided URLs); fonts: Google Fonts.
 *   • connections: our Supabase project (REST, Auth, Storage, Edge Functions, Realtime) + Razorpay.
 *   • frames: Razorpay Checkout, Google Maps / OpenStreetMap embeds. Nobody may frame us
 *     (frame-ancestors 'self'), forms post only to us, no <base> hijack, no plugins.
 */
import { createHash, randomBytes } from 'node:crypto';

export function newNonce(): string {
  return randomBytes(16).toString('base64');
}

/** sha256-… source expressions for every inline (no src) script in an HTML template. */
export function inlineScriptHashes(html: string): string[] {
  const hashes = new Set<string>();
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = m[1];
    const body = m[2];
    if (/\bsrc\s*=/i.test(attrs) || /type\s*=\s*["']application\/json["']/i.test(attrs) || !body.trim()) continue;
    hashes.add(`'sha256-${createHash('sha256').update(body, 'utf8').digest('base64')}'`);
  }
  return [...hashes];
}

/** Origin (scheme://host) of the Supabase URL, plus its wss:// twin for Realtime. */
function supabaseOrigins(supabaseUrl: string): string[] {
  try {
    const u = new URL(supabaseUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return [];
    const ws = `${u.protocol === 'https:' ? 'wss' : 'ws'}://${u.host}`;
    return [u.origin, ws];
  } catch {
    return [];
  }
}

export interface CspOptions {
  nonce: string;
  scriptHashes: string[];
  supabaseUrl: string;
  /** Add upgrade-insecure-requests (only over HTTPS, so local http dev keeps working). */
  https: boolean;
}

export function buildCsp(o: CspOptions): string {
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': ["'self'", `'nonce-${o.nonce}'`, ...o.scriptHashes, 'https://checkout.razorpay.com'],
    'script-src-attr': ["'none'"],
    'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    'img-src': ["'self'", 'data:', 'blob:', 'https:'],
    'font-src': ["'self'", 'data:', 'https://fonts.gstatic.com'],
    'connect-src': ["'self'", ...supabaseOrigins(o.supabaseUrl), 'https://api.razorpay.com', 'https://lumberjack.razorpay.com'],
    'frame-src': ['https://api.razorpay.com', 'https://checkout.razorpay.com', 'https://www.google.com', 'https://www.openstreetmap.org'],
    'worker-src': ["'self'", 'blob:'],
    'manifest-src': ["'self'"],
    'form-action': ["'self'"],
    'base-uri': ["'self'"],
    'object-src': ["'none'"],
    'frame-ancestors': ["'self'"],
  };
  const parts = Object.entries(directives).map(([k, v]) => `${k} ${v.join(' ')}`);
  if (o.https) parts.push('upgrade-insecure-requests');
  return parts.join('; ');
}

/** Headers for every response (static files and pages). */
export function baselineHeaders(https: boolean): Record<string, string> {
  const h: Record<string, string> = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'SAMEORIGIN',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(self "https://api.razorpay.com")',
    // Razorpay may open bank/UPI pages in a popup that must be able to talk back.
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  };
  // Only over HTTPS: browsers ignore HSTS on http, and sending it on localhost would be wrong.
  if (https) h['Strict-Transport-Security'] = 'max-age=63072000; includeSubDomains';
  return h;
}
