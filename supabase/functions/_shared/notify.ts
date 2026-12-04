/**
 * Order notifications — email (Resend) and WhatsApp (Meta Cloud API templates).
 * Pure builders + a dispatcher with injected senders, so it is unit-tested in Node.
 *
 * Events and audiences:
 *  • order_placed   → customer (email if given, WhatsApp to the delivery phone)
 *                   → owner    (shop contact email + WhatsApp)
 *    COD: when the order is created. Online: when the payment is confirmed.
 *  • status_changed → customer (packing / shipped / delivered / cancelled)
 *  • customer_cancelled → customer (cancelled) + owner (the customer cancelled — stop packing)
 *  • return_requested   → owner
 *  • return_updated     → customer (approved / rejected / received / refunded)
 *  • back_in_stock      → customer (see renderBackInStock; no order)
 * Text added after 2026-12-04 is English in every language until the translation pass
 * (T falls back to English per key).
 *
 * Every message is written to the `notifications` outbox first, then sent; the row
 * records sent / failed / skipped. A missing provider never blocks an order:
 *  • email    needs Edge Function secrets RESEND_API_KEY + NOTIFY_FROM_EMAIL, else "skipped".
 *  • WhatsApp needs shop_secrets.whatsapp with `orderTemplates` (approved Meta templates),
 *             or provider "log" (demo: message written to the function log).
 */

export type Lang = 'en' | 'ta' | 'ml';
export type NotifyEvent = 'order_placed' | 'status_changed' | 'customer_cancelled' | 'return_requested' | 'return_updated';
export type Channel = 'email' | 'whatsapp';
export type Audience = 'customer' | 'owner';

export interface NotifyOrder {
  id: string;
  orderNumber: string;
  status: string;
  paymentMethod: 'cod' | 'razorpay';
  total: number;
  contact: { name: string; phone: string | null; email: string | null; language: Lang };
  items: { name: string; quantity: number; lineTotal: number }[];
  address: string;
}

export interface NotifyShop {
  slug: string;
  name: string;
  /** Owner contact from the shop config. */
  email: string | null;
  /** Digits only, e.g. 919000000012. */
  whatsapp: string | null;
  defaultLanguage: Lang;
}

export interface OutboxRow {
  channel: Channel;
  audience: Audience;
  recipient: string;
  payload: { event: NotifyEvent; lang: Lang; orderNumber: string; status: string; returnStatus?: string };
}

const LANGS: readonly Lang[] = ['en', 'ta', 'ml'];
export const asLang = (v: unknown, fallback: Lang = 'en'): Lang => (LANGS.includes(v as Lang) ? (v as Lang) : fallback);

/** ₹1,23,456.00 (Indian grouping); input in paise. */
export function formatRupees(paise: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2 }).format(paise / 100);
}

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

/** Who gets what for an event (deduplicated). */
export function buildOutbox(event: NotifyEvent, order: NotifyOrder, shop: NotifyShop, returnStatus?: string): OutboxRow[] {
  const rows: OutboxRow[] = [];
  const payload = (lang: Lang) => ({ event, lang, orderNumber: order.orderNumber, status: order.status, ...(returnStatus ? { returnStatus } : {}) });
  const lang = order.contact.language;
  const toCustomer = event !== 'return_requested';
  const toOwner = event === 'order_placed' || event === 'customer_cancelled' || event === 'return_requested';
  if (toCustomer && order.contact.email && EMAIL.test(order.contact.email)) {
    rows.push({ channel: 'email', audience: 'customer', recipient: order.contact.email, payload: payload(lang) });
  }
  if (toCustomer && order.contact.phone && /^\+[1-9][0-9]{7,14}$/.test(order.contact.phone)) {
    rows.push({ channel: 'whatsapp', audience: 'customer', recipient: order.contact.phone, payload: payload(lang) });
  }
  if (toOwner) {
    if (shop.email && EMAIL.test(shop.email)) {
      rows.push({ channel: 'email', audience: 'owner', recipient: shop.email, payload: payload(shop.defaultLanguage) });
    }
    if (shop.whatsapp && /^[1-9][0-9]{7,14}$/.test(shop.whatsapp)) {
      rows.push({ channel: 'whatsapp', audience: 'owner', recipient: `+${shop.whatsapp}`, payload: payload(shop.defaultLanguage) });
    }
  }
  return rows;
}

// ── message text (en / ta / ml) ───────────────────────────────────────────────
const STATUS_TEXT: Record<Lang, Record<string, string>> = {
  en: {
    new: 'confirmed',
    packing: 'being packed',
    shipped: 'on its way',
    delivered: 'delivered',
    cancelled: 'cancelled',
    refunded: 'refunded',
    pending_payment: 'waiting for payment',
  },
  ta: {
    new: 'உறுதிசெய்யப்பட்டது',
    packing: 'பேக் செய்யப்படுகிறது',
    shipped: 'அனுப்பப்பட்டது',
    delivered: 'டெலிவரி செய்யப்பட்டது',
    cancelled: 'ரத்து செய்யப்பட்டது',
    refunded: 'பணம் திருப்பித் தரப்பட்டது',
    pending_payment: 'பணம் செலுத்தக் காத்திருக்கிறது',
  },
  ml: {
    new: 'സ്ഥിരീകരിച്ചു',
    packing: 'പാക്ക് ചെയ്യുന്നു',
    shipped: 'അയച്ചു',
    delivered: 'ഡെലിവർ ചെയ്തു',
    cancelled: 'റദ്ദാക്കി',
    refunded: 'പണം തിരികെ നൽകി',
    pending_payment: 'പണമടയ്ക്കാൻ കാത്തിരിക്കുന്നു',
  },
};

const T: Record<Lang, Record<string, string>> = {
  en: {
    placedSubject: 'Order #{n} confirmed — {shop}',
    placedHello: 'Hi {name}, thank you for your order!',
    placedBody: 'We have received order #{n} for {total}.',
    statusSubject: 'Order #{n} is {status} — {shop}',
    statusBody: 'Hi {name}, your order #{n} is now {status}.',
    ownerSubject: 'New order #{n} — {total}',
    ownerBody: 'New order #{n} from {name} ({phone}) for {total}. Payment: {pay}.',
    cod: 'Cash on delivery',
    online: 'Paid online',
    items: 'Items',
    deliverTo: 'Deliver to',
    total: 'Total',
    ownerCancelledSubject: 'Order #{n} cancelled by the customer',
    ownerCancelledBody: '{name} ({phone}) cancelled order #{n} ({total}). Do not pack or ship it.',
    ownerReturnSubject: 'Return requested for order #{n}',
    ownerReturnBody: '{name} ({phone}) asked to return items from order #{n}. Open the admin panel to approve or reject it.',
    returnSubject: 'Return for order #{n}: {rstatus} — {shop}',
    returnBody: 'Hi {name}, your return for order #{n} is now {rstatus}.',
    r_requested: 'requested',
    r_approved: 'approved',
    r_rejected: 'not accepted',
    r_received: 'received by the shop',
    r_refunded: 'refunded',
    ownerUpdateCancelled: 'cancelled by the customer',
    ownerUpdateReturn: 'return requested',
    backSubject: '{product} is back in stock — {shop}',
    backBody: 'Hi {name}, {product} is back in stock at {shop}.',
    backLink: 'Order it here: {url}',
  },
  ta: {
    placedSubject: 'ஆர்டர் #{n} உறுதிசெய்யப்பட்டது — {shop}',
    placedHello: 'வணக்கம் {name}, உங்கள் ஆர்டருக்கு நன்றி!',
    placedBody: '{total} மதிப்புள்ள ஆர்டர் #{n} பெறப்பட்டது.',
    statusSubject: 'ஆர்டர் #{n}: {status} — {shop}',
    statusBody: 'வணக்கம் {name}, உங்கள் ஆர்டர் #{n} இப்போது {status}.',
    ownerSubject: 'புதிய ஆர்டர் #{n} — {total}',
    ownerBody: '{name} ({phone}) அவர்களிடமிருந்து {total} மதிப்புள்ள புதிய ஆர்டர் #{n}. பணம்: {pay}.',
    cod: 'டெலிவரியின் போது பணம்',
    online: 'ஆன்லைனில் செலுத்தப்பட்டது',
    items: 'பொருட்கள்',
    deliverTo: 'டெலிவரி முகவரி',
    total: 'மொத்தம்',
  },
  ml: {
    placedSubject: 'ഓർഡർ #{n} സ്ഥിരീകരിച്ചു — {shop}',
    placedHello: 'നമസ്കാരം {name}, നിങ്ങളുടെ ഓർഡറിന് നന്ദി!',
    placedBody: '{total} വിലയുള്ള ഓർഡർ #{n} ലഭിച്ചു.',
    statusSubject: 'ഓർഡർ #{n}: {status} — {shop}',
    statusBody: 'നമസ്കാരം {name}, നിങ്ങളുടെ ഓർഡർ #{n} ഇപ്പോൾ {status}.',
    ownerSubject: 'പുതിയ ഓർഡർ #{n} — {total}',
    ownerBody: '{name} ({phone}) ൽ നിന്ന് {total} വിലയുള്ള പുതിയ ഓർഡർ #{n}. പണമടയ്ക്കൽ: {pay}.',
    cod: 'ക്യാഷ് ഓൺ ഡെലിവറി',
    online: 'ഓൺലൈനായി അടച്ചു',
    items: 'സാധനങ്ങൾ',
    deliverTo: 'ഡെലിവറി വിലാസം',
    total: 'ആകെ',
  },
};

const tr = (lang: Lang, key: string): string => T[lang][key] ?? T.en[key] ?? key;

const fill = (s: string, vars: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function returnStatusText(status: string, lang: Lang): string {
  return status ? tr(lang, `r_${status}`) : '';
}

export function statusText(status: string, lang: Lang): string {
  return STATUS_TEXT[lang][status] ?? STATUS_TEXT.en[status] ?? status;
}

export interface EmailMessage {
  subject: string;
  text: string;
  html: string;
}

export function renderEmail(row: OutboxRow, order: NotifyOrder, shop: NotifyShop): EmailMessage {
  const lang = row.payload.lang;
  const t = new Proxy({} as Record<string, string>, { get: (_, k: string) => tr(lang, k) });
  const vars = {
    n: order.orderNumber,
    shop: shop.name,
    name: order.contact.name,
    phone: order.contact.phone ?? '',
    total: formatRupees(order.total),
    status: statusText(order.status, lang),
    pay: order.paymentMethod === 'cod' ? t['cod'] : t['online'],
    rstatus: returnStatusText(row.payload.returnStatus ?? '', lang),
  };
  let subject: string;
  let lines: string[];
  const ev = row.payload.event;
  if (row.audience === 'owner' && ev === 'customer_cancelled') {
    subject = fill(t['ownerCancelledSubject'], vars);
    lines = [fill(t['ownerCancelledBody'], vars)];
  } else if (row.audience === 'owner' && ev === 'return_requested') {
    subject = fill(t['ownerReturnSubject'], vars);
    lines = [fill(t['ownerReturnBody'], vars)];
  } else if (row.audience === 'owner') {
    subject = fill(t['ownerSubject'], vars);
    lines = [fill(t['ownerBody'], vars)];
  } else if (ev === 'return_updated') {
    subject = fill(t['returnSubject'], vars);
    lines = [fill(t['returnBody'], vars)];
  } else if (row.payload.event === 'order_placed') {
    subject = fill(t['placedSubject'], vars);
    lines = [fill(t['placedHello'], vars), fill(t['placedBody'], vars), vars.pay];
  } else {
    subject = fill(t['statusSubject'], vars);
    lines = [fill(t['statusBody'], vars)];
  }
  const itemLines = order.items.map((i) => `${i.quantity} × ${i.name} — ${formatRupees(i.lineTotal)}`);
  const showDetails = row.payload.event === 'order_placed';
  const text = [
    ...lines,
    ...(showDetails ? ['', `${t['items']}:`, ...itemLines, `${t['total']}: ${vars.total}`, '', `${t['deliverTo']}: ${order.address}`] : []),
    '',
    shop.name,
  ].join('\n');
  const html =
    `<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:15px;line-height:1.5;color:#1f2937">` +
    lines.map((l) => `<p style="margin:0 0 10px">${escapeHtml(l)}</p>`).join('') +
    (showDetails
      ? `<p style="margin:16px 0 6px;font-weight:600">${escapeHtml(t['items'])}</p><ul style="margin:0;padding-left:18px">` +
        itemLines.map((l) => `<li>${escapeHtml(l)}</li>`).join('') +
        `</ul><p style="margin:10px 0;font-weight:600">${escapeHtml(t['total'])}: ${escapeHtml(vars.total)}</p>` +
        `<p style="margin:10px 0;color:#4b5563">${escapeHtml(t['deliverTo'])}: ${escapeHtml(order.address)}</p>`
      : '') +
    `<p style="margin:18px 0 0;color:#6b7280">${escapeHtml(shop.name)}</p></div>`;
  return { subject: subject.slice(0, 200), text, html };
}

/** WhatsApp template body parameters, in order (see PROJECT_GUIDE.md for the template texts). */
export function whatsappParams(row: OutboxRow, order: NotifyOrder, shop: NotifyShop): string[] {
  const lang = row.payload.lang;
  const ev = row.payload.event;
  if (row.audience === 'owner' && ev !== 'order_placed') {
    return [order.orderNumber, tr(lang, ev === 'return_requested' ? 'ownerUpdateReturn' : 'ownerUpdateCancelled'), order.contact.name];
  }
  if (row.audience === 'owner') {
    return [order.orderNumber, formatRupees(order.total), order.contact.name, order.paymentMethod === 'cod' ? tr(lang, 'cod') : tr(lang, 'online')];
  }
  if (ev === 'order_placed') return [order.contact.name, order.orderNumber, formatRupees(order.total), shop.name];
  if (ev === 'return_updated') return [order.contact.name, order.orderNumber, returnStatusText(row.payload.returnStatus ?? '', lang), shop.name];
  return [order.contact.name, order.orderNumber, statusText(order.status, lang), shop.name];
}

export type TemplateKey = 'orderPlaced' | 'orderStatus' | 'ownerNewOrder' | 'ownerOrderUpdate' | 'returnUpdate' | 'backInStock';

/** Which template key a row uses (shop_secrets.whatsapp.orderTemplates.<key>). */
export function whatsappTemplateKey(row: OutboxRow): TemplateKey {
  const ev = row.payload.event;
  if (row.audience === 'owner') return ev === 'order_placed' ? 'ownerNewOrder' : 'ownerOrderUpdate';
  if (ev === 'order_placed') return 'orderPlaced';
  if (ev === 'return_updated') return 'returnUpdate';
  return 'orderStatus';
}

// ── back in stock (no order) ──────────────────────────────────────────────────
export interface BackInStock {
  lang: Lang;
  customerName: string;
  product: string;
  shopName: string;
  /** Product page URL, or null when the shop's address is unknown. */
  url: string | null;
}

export function renderBackInStock(m: BackInStock): EmailMessage {
  const vars = { name: m.customerName, product: m.product, shop: m.shopName, url: m.url ?? '' };
  const lines = [fill(tr(m.lang, 'backBody'), vars), ...(m.url ? [fill(tr(m.lang, 'backLink'), vars)] : [])];
  const subject = fill(tr(m.lang, 'backSubject'), vars).slice(0, 200);
  const text = [...lines, '', m.shopName].join('\n');
  const html =
    `<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;font-size:15px;line-height:1.5;color:#1f2937">` +
    `<p style="margin:0 0 10px">${escapeHtml(lines[0])}</p>` +
    (m.url && /^https:\/\/[^\s"'<>]+$/.test(m.url)
      ? `<p style="margin:0 0 10px"><a href="${escapeHtml(m.url)}">${escapeHtml(m.url)}</a></p>`
      : '') +
    `<p style="margin:18px 0 0;color:#6b7280">${escapeHtml(m.shopName)}</p></div>`;
  return { subject, text, html };
}

export function backInStockParams(m: BackInStock): string[] {
  return [m.customerName || '-', m.product, m.shopName, m.url ?? '-'];
}

// ── dispatch ──────────────────────────────────────────────────────────────────
export type SendOutcome = { status: 'sent' } | { status: 'skipped'; reason: string } | { status: 'failed'; error: string };

export interface DispatchDeps {
  sendEmail(to: string, msg: EmailMessage, replyTo: string | null): Promise<SendOutcome>;
  sendWhatsapp(shopSlug: string, to: string, templateKey: TemplateKey, lang: Lang, params: string[]): Promise<SendOutcome>;
}

export async function dispatchRow(row: OutboxRow, order: NotifyOrder, shop: NotifyShop, deps: DispatchDeps): Promise<SendOutcome> {
  try {
    if (row.channel === 'email') {
      return await deps.sendEmail(row.recipient, renderEmail(row, order, shop), row.audience === 'customer' ? shop.email : null);
    }
    return await deps.sendWhatsapp(shop.slug, row.recipient, whatsappTemplateKey(row), row.payload.lang, whatsappParams(row, order, shop));
  } catch (e) {
    return { status: 'failed', error: ((e as Error).message ?? 'send failed').slice(0, 300) };
  }
}

// ── providers ─────────────────────────────────────────────────────────────────
export async function sendResendEmail(
  cfg: { apiKey: string | null; from: string | null },
  to: string,
  msg: EmailMessage,
  replyTo: string | null,
  fetchFn: typeof fetch = fetch,
): Promise<SendOutcome> {
  if (!cfg.apiKey || !cfg.from) return { status: 'skipped', reason: 'email not configured' };
  const res = await fetchFn('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: cfg.from, to: [to], subject: msg.subject, text: msg.text, html: msg.html, ...(replyTo ? { reply_to: replyTo } : {}) }),
  });
  if (!res.ok) return { status: 'failed', error: `Resend ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}` };
  return { status: 'sent' };
}
