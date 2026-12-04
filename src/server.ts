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
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RuntimeConfig } from './app/core/config/runtime-config';
import { getTenancyMode, isValidShopSlug, normalizeHost, resolveShop, type ShopResolverEnv } from './app/core/config/shop-resolver';
import { lookupShopByDomain } from './app/core/config/supabase-rest';
import { baselineHeaders, buildCsp, inlineScriptHashes, newNonce } from './security-headers';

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
// Platform operator contact for "upgrade your plan" in the admin panel (public; optional).
const platformContact = {
  whatsapp: /^[1-9][0-9]{7,14}$/.test(env['ANGADI_PLATFORM_WHATSAPP'] ?? '') ? env['ANGADI_PLATFORM_WHATSAPP']! : '',
  email: /^[^\s@<>"]{1,64}@[^\s@<>"]{1,190}$/.test(env['ANGADI_PLATFORM_EMAIL'] ?? '') ? env['ANGADI_PLATFORM_EMAIL']! : '',
};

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
// Behind one proxy hop (Vercel, Render, nginx): trust X-Forwarded-Proto so req.secure is true
// over HTTPS — needed for Secure cookies and HSTS.
app.set('trust proxy', 1);
const angularApp = new AngularNodeAppEngine({ allowedHosts });

/**
 * Inline scripts baked into the built template (Angular's event-dispatch contract) are allowed
 * by hash. If the template can't be read (dev server), the CSP is sent as Report-Only so local
 * development is never blocked; production builds always enforce it.
 */
const templatePath = join(import.meta.dirname, 'index.server.html');
const templateScriptHashes = existsSync(templatePath) ? inlineScriptHashes(readFileSync(templatePath, 'utf8')) : null;
const cspHeader = templateScriptHashes ? 'Content-Security-Policy' : 'Content-Security-Policy-Report-Only';

/** Baseline security headers for every response (static files included). */
app.use((req, res, next) => {
  for (const [k, v] of Object.entries(baselineHeaders(req.secure))) res.setHeader(k, v);
  next();
});

app.use(express.static(browserDistFolder, { maxAge: '1y', index: false, redirect: false }));

function readCookie(header: string | undefined, name: string): string | null {
  const match = header?.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null; // malformed cookie → ignore it
  }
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
    platformContact,
  };

  // Fresh nonce per page: Angular puts it on its inline bootstrap script (CSP_NONCE).
  const cspNonce = newNonce();
  res.setHeader(
    cspHeader,
    buildCsp({ nonce: cspNonce, scriptHashes: templateScriptHashes ?? [], supabaseUrl, https: req.secure }),
  );

  angularApp
    .handle(req, { runtimeConfig, cspNonce })
    .then((response) => (response ? writeResponseToNodeResponse(response, res) : next()))
    .catch(next);
});

/** Last resort: log the details on the server, show the visitor nothing internal (no stack traces). */
app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('SSR request failed:', err instanceof Error ? err.message : err);
  if (res.headersSent) {
    next(err);
    return;
  }
  res.status(500).type('text/plain').send('Something went wrong. Please try again.');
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
