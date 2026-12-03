import type { ImageLoaderConfig } from '@angular/common';

/**
 * NgOptimizedImage loader for Angadi (provided as IMAGE_LOADER in app.config.ts).
 *
 *  • images.unsplash.com → Unsplash's imgix CDN resizes on the fly: we set `w`
 *    (from the srcset width NgOptimizedImage asks for), `q` and auto WebP/AVIF.
 *  • Supabase Storage / same-origin paths / other https URLs → returned as-is
 *    (Supabase image transformations can be added here later without touching skins).
 *
 * Only "/path" and "https://" sources are accepted; anything else becomes an empty
 * string (defence in depth — the DB already constrains image URLs).
 */
export function angadiImageLoader(config: ImageLoaderConfig): string {
  const src = config.src;
  if (src.startsWith('https://images.unsplash.com/')) {
    const url = new URL(src);
    url.searchParams.set('auto', 'format');
    if (!url.searchParams.has('fit')) url.searchParams.set('fit', 'crop');
    url.searchParams.set('w', String(config.width ?? 800));
    url.searchParams.set('q', String(config.loaderParams?.['quality'] ?? 75));
    return url.toString();
  }
  if (src.startsWith('/') && !src.startsWith('//')) return src;
  if (src.startsWith('https://')) return src;
  return '';
}
