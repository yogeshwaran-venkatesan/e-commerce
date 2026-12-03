import { RenderMode, ServerRoute } from '@angular/ssr';

/**
 * Every route is SERVER-rendered per request (never prerendered): the same build serves
 * many shops, and which shop depends on the request host — a client-only route would get
 * no per-request RuntimeConfig and show "Shop not found".
 * Pages that depend on the shopper's session (account, checkout, admin, wishlist) render
 * their shell + skeleton on the server; the guards let them through there and re-check
 * in the browser, where the session lives. They set robots "noindex".
 */
export const serverRoutes: ServerRoute[] = [{ path: '**', renderMode: RenderMode.Server }];
