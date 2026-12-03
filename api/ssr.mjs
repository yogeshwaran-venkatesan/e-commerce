/**
 * Vercel serverless entry: every request that is not a static file (see vercel.json
 * rewrites) is handled by the Angular SSR Express app built into dist/angadi/server.
 * The app picks the shop per request (domain / ?shop= in demo mode), so this one
 * function serves every shop. No secrets here: env vars come from Vercel settings.
 */
let handler;

export default async function ssr(req, res) {
  handler ??= (await import('../dist/angadi/server/server.mjs')).reqHandler;
  return handler(req, res);
}
