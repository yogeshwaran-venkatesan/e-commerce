/** CORS allow-list parsing and matching (http.ts). */
import { describe, expect, it } from 'vitest';
import { originAllowed, parseAllowedOrigins } from './http.ts';

describe('parseAllowedOrigins', () => {
  it('keeps scheme://host[:port] entries, lower-cases them and drops junk', () => {
    expect(parseAllowedOrigins(' https://Shop.Example.com/ ,http://localhost:4200,https://*.vercel.app, *, javascript:alert(1), https://x.com/path')).toEqual([
      'https://shop.example.com',
      'http://localhost:4200',
      'https://*.vercel.app',
    ]);
    expect(parseAllowedOrigins(undefined)).toEqual([]);
  });
});

describe('originAllowed', () => {
  const list = parseAllowedOrigins('https://shop.example.com,http://localhost:4200,https://*.vercel.app');

  it('allows exact origins and real sub-domains of a wildcard', () => {
    expect(originAllowed('https://shop.example.com', list)).toBe(true);
    expect(originAllowed('http://localhost:4200', list)).toBe(true);
    expect(originAllowed('https://e-commerce-bice-five-46.vercel.app', list)).toBe(true);
    expect(originAllowed('https://a.b.vercel.app', list)).toBe(true);
  });

  it('refuses look-alikes, other schemes/ports, missing and malformed origins', () => {
    for (const o of [
      'https://evil.com',
      'http://shop.example.com',
      'https://shop.example.com.evil.com',
      'https://evilshop.example.com',
      'https://vercel.app',
      'https://evil-vercel.app',
      'https://x.vercel.app.evil.com',
      'http://localhost:4300',
      'null',
      '',
    ]) {
      expect(originAllowed(o, list), o).toBe(false);
    }
    expect(originAllowed(null, list)).toBe(false);
  });
});
