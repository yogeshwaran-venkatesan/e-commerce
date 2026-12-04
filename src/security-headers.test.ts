/** SSR security headers (security-headers.ts): CSP contents, script hashes, HSTS only over HTTPS. */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { baselineHeaders, buildCsp, inlineScriptHashes, newNonce } from './security-headers';

describe('inlineScriptHashes', () => {
  it('hashes inline scripts only (not src, JSON state or empty tags)', () => {
    const body = 'window.x=1;';
    const html = `<script>${body}</script><script src="main.js" type="module"></script><script id="ng-state" type="application/json">{"a":1}</script><script> </script>`;
    const expected = `'sha256-${createHash('sha256').update(body).digest('base64')}'`;
    expect(inlineScriptHashes(html)).toEqual([expected]);
  });
});

describe('buildCsp', () => {
  const csp = buildCsp({ nonce: 'abc123', scriptHashes: ["'sha256-XYZ'"], supabaseUrl: 'https://proj.supabase.co', https: true });
  const directive = (name: string) => csp.split('; ').find((d) => d.startsWith(name + ' ')) ?? '';

  it('only lets our scripts, the nonce, known hashes and Razorpay run — never unsafe-inline/eval', () => {
    expect(directive('script-src')).toBe("script-src 'self' 'nonce-abc123' 'sha256-XYZ' https://checkout.razorpay.com");
    expect(csp).not.toMatch(/script-src[^;]*unsafe/);
    expect(directive('script-src-attr')).toBe("script-src-attr 'none'");
    expect(directive('object-src')).toBe("object-src 'none'");
  });

  it('limits connections to us, our Supabase project (incl. Realtime) and Razorpay', () => {
    expect(directive('connect-src')).toBe(
      "connect-src 'self' https://proj.supabase.co wss://proj.supabase.co https://api.razorpay.com https://lumberjack.razorpay.com",
    );
  });

  it('blocks framing by others, foreign form posts and <base> hijacks; upgrades http only over https', () => {
    expect(directive('frame-ancestors')).toBe("frame-ancestors 'self'");
    expect(directive('form-action')).toBe("form-action 'self'");
    expect(directive('base-uri')).toBe("base-uri 'self'");
    expect(csp.endsWith('upgrade-insecure-requests')).toBe(true);
    expect(buildCsp({ nonce: 'n', scriptHashes: [], supabaseUrl: '', https: false })).not.toContain('upgrade-insecure-requests');
  });

  it('ignores a malformed Supabase URL instead of injecting it', () => {
    const bad = buildCsp({ nonce: 'n', scriptHashes: [], supabaseUrl: "javascript:alert(1); script-src *", https: false });
    expect(bad).not.toContain('javascript');
    expect(bad).not.toContain('script-src *');
  });
});

describe('baselineHeaders / newNonce', () => {
  it('sends HSTS only over HTTPS, always nosniff + frame protection', () => {
    expect(baselineHeaders(true)['Strict-Transport-Security']).toBe('max-age=63072000; includeSubDomains');
    expect(baselineHeaders(false)['Strict-Transport-Security']).toBeUndefined();
    expect(baselineHeaders(false)['X-Content-Type-Options']).toBe('nosniff');
    expect(baselineHeaders(false)['X-Frame-Options']).toBe('SAMEORIGIN');
  });

  it('makes a fresh 128-bit nonce each time', () => {
    const a = newNonce();
    expect(Buffer.from(a, 'base64')).toHaveLength(16);
    expect(newNonce()).not.toBe(a);
  });
});
