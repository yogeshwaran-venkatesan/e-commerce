/** WhatsApp / share link builders (pure, unit-tested). */

/** Digits only; a WhatsApp number needs its country code (8–15 digits). Anything else → null. */
export function cleanWhatsappNumber(raw: string | null | undefined): string | null {
  const digits = (raw ?? '').replace(/\D/g, '');
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

/** Click-to-chat link to the shop's number with a pre-filled message, or null without a valid number. */
export function whatsappChatLink(number: string | null | undefined, text: string): string | null {
  const n = cleanWhatsappNumber(number);
  if (!n) return null;
  return `https://wa.me/${n}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

/** "Share to anyone" WhatsApp link (the shopper picks the contact). */
export function whatsappShareLink(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** Absolute https URL for a same-site path; null for anything that is not a plain path. */
export function absoluteUrl(origin: string, path: string): string | null {
  if (!/^https?:\/\/[^/\s]+$/.test(origin) || !path.startsWith('/') || path.startsWith('//')) return null;
  return origin + path;
}
