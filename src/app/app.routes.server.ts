import { RenderMode, ServerRoute } from '@angular/ssr';

/**
 * Rendering per route:
 *  • account/**, checkout/**, admin/** — CLIENT only: they depend on the shopper's
 *    session, which lives in the browser (and they need no SEO).
 *  • everything else — SERVER-rendered per request (never prerendered): the same
 *    build serves many shops, and which shop depends on the request host.
 */
export const serverRoutes: ServerRoute[] = [
  { path: 'account/**', renderMode: RenderMode.Client },
  { path: 'checkout/**', renderMode: RenderMode.Client },
  { path: 'admin/**', renderMode: RenderMode.Client },
  { path: '**', renderMode: RenderMode.Server },
];
