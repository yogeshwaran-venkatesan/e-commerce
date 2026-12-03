import { normalizeHost, parseDomainMap, resolveShop } from './shop-resolver';

describe('resolveShop', () => {
  describe('separate mode', () => {
    it('always returns ANGADI_SHOP_ID, whatever the host', () => {
      const env = { ANGADI_TENANCY_MODE: 'separate', ANGADI_SHOP_ID: 'kaveri-silks' };
      expect(resolveShop({ host: 'anything.com', env })).toEqual({ slug: 'kaveri-silks', source: 'env' });
    });

    it('ignores ?shop= overrides', () => {
      const env = { ANGADI_SHOP_ID: 'kaveri-silks', ANGADI_ALLOW_SHOP_OVERRIDE: 'true' };
      expect(resolveShop({ host: 'x', queryShop: 'thottam-fresh', env })?.slug).toBe('kaveri-silks');
    });

    it('fails fast when ANGADI_SHOP_ID is missing or malformed', () => {
      expect(() => resolveShop({ host: 'x', env: {} })).toThrow(/ANGADI_SHOP_ID/);
      expect(() => resolveShop({ host: 'x', env: { ANGADI_SHOP_ID: 'Bad Slug!' } })).toThrow(/ANGADI_SHOP_ID/);
    });

    it('rejects an unknown tenancy mode', () => {
      expect(() => resolveShop({ host: 'x', env: { ANGADI_TENANCY_MODE: 'multi' } })).toThrow(/TENANCY_MODE/);
    });
  });

  describe('shared mode', () => {
    const base = { ANGADI_TENANCY_MODE: 'shared' };

    it('uses the domain map first (case/port-insensitive)', () => {
      const env = { ...base, ANGADI_DOMAIN_MAP: '{"www.kaveri.in":"kaveri-silks"}' };
      expect(resolveShop({ host: 'WWW.Kaveri.in:443', env })).toEqual({ slug: 'kaveri-silks', source: 'domain-map' });
    });

    it('uses the shop_domains (database) match after the env domain map', () => {
      const env = { ...base, ANGADI_DOMAIN_MAP: '{"a.com":"kaveri-silks"}', ANGADI_BASE_DOMAIN: 'shops.example.com' };
      expect(resolveShop({ host: 'b.com', dbDomainSlug: 'thottam-fresh', env })).toEqual({ slug: 'thottam-fresh', source: 'domain-db' });
      expect(resolveShop({ host: 'a.com', dbDomainSlug: 'thottam-fresh', env })?.source).toBe('domain-map');
      expect(resolveShop({ host: 'b.com', dbDomainSlug: 'Bad Slug', env })).toBeNull();
    });

    it('falls back to subdomain of ANGADI_BASE_DOMAIN', () => {
      const env = { ...base, ANGADI_BASE_DOMAIN: 'shops.example.com' };
      expect(resolveShop({ host: 'thottam-fresh.shops.example.com', env })).toEqual({
        slug: 'thottam-fresh',
        source: 'subdomain',
      });
    });

    it('does not treat a nested or look-alike subdomain as a shop', () => {
      const env = { ...base, ANGADI_BASE_DOMAIN: 'shops.example.com' };
      expect(resolveShop({ host: 'a.b.shops.example.com', env })).toBeNull();
      expect(resolveShop({ host: 'evilshops.example.com', env })).toBeNull();
    });

    it('honours ?shop= and cookie ONLY when override is enabled', () => {
      expect(resolveShop({ host: 'demo.app', queryShop: 'thottam-fresh', env: base })).toBeNull();
      const env = { ...base, ANGADI_ALLOW_SHOP_OVERRIDE: 'true' };
      expect(resolveShop({ host: 'demo.app', queryShop: 'thottam-fresh', env })?.source).toBe('override');
      expect(resolveShop({ host: 'demo.app', cookieShop: 'kaveri-silks', env })?.slug).toBe('kaveri-silks');
    });

    it('rejects malicious override values', () => {
      const env = { ...base, ANGADI_ALLOW_SHOP_OVERRIDE: 'true' };
      for (const bad of ['../etc/passwd', '<script>', 'a', 'UPPER', 'x'.repeat(60), "x' or 1=1"]) {
        expect(resolveShop({ host: 'demo.app', queryShop: bad, env })).toBeNull();
      }
    });

    it('a mapped domain cannot be overridden by ?shop=', () => {
      const env = { ...base, ANGADI_ALLOW_SHOP_OVERRIDE: 'true', ANGADI_DOMAIN_MAP: '{"kaveri.in":"kaveri-silks"}' };
      expect(resolveShop({ host: 'kaveri.in', queryShop: 'thottam-fresh', env })?.slug).toBe('kaveri-silks');
    });

    it('uses ANGADI_DEFAULT_SHOP_ID last, else null', () => {
      expect(resolveShop({ host: 'x.com', env: { ...base, ANGADI_DEFAULT_SHOP_ID: 'kaveri-silks' } })?.source).toBe('default');
      expect(resolveShop({ host: 'x.com', env: base })).toBeNull();
    });
  });
});

describe('parseDomainMap', () => {
  it('throws on invalid JSON or entries', () => {
    expect(() => parseDomainMap('not json')).toThrow();
    expect(() => parseDomainMap('[]')).toThrow();
    expect(() => parseDomainMap('{"ok.com":"Bad Slug"}')).toThrow();
  });

  it('returns {} for empty', () => {
    expect(parseDomainMap('')).toEqual({});
    expect(parseDomainMap(undefined)).toEqual({});
  });
});

describe('normalizeHost', () => {
  it('normalises and rejects garbage', () => {
    expect(normalizeHost('Shop.COM:8080')).toBe('shop.com');
    expect(normalizeHost('shop.com.')).toBe('shop.com');
    expect(normalizeHost('bad host/<x>')).toBe('');
    expect(normalizeHost(null)).toBe('');
  });
});
