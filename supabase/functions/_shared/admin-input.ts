/** Request parsing for the admin Edge Functions (pure; unit-tested). */
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

export type StaffInput =
  | { action: 'list'; shopId: string }
  | { action: 'add'; shopId: string; email: string }
  | { action: 'remove'; shopId: string; userId: string };

export function parseStaffInput(raw: unknown): StaffInput | null {
  if (!isObj(raw) || typeof raw['shopId'] !== 'string' || !UUID.test(raw['shopId'])) return null;
  const shopId = raw['shopId'];
  switch (raw['action']) {
    case 'list':
      return { action: 'list', shopId };
    case 'add': {
      const email = typeof raw['email'] === 'string' ? raw['email'].trim().toLowerCase() : '';
      return EMAIL.test(email) && email.length <= 254 ? { action: 'add', shopId, email } : null;
    }
    case 'remove':
      return typeof raw['userId'] === 'string' && UUID.test(raw['userId']) ? { action: 'remove', shopId, userId: raw['userId'] } : null;
    default:
      return null;
  }
}

export function parseRefundInput(raw: unknown): { orderId: string; note: string | null } | null {
  if (!isObj(raw) || typeof raw['orderId'] !== 'string' || !UUID.test(raw['orderId'])) return null;
  const note = raw['note'];
  if (note !== undefined && note !== null && (typeof note !== 'string' || note.length > 500)) return null;
  return { orderId: raw['orderId'], note: typeof note === 'string' && note.trim() ? note.trim() : null };
}

export function parseSettingsInput(raw: unknown): { shopId: string; settings: Obj } | null {
  if (!isObj(raw) || typeof raw['shopId'] !== 'string' || !UUID.test(raw['shopId']) || !isObj(raw['settings'])) return null;
  return { shopId: raw['shopId'], settings: raw['settings'] };
}

/** Tracking sent with "shipped": { courier, number, url? } — all optional, validated again by the DB. */
export function parseTracking(raw: unknown): { courier: string | null; number: string | null; url: string | null } | null | 'invalid' {
  if (raw === undefined || raw === null) return null;
  if (!isObj(raw)) return 'invalid';
  const str = (k: string, max: number): string | null | undefined => {
    const v = raw[k];
    if (v === undefined || v === null || v === '') return null;
    return typeof v === 'string' && v.trim().length <= max ? v.trim() || null : undefined;
  };
  const courier = str('courier', 60);
  const number = str('number', 60);
  const url = str('url', 500);
  if (courier === undefined || number === undefined || url === undefined) return 'invalid';
  if (url && !/^https:\/\/[^\s"'<>]+$/.test(url)) return 'invalid';
  return { courier, number, url };
}
