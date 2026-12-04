import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApiResult } from './admin-context';

/**
 * Admin photo uploads (product photos, banners) — browser only.
 *  1. The file's first bytes must be a real JPEG / PNG / WebP / AVIF (not just the name or type).
 *  2. It is decoded and RE-ENCODED in the browser: resized to at most `maxEdge` px and saved as
 *     WebP (JPEG where WebP encoding is unavailable). Re-encoding drops hidden data such as the
 *     phone's GPS location (EXIF) and anything smuggled after the image data.
 *  3. Uploaded to Storage `shop-media/<shop id>/<products|banners>/<random>.webp`. Storage rules
 *     (RLS) allow only this shop's admins (banners: owner), 5 MB, images only, and a file quota.
 */
export const MAX_INPUT_BYTES = 20 * 1024 * 1024;
const BUCKET = 'shop-media';

export type MediaFolder = 'products' | 'banners';

/** Sniffs the real format from the first bytes; null if it is not an image we accept. */
export function sniffImageType(head: Uint8Array): 'jpeg' | 'png' | 'webp' | 'avif' | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...head.slice(from, to));
  if (head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'jpeg';
  if (head.length >= 8 && head[0] === 0x89 && ascii(1, 4) === 'PNG' && head[4] === 0x0d && head[5] === 0x0a) return 'png';
  if (head.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  if (head.length >= 12 && ascii(4, 8) === 'ftyp' && ['avif', 'avis'].includes(ascii(8, 12))) return 'avif';
  return null;
}

/** Target size keeping the aspect ratio, never upscaling. */
export function fitWithin(width: number, height: number, maxEdge: number): { width: number; height: number } {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export async function prepareImage(file: File, maxEdge = 1600): Promise<ApiResult<Blob>> {
  if (file.size > MAX_INPUT_BYTES) return { ok: false, error: 'TOO_LARGE' };
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (!sniffImageType(head)) return { ok: false, error: 'NOT_AN_IMAGE' };
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return { ok: false, error: 'NOT_AN_IMAGE' };
  }
  const size = fitWithin(bitmap.width, bitmap.height, maxEdge);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { ok: false, error: 'NOT_AN_IMAGE' };
  ctx.drawImage(bitmap, 0, 0, size.width, size.height);
  bitmap.close();
  const toBlob = (type: string, quality: number) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, quality));
  let blob = await toBlob('image/webp', 0.82);
  if (!blob || blob.type !== 'image/webp') blob = await toBlob('image/jpeg', 0.85);
  if (!blob) return { ok: false, error: 'NOT_AN_IMAGE' };
  if (blob.size > 5 * 1024 * 1024) return { ok: false, error: 'TOO_LARGE' };
  return { ok: true, data: blob };
}

/** Uploads a prepared image; returns its public URL. */
export async function uploadShopImage(db: SupabaseClient, shopId: string, folder: MediaFolder, blob: Blob): Promise<ApiResult<string>> {
  const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
  const path = `${shopId}/${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await db.storage.from(BUCKET).upload(path, blob, { contentType: blob.type, cacheControl: '31536000', upsert: false });
  if (error) {
    // RLS refuses an insert when the shop's file quota is used up (or the user may not upload here).
    return { ok: false, error: /row-level|security|403|Unauthorized/i.test(error.message) ? 'STORAGE_FULL' : 'UPLOAD_FAILED' };
  }
  return { ok: true, data: db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl };
}

/** The Storage path of one of this shop's uploaded files, or null for any other URL. */
export function shopMediaPath(url: string, shopId: string): string | null {
  const marker = `/storage/v1/object/public/${BUCKET}/`;
  const i = url.indexOf(marker);
  if (i < 0) return null;
  const path = decodeURIComponent(url.slice(i + marker.length).split('?')[0]);
  return /^[0-9a-f-]{36}\/(products|banners)\/[A-Za-z0-9._-]{1,120}$/.test(path) && path.startsWith(`${shopId}/`) ? path : null;
}

/** Deletes files of this shop that are no longer used (other URLs are ignored). Best effort. */
export async function removeShopImages(db: SupabaseClient, shopId: string, urls: string[]): Promise<void> {
  const paths = urls.map((u) => shopMediaPath(u, shopId)).filter((p): p is string => !!p);
  if (paths.length) await db.storage.from(BUCKET).remove(paths).catch(() => undefined);
}
