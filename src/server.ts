/**
 * Angadi SSR server (Express). Portable: runs as a long-lived Node server
 * (Render, VPS, Docker: `npm run serve:ssr`) or as a serverless handler
 * (Vercel and others use the exported `reqHandler`).
 *
 * Per request it:
 *   1. resolves the shop (env / domain map / subdomain — see shop-resolver.ts)
 *   2. builds the PUBLIC runtime config (no secrets!)
 *   3. passes it to Angular through the request context
 * All configuration comes from environment variables (see .env.example).
 */
import { AngularNodeAppEngine, createNodeRequestHandler, isMainModule, writeResponseToNodeResponse } from '@angular/ssr/node';
import express from 'express';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { RuntimeConfig } from './app/core/config/runtime-config';
import { getTenancyMode, isValidShopSlug, normalizeHost, resolveShop, type ShopResolverEnv } from './app/core/config/shop-resolver';
import { lookupShopByDomain } from './app/core/config/supabase-rest';

// Local development convenience: load .env if present (hosts inject env vars natively).
if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

const env = process.env as ShopResolverEnv & Record<string, string | undefined>;
const tenancyMode = getTenancyMode(env); // throws at boot on a bad value — fail fast
const allowOverride = env.ANGADI_ALLOW_SHOP_OVERRIDE === 'true';
const SHOP_COOKIE = 'angadi_shop';
const supabaseUrl = env['SUPABASE_URL'] ?? '';
const supabaseAnonKey = env['SUPABASE_ANON_KEY'] ?? '';
/** Floating layout switcher for the sales showcase. Never enable on a real shop's deployment. */
const demoSwitcher = env['ANGADI_DEMO_SWITCHER'] === 'true';

const configSource = (env['ANGADI_CONFIG_SOURCE'] ?? 'file').trim().toLowerCase();
if (configSource !== 'file' && configSource !== 'database') {
  throw new Error(`ANGADI_CONFIG_SOURCE must be "file" or "database" (got "${configSource}")`);
}
if (configSource === 'database' && (!supabaseUrl || !supabaseAnonKey)) {
  throw new Error('ANGADI_CONFIG_SOURCE=database requires SUPABASE_URL and SUPABASE_ANON_KEY');
}

/** Hostnames Angular SSR may serve (host-header injection protection). Comma-separated; "*.example.com" allowed. */
const allowedHosts = (env['ANGADI_ALLOWED_HOSTS'] ?? '')
  .split(',')
  .map((h) => h.trim())
  .filter(Boolean);

const browserDistFolder = join(import.meta.dirname, '../browser');
const app = express();
app.disable('x-powered-by');
const angularApp = new AngularNodeAppEngine({ allowedHosts });

/** Baseline security headers for every response. CSP is added in Batch 5 once Razorpay origins are final. */
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

app.use(express.static(browserDistFolder, { maxAge: '1y', index: false, redirect: false }));

function readCookie(header: string | undefined, name: string): string | null {
  const match = header?.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return match ? decodeURIComponent(match[1]) : null;
}

app.use(async (req, res, next) => {
  const queryShop = typeof req.query['shop'] === 'string' ? req.query['shop'] : null;
  let resolved;
  try {
    // Shared + database mode: a shop's own domain can be registered in shop_domains (no redeploy).
    const dbDomainSlug =
      tenancyMode === 'shared' && configSource === 'database'
        ? await lookupShopByDomain(supabaseUrl, supabaseAnonKey, normalizeHost(req.headers.host))
        : null;
    resolved = resolveShop({
      host: req.headers.host,
      queryShop,
      cookieShop: readCookie(req.headers.cookie, SHOP_COOKIE),
      dbDomainSlug,
      env,
    });
  } catch (err) {
    next(err);
    return;
  }

  // Demo/shared-mode convenience: remember ?shop=<slug> so navigation stays on that shop.
  if (allowOverride && isValidShopSlug(queryShop) && resolved?.slug === queryShop) {
    res.cookie(SHOP_COOKIE, queryShop, { path: '/', sameSite: 'lax', httpOnly: true, secure: req.secure, maxAge: 30 * 86_400_000 });
  }

  const runtimeConfig: RuntimeConfig = {
    shopSlug: resolved?.slug ?? null,
    tenancyMode,
    configSource,
    supabaseUrl,
    supabaseAnonKey,
    demoSwitcher,
  };

  angularApp
    .handle(req, { runtimeConfig })
    .then((response) => (response ? writeResponseToNodeResponse(response, res) : next()))
    .catch(next);
});

if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = process.env['PORT'] || 4000;
  app.listen(port, (error) => {
    if (error) throw error;
    console.log(`Angadi SSR listening on http://localhost:${port} (tenancy: ${tenancyMode})`);
  });
}

/** Request handler used by the Angular CLI dev-server, the build, and serverless hosts (Vercel). */
export const reqHandler = createNodeRequestHandler(app);
