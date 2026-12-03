/**
 * Phone normalisation to E.164 ("+919876543210").
 * DEPENDENCY-FREE on purpose: imported by Edge Functions (Deno) AND the Angular app,
 * so client and server always agree on what a valid number is.
 *
 * Accepts (India default):
 *   9876543210, 098765 43210, 91 98765 43210, +91-98765-43210  → +919876543210
 *   +44 7700 900123 (any international number with a leading +)  → +447700900123
 */
export function normalizePhone(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 30) return null;
  if (!/^[+0-9 ()\-.]+$/.test(trimmed)) return null;

  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');

  if (hasPlus) {
    // International E.164: country code 1–3 digits, total 8–15 digits, no leading 0.
    if (!/^[1-9][0-9]{7,14}$/.test(digits)) return null;
    if (digits.startsWith('91')) return isIndianMobile(digits.slice(2)) ? `+${digits}` : null;
    return `+${digits}`;
  }

  // No "+": treat as Indian.
  if (digits.length === 10 && isIndianMobile(digits)) return `+91${digits}`;
  if (digits.length === 11 && digits.startsWith('0') && isIndianMobile(digits.slice(1))) return `+91${digits.slice(1)}`;
  if (digits.length === 12 && digits.startsWith('91') && isIndianMobile(digits.slice(2))) return `+${digits}`;
  return null;
}

/** Indian mobile numbers are 10 digits starting with 6–9. */
function isIndianMobile(tenDigits: string): boolean {
  return /^[6-9][0-9]{9}$/.test(tenDigits);
}

/** "+919876543210" → "+91 ••••• •3210" for logs and UI confirmations. */
export function maskPhone(e164: string): string {
  return e164.length > 6 ? `${e164.slice(0, 3)} ••••• •${e164.slice(-4)}` : '••••';
}
