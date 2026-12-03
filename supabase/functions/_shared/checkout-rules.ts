/**
 * Pure checkout rules, DEPENDENCY-FREE: imported by the Angular CheckoutStore (via
 * src/app/core/stores/checkout-rules.ts) AND the create-order Edge Function, so the
 * browser and the server agree on pincode serviceability, delivery slots (Indian
 * Standard Time) and address checks. The server's verdict is the one that counts.
 */

export type PincodeStatus = 'empty' | 'invalid' | 'serviceable' | 'not_serviceable';

/** Indian PIN code: 6 digits, first digit 1–9. */
export const PINCODE_PATTERN = /^[1-9][0-9]{5}$/;

/** `serviceable` = shop config list of full pincodes or prefixes; null = delivers everywhere. */
export function checkPincode(input: string | null | undefined, serviceable: readonly string[] | null): PincodeStatus {
  const pin = (input ?? '').replace(/\s+/g, '');
  if (!pin) return 'empty';
  if (!PINCODE_PATTERN.test(pin)) return 'invalid';
  if (!serviceable) return 'serviceable';
  return serviceable.some((prefix) => pin.startsWith(prefix)) ? 'serviceable' : 'not_serviceable';
}

export interface DeliveryWindow {
  /** 24h "HH:MM" in IST */
  start: string;
  end: string;
}

export interface DeliverySlot {
  /** Stable id, e.g. "2026-12-04T09:00" */
  id: string;
  /** IST calendar date "YYYY-MM-DD" */
  date: string;
  /** 0 = today, 1 = tomorrow, … (for "Today"/"Tomorrow" labels) */
  dayOffset: number;
  window: DeliveryWindow;
}

export const DEFAULT_DELIVERY_WINDOWS: readonly DeliveryWindow[] = [
  { start: '09:00', end: '12:00' },
  { start: '12:00', end: '15:00' },
  { start: '15:00', end: '18:00' },
  { start: '18:00', end: '21:00' },
];

const IST_OFFSET_MS = 330 * 60_000;
const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Upcoming delivery slots in Indian Standard Time, independent of the server's or
 * browser's own time zone (so SSR and hydration agree). A window is offered only if
 * it starts at least `leadMinutes` from now.
 */
export function buildDeliverySlots(
  now: Date,
  days = 3,
  windows: readonly DeliveryWindow[] = DEFAULT_DELIVERY_WINDOWS,
  leadMinutes = 60,
): DeliverySlot[] {
  const istNow = now.getTime() + IST_OFFSET_MS; // IST wall-clock expressed as UTC fields
  const startOfToday = Math.floor(istNow / 86_400_000) * 86_400_000;
  const slots: DeliverySlot[] = [];
  for (let d = 0; d < days; d++) {
    const dayStart = startOfToday + d * 86_400_000;
    const day = new Date(dayStart);
    const date = `${day.getUTCFullYear()}-${pad(day.getUTCMonth() + 1)}-${pad(day.getUTCDate())}`;
    for (const w of windows) {
      const [h, m] = w.start.split(':').map(Number);
      const windowStart = dayStart + (h * 60 + m) * 60_000;
      if (windowStart - istNow < leadMinutes * 60_000) continue;
      slots.push({ id: `${date}T${w.start}`, date, dayOffset: d, window: w });
    }
  }
  return slots;
}

export interface CheckoutAddress {
  fullName: string;
  phone: string;
  line1: string;
  line2: string;
  landmark: string;
  city: string;
  state: string;
  pincode: string;
}

export const EMPTY_ADDRESS: CheckoutAddress = {
  fullName: '',
  phone: '',
  line1: '',
  line2: '',
  landmark: '',
  city: '',
  state: '',
  pincode: '',
};

export type AddressError = 'required' | 'invalid' | 'not_serviceable';

/** Field → error code (i18n: storefront.checkout.errors.<code>). Empty object = valid. */
export function validateAddress(
  a: CheckoutAddress,
  serviceable: readonly string[] | null,
): Partial<Record<keyof CheckoutAddress, AddressError>> {
  const errors: Partial<Record<keyof CheckoutAddress, AddressError>> = {};
  for (const key of ['fullName', 'phone', 'line1', 'city', 'state', 'pincode'] as const) {
    if (!a[key].trim()) errors[key] = 'required';
  }
  if (a.phone.trim() && !/^(\+91[\s-]?)?[6-9][0-9]{4}[\s-]?[0-9]{5}$/.test(a.phone.trim())) errors.phone = 'invalid';
  if (a.fullName.trim().length > 100) errors.fullName = 'invalid';
  const pin = checkPincode(a.pincode, serviceable);
  if (pin === 'invalid') errors.pincode = 'invalid';
  if (pin === 'not_serviceable') errors.pincode = 'not_serviceable';
  return errors;
}
