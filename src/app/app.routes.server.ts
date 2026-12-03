import { RenderMode, ServerRoute } from '@angular/ssr';

/**
 * Every route is rendered per request (never prerendered): the same build
 * serves many shops, and which shop it is depends on the request host.
 */
export const serverRoutes: ServerRoute[] = [
  {
    path: '**',
    renderMode: RenderMode.Server,
  },
];
