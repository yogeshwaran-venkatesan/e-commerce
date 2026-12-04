/**
 * Input checks and key helpers for the stock-sync Edge Function (pure — tested by vitest).
 * The database function apply_stock_counts does the matching and the writes.
 */

export const MAX_SYNC_ITEMS = 5000;
export const MAX_SYNC_BODY_BYTES = 1_000_000;
export const MAX_ACTIVE_KEYS = 10;
/** How far back a "stock counted at" time may be. */
export const MAX_COUNT_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** angsync_ + 43 base64url characters (32 random bytes). */
export const SYNC_KEY_RE = /^angsync_[A-Za-z0-9_-]{43}$/;
export const SYNC_UNITS = ['pcs', 'kg', 'g', 'l', 'ml'] as const;
export type SyncUnit = (typeof SYNC_UNITS)[number];

export interface SyncItem {
  code: string;
  quantity: number;
  unit?: SyncUnit;
}

export interface SyncCounts {
  items: SyncItem[];
  countedAt: string | null;
  looseUnit: 'kg' | 'g' | null;
  /** null = use the shop's saved setting. */
  subtractOnline: boolean | null;
}

export type ParsedUserInput =
  | ({ action: 'preview' | 'apply'; shopId: string } & SyncCounts)
  | { action: 'createKey'; shopId: string; name: string }
  | { action: 'revokeKey'; shopId: string; id: string };

export type ParsedAgentInput = SyncCounts & { dryRun: boolean };

export type Parsed<T> = { ok: true; value: T } | { ok: false; issues: string[] };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
// deno-lint-ignore no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;

function parseItems(raw: unknown, issues: string[]): SyncItem[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    issues.push('items: 1 or more rows required');
    return [];
  }
  if (raw.length > MAX_SYNC_ITEMS) {
    issues.push(`items: at most ${MAX_SYNC_ITEMS} rows`);
    return [];
  }
  const out: SyncItem[] = [];
  raw.forEach((it, i) => {
    if (!isObj(it)) return void issues.push(`items[${i}]: not an object`);
    const code = typeof it['code'] === 'string' ? it['code'].trim() : typeof it['code'] === 'number' ? String(it['code']) : '';
    if (!code || code.length > 64 || CONTROL.test(code)) return void issues.push(`items[${i}].code`);
    const q = it['quantity'];
    if (typeof q !== 'number' || !Number.isFinite(q) || Math.abs(q) >= 1e9) return void issues.push(`items[${i}].quantity`);
    const u = it['unit'];
    if (u !== undefined && u !== null && u !== '') {
      const unit = typeof u === 'string' ? u.trim().toLowerCase() : '';
      if (!(SYNC_UNITS as readonly string[]).includes(unit)) return void issues.push(`items[${i}].unit`);
      out.push({ code, quantity: q, unit: unit as SyncUnit });
    } else {
      out.push({ code, quantity: q });
    }
  });
  return out;
}

function parseCountedAt(raw: unknown, now: Date, issues: string[]): string | null {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'string' || raw.length > 40) {
    issues.push('countedAt');
    return null;
  }
  const t = Date.parse(raw);
  if (Number.isNaN(t)) {
    issues.push('countedAt');
    return null;
  }
  // A little clock skew is fine; the future is not, and nor is a stale count.
  if (t > now.getTime() + 5 * 60 * 1000 || t < now.getTime() - MAX_COUNT_AGE_MS) {
    issues.push('countedAt: must be within the last 7 days');
    return null;
  }
  return new Date(Math.min(t, now.getTime())).toISOString();
}

function parseCounts(b: Record<string, unknown>, now: Date, issues: string[]): SyncCounts {
  const items = parseItems(b['items'], issues);
  const countedAt = parseCountedAt(b['countedAt'], now, issues);
  const lu = b['looseUnit'];
  let looseUnit: 'kg' | 'g' | null = null;
  if (lu === 'kg' || lu === 'g') looseUnit = lu;
  else if (lu !== undefined && lu !== null) issues.push('looseUnit');
  const so = b['subtractOnline'];
  let subtractOnline: boolean | null = null;
  if (typeof so === 'boolean') subtractOnline = so;
  else if (so !== undefined && so !== null) issues.push('subtractOnline');
  return { items, countedAt, looseUnit, subtractOnline };
}

/** Body from the admin panel (signed-in shop admin). */
export function parseUserInput(body: unknown, now: Date): Parsed<ParsedUserInput> {
  if (!isObj(body)) return { ok: false, issues: ['body'] };
  const shopId = body['shopId'];
  if (typeof shopId !== 'string' || !UUID.test(shopId)) return { ok: false, issues: ['shopId'] };
  const action = body['action'];
  const issues: string[] = [];
  if (action === 'preview' || action === 'apply') {
    const counts = parseCounts(body, now, issues);
    return issues.length ? { ok: false, issues: issues.slice(0, 50) } : { ok: true, value: { action, shopId, ...counts } };
  }
  if (action === 'createKey') {
    const name = typeof body['name'] === 'string' ? body['name'].trim() : '';
    if (!name || name.length > 60 || CONTROL.test(name)) return { ok: false, issues: ['name'] };
    return { ok: true, value: { action, shopId, name } };
  }
  if (action === 'revokeKey') {
    const id = body['id'];
    if (typeof id !== 'string' || !UUID.test(id)) return { ok: false, issues: ['id'] };
    return { ok: true, value: { action, shopId, id } };
  }
  return { ok: false, issues: ['action'] };
}

/** Body from a sync agent / billing integration (device key). */
export function parseAgentInput(body: unknown, now: Date): Parsed<ParsedAgentInput> {
  if (!isObj(body)) return { ok: false, issues: ['body'] };
  const issues: string[] = [];
  const counts = parseCounts(body, now, issues);
  const dr = body['dryRun'];
  if (dr !== undefined && typeof dr !== 'boolean') issues.push('dryRun');
  return issues.length ? { ok: false, issues: issues.slice(0, 50) } : { ok: true, value: { ...counts, dryRun: dr === true } };
}

/** A new device key: shown to the owner once; only its SHA-256 is stored. */
export function generateSyncKey(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const bytes = random(32);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return 'angsync_' + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function hashSyncKey(key: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** What the owner sees in the key list to tell keys apart. */
export const keyPrefix = (key: string) => key.slice(0, 12);
