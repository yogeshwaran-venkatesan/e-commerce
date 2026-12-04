import { Injectable, inject } from '@angular/core';
import { RUNTIME_CONFIG } from '../../../core/config/runtime-config';
import type { LocalizedText } from '../../../core/config/shop-config.model';
import { AdminContext, type ApiResult } from './admin-context';
import type { SavedColumnMap, SyncItem } from './spreadsheet';

/**
 * Stock units and the stock-sync page's data.
 *  • Loose products (stock_unit 'g' | 'ml') keep one stock pool in grams / ml; the editor shows
 *    kg / litres (up to 3 decimals) and stores whole grams / ml.
 *  • Stock sync: the stock-sync Edge Function (preview / apply a billing report, owner-only device
 *    keys) plus stock_sync_settings / stock_sync_runs / stock_sync_keys read directly (RLS).
 */

export type StockUnit = 'piece' | 'g' | 'ml';
export const STOCK_UNITS: readonly StockUnit[] = ['piece', 'g', 'ml'];
/** products.billing_code: 1–64 characters, no control characters (trimmed). */
// eslint-disable-next-line no-control-regex
export const BILLING_CODE_RE = /^[^\u0000-\u001f\u007f]{1,64}$/;
export const BARCODE_RE = /^[A-Za-z0-9-]{4,64}$/;
export const MAX_POOL = 100_000_000_000; // product_stock.quantity
export const MAX_RESERVE = 100_000_000; // product_stock.reserve / low_stock_threshold
export const MAX_PACK_SIZE = 1_000_000;
export const MAX_KEY_NAME = 60;
export const RUNS_SHOWN = 20;

/** "12.5" kg / L (up to 3 decimals, commas allowed) → 12500 g / ml; null if not valid or above max. */
export function kgToBase(input: string | null | undefined, max = MAX_POOL): number | null {
  const s = String(input ?? '').replace(/[,\s]/g, '');
  if (!/^(\d{1,9}(\.\d{0,3})?|\.\d{1,3})$/.test(s)) return null;
  const [whole, frac = ''] = s.split('.');
  const n = Number(whole || '0') * 1000 + Number((frac + '000').slice(0, 3));
  return n <= max ? n : null;
}

/** 12500 g → "12.5" (kg / L text for an input). */
export function baseToKg(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '';
  const whole = Math.trunc(n / 1000);
  const frac = String(Math.abs(n % 1000)).padStart(3, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : String(whole);
}

/** Pack size in g / ml: a whole number 1–1,000,000; null otherwise. */
export function parsePackSize(input: string | null | undefined): number | null {
  const s = String(input ?? '').trim();
  if (!/^[1-9]\d{0,6}$/.test(s)) return null;
  const n = Number(s);
  return n <= MAX_PACK_SIZE ? n : null;
}

/** Whole packs the website may sell: floor((pool − reserve) / pack); null without a valid pack. */
export function packsAvailable(pool: number | null, reserve: number | null, pack: number | null): number | null {
  if (pool === null || !pack || pack <= 0) return null;
  return Math.floor(Math.max(pool - (reserve ?? 0), 0) / pack);
}

export type AmountUnitKey = 'pcs' | 'kg' | 'g' | 'l' | 'ml';

/** A stock amount for display: pieces as a count; g / ml under 1000 as is, else kg / L. */
export function stockAmount(n: number, unit: StockUnit): { key: AmountUnitKey; value: number } {
  if (unit === 'piece') return { key: 'pcs', value: n };
  const big = Math.abs(n) >= 1000;
  if (unit === 'g') return big ? { key: 'kg', value: n / 1000 } : { key: 'g', value: n };
  return big ? { key: 'l', value: n / 1000 } : { key: 'ml', value: n };
}

/** Number text for the admin's language (Latin digits, Indian grouping, up to 3 decimals). */
export function formatQty(value: number, lang = 'en'): string {
  try {
    return new Intl.NumberFormat(`${lang}-IN`, { maximumFractionDigits: 3, numberingSystem: 'latn' }).format(value);
  } catch {
    return String(value);
  }
}

/** "2026-12-04T09:30" (datetime-local, the browser's time zone) for a Date. */
export function toLocalInput(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export const MAX_COUNT_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/** A "stock counted at" input → ISO time; 'future' / 'old' / 'invalid' when not allowed. */
export function countedAtIso(local: string, now = new Date()): { ok: true; iso: string } | { ok: false; error: 'invalid' | 'future' | 'old' } {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(local)) return { ok: false, error: 'invalid' };
  const t = new Date(local).getTime();
  if (Number.isNaN(t)) return { ok: false, error: 'invalid' };
  if (t > now.getTime() + 60_000) return { ok: false, error: 'future' };
  // A little margin so a time picked exactly 7 days ago is still accepted by the server.
  if (t < now.getTime() - MAX_COUNT_AGE_MS + 5 * 60_000) return { ok: false, error: 'old' };
  return { ok: true, iso: new Date(Math.min(t, now.getTime())).toISOString() };
}

// ── stock-sync types ───────────────────────────────────────────────────────────

export type SyncProblem = 'NOT_FOUND' | 'AMBIGUOUS' | 'MULTI_VARIANT' | 'BAD_UNIT' | 'NOT_WHOLE' | 'BAD_QUANTITY';

export interface SyncResultItem {
  productId: string;
  variantId: string | null;
  name: LocalizedText;
  sku: string | null;
  unit: StockUnit;
  codes: string[];
  current: number;
  counted: number;
  onlineSince: number;
  next: number;
}

export interface SyncResult {
  runId: string | null;
  summary: { rows: number; matched: number; changed: number; problems: number };
  items: SyncResultItem[];
  problems: { code: string; problem: SyncProblem }[];
}

export interface SyncRequest {
  items: SyncItem[];
  countedAt: string | null;
  subtractOnline: boolean;
  looseUnit: 'kg' | 'g';
}

export interface SyncSettings {
  subtractOnline: boolean;
  looseUnit: 'kg' | 'g';
  columnMap: SavedColumnMap | null;
}

export interface SyncRun {
  id: string;
  source: 'upload' | 'agent';
  createdAt: string;
  countedAt: string | null;
  rows: number;
  matched: number;
  changed: number;
  problems: number;
}

export interface SyncKey {
  id: string;
  name: string;
  keyPrefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

/** Codes with their own text in adminStock.errors; the rest use admin.errors. */
const STOCK_ERRORS = new Set(['INVALID_INPUT', 'TOO_LARGE', 'TOO_MANY_KEYS', 'SYNC_FAILED']);
export function stockErrorKey(code: string): string {
  return STOCK_ERRORS.has(code) ? `adminStock.errors.${code}` : `admin.errors.${code}`;
}

type Row = Record<string, unknown>;
const num = (v: unknown) => Number(v ?? 0) || 0;

@Injectable({ providedIn: 'root' })
export class AdminStockService {
  private readonly ctx = inject(AdminContext);
  private readonly runtime = inject(RUNTIME_CONFIG);

  /** The address the sync agent (public/sync-agent) posts to; '' when Supabase is not configured. */
  syncEndpoint(): string {
    const base = this.runtime.supabaseUrl.trim().replace(/\/+$/, '');
    return base ? `${base}/functions/v1/stock-sync` : '';
  }

  async settings(): Promise<ApiResult<SyncSettings>> {
    const { data, error } = await (await this.ctx.db())
      .from('stock_sync_settings')
      .select('subtract_online, loose_unit, column_map')
      .eq('shop_id', this.ctx.shopId())
      .maybeSingle();
    if (error) return { ok: false, error: AdminContext.errorCode(error) };
    const r = (data ?? {}) as Row;
    return {
      ok: true,
      data: {
        subtractOnline: r['subtract_online'] !== false,
        looseUnit: r['loose_unit'] === 'g' ? 'g' : 'kg',
        columnMap: r['column_map'] && typeof r['column_map'] === 'object' ? (r['column_map'] as SavedColumnMap) : null,
      },
    };
  }

  async saveSettings(s: SyncSettings): Promise<ApiResult<null>> {
    const { error } = await (await this.ctx.db())
      .from('stock_sync_settings')
      .upsert({ shop_id: this.ctx.shopId(), subtract_online: s.subtractOnline, loose_unit: s.looseUnit, column_map: s.columnMap }, { onConflict: 'shop_id' });
    return error ? { ok: false, error: AdminContext.errorCode(error) } : { ok: true, data: null };
  }

  async runs(): Promise<ApiResult<SyncRun[]>> {
    const { data, error } = await (await this.ctx.db())
      .from('stock_sync_runs')
      .select('id, source, created_at, counted_at, rows_total, matched, changed, problems')
      .eq('shop_id', this.ctx.shopId())
      .order('created_at', { ascending: false })
      .limit(RUNS_SHOWN);
    if (error) return { ok: false, error: AdminContext.errorCode(error) };
    return {
      ok: true,
      data: (data as Row[]).map((r) => ({
        id: String(r['id']),
        source: r['source'] === 'agent' ? 'agent' : 'upload',
        createdAt: String(r['created_at']),
        countedAt: (r['counted_at'] as string | null) ?? null,
        rows: num(r['rows_total']),
        matched: num(r['matched']),
        changed: num(r['changed']),
        problems: num(r['problems']),
      })),
    };
  }

  /** Owner only (RLS returns nothing to staff). */
  async keys(): Promise<ApiResult<SyncKey[]>> {
    const { data, error } = await (await this.ctx.db())
      .from('stock_sync_keys')
      .select('id, name, key_prefix, created_at, last_used_at, revoked_at')
      .eq('shop_id', this.ctx.shopId())
      .order('created_at', { ascending: false });
    if (error) return { ok: false, error: AdminContext.errorCode(error) };
    return {
      ok: true,
      data: (data as Row[]).map((r) => ({
        id: String(r['id']),
        name: String(r['name'] ?? ''),
        keyPrefix: String(r['key_prefix'] ?? ''),
        createdAt: String(r['created_at']),
        lastUsedAt: (r['last_used_at'] as string | null) ?? null,
        revokedAt: (r['revoked_at'] as string | null) ?? null,
      })),
    };
  }

  async run(action: 'preview' | 'apply', req: SyncRequest): Promise<ApiResult<SyncResult>> {
    const r = await this.ctx.invoke<{ result: SyncResult }>('stock-sync', { action, shopId: this.ctx.shopId(), ...req });
    if (!r.ok) return r;
    const res = r.data?.result;
    if (!res || !Array.isArray(res.items) || !Array.isArray(res.problems) || !res.summary) return { ok: false, error: 'UNKNOWN' };
    return { ok: true, data: res };
  }

  async createKey(name: string): Promise<ApiResult<{ key: string; id: string; keyPrefix: string }>> {
    return this.ctx.invoke('stock-sync', { action: 'createKey', shopId: this.ctx.shopId(), name });
  }

  async revokeKey(id: string): Promise<ApiResult<{ ok: true }>> {
    return this.ctx.invoke('stock-sync', { action: 'revokeKey', shopId: this.ctx.shopId(), id });
  }
}
