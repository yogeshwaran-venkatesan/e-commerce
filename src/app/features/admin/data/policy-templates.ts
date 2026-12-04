import type { LocalizedText } from '../../../core/config/shop-config.model';
import type { PolicySlug } from '../../../core/content/policy-text';
import { formatMoney } from '../../../shared/pipes/money.pipe';

/**
 * STARTER TEMPLATES for the policy pages (Admin → Policy pages → "Start from template").
 * Generic, plain-English text with {{placeholders}} filled from the shop's own config (name,
 * contact, return window, delivery options, GST details). Every template starts with a visible
 * "review and edit" line: they are a starting point for the owner, not legal advice.
 * Written in the light page format (## heading, - list item, blank line = paragraph). Pure.
 */

export const STARTER_NOTICE = 'Starter text — review and edit before publishing. This is not legal advice.';

/** The parts of the shop config the templates use (a ShopConfig fits). */
export interface PolicySource {
  name: LocalizedText;
  tagline?: LocalizedText;
  contact: { phone: string; email: string; whatsapp?: string; address: LocalizedText; hours?: LocalizedText };
  payments?: { razorpay?: { keyId?: string }; cod?: { enabled: boolean } };
  shipping: {
    freeShippingThreshold: number | null;
    serviceablePincodes?: string[] | null;
    options: { label: LocalizedText; fee: number; freeAboveThreshold: boolean; etaDays: { min: number; max: number } }[];
  };
  returns?: { windowDays: number };
  business?: { legalName?: string; gstin?: string; address?: string };
}

const TITLES: Record<PolicySlug, string> = {
  terms: 'Terms and conditions',
  privacy: 'Privacy policy',
  refund: 'Cancellations, returns and refunds',
  shipping: 'Shipping and delivery',
  about: 'About {{shopName}}',
};

const BODIES: Record<PolicySlug, string> = {
  terms: `${STARTER_NOTICE}

These terms apply when you browse or buy from {{shopName}} ("we", "us"). By placing an order you agree to them.

## Who we are
{{legalName}}
{{address}}
{{gstinLine}}
Email: {{email}} · Phone: {{phone}}

## Orders and prices
- Prices are in Indian Rupees and include GST where it applies.
- Your order is confirmed when you receive our order confirmation.
- We may cancel an order if an item is out of stock, a price was shown wrongly, or we cannot deliver to your address. If you have already paid, we refund you in full.

## Payment
{{paymentLine}}

## Delivery
Delivery options, charges and times are shown at checkout. See our shipping policy for details.

## Cancellations and returns
You can cancel an order from your account until it is shipped. {{returnsShort}} See our cancellations, returns and refunds policy for details.

## Your account
Keep your sign-in details private. You are responsible for orders placed from your account.

## Product information
We try to show products, colours and descriptions accurately. Small differences can happen, for example because of screen settings.

## Changes to these terms
We may update these terms. The version on this page when you place an order applies to that order.

## Contact
Questions about these terms? Write to {{email}} or call {{phone}}.`,

  privacy: `${STARTER_NOTICE}

This policy explains what personal information {{shopName}} collects when you use this website, why we collect it, and what you can do about it.

## What we collect
- Your name, phone number, e-mail address and delivery address when you sign in or place an order.
- Your orders, cart, wishlist, reviews and back-in-stock alerts.
- Payment confirmations from our payment provider. We do not see or store your card or UPI details.
- Basic technical data needed to run the website securely, such as sign-in sessions.

## Why we use it
- To deliver your orders and keep you updated about them by e-mail, SMS or WhatsApp.
- To handle cancellations, returns and refunds.
- To tell you when an item you asked about is back in stock.
- To prevent fraud and keep the website secure.
- To issue GST invoices and meet our legal and tax obligations.

## Who we share it with
We share only what is needed, with:
- delivery partners, to deliver your order;
- our payment provider, to take payments and make refunds;
- the services that host this website and send our messages.
We do not sell your personal information.

## How long we keep it
We keep order and invoice records for as long as tax law requires. You can ask us to delete other information.

## Your choices
You can see and update your details in your account. To ask for a copy of your information or to have it deleted, write to {{email}}.

## Contact
{{legalName}}
{{address}}
Email: {{email}} · Phone: {{phone}}`,

  refund: `${STARTER_NOTICE}

## Cancelling an order
You can cancel your order from your account until it is shipped. If you have already paid online, we refund the full amount to your original payment method.

## Returns
{{returnPolicy}}

## Refunds
- Refunds for online payments go back to your original payment method. Your bank may take 5–7 working days to show it.
- Refunds for Cash on Delivery orders are paid to you by UPI or bank transfer.
- Delivery charges are refunded only if the item arrived damaged, wrong or not as described.

## Contact
For help with a cancellation, return or refund, write to {{email}} or call {{phone}}.{{whatsappLine}}`,

  shipping: `${STARTER_NOTICE}

## Where we deliver
{{deliveryArea}}

## Delivery options
{{shippingOptions}}
{{freeDeliveryLine}}

## Tracking
When your order is shipped we send you an update, with courier tracking details where available. You can also see the status of your order in your account.

## Delays
Delivery times are estimates. Weather, holidays or courier problems can sometimes cause delays. We will keep you informed.

## Damaged or wrong items
If your order arrives damaged or wrong, contact us at {{email}} or {{phone}} and we will help. See our cancellations, returns and refunds policy for details.`,

  about: `${STARTER_NOTICE}

Welcome to {{shopName}}. {{tagline}}

## Our story
Tell your customers how the shop started, who runs it and what makes it special.

## What we sell
Describe the products you sell and where they come from.

## Visit or contact us
{{address}}
Phone: {{phone}}
Email: {{email}}
{{hoursLine}}`,
};

/**
 * Replaces {{key}} with `values[key]` (unknown keys → empty). A line that held only placeholders
 * and became empty is removed, so optional details (GSTIN, hours…) leave no gaps.
 */
export function fillTemplate(template: string, values: Readonly<Record<string, string>>): string {
  const out: string[] = [];
  for (const line of template.split('\n')) {
    const filled = line.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => values[key] ?? '');
    const onlyPlaceholders = /\{\{/.test(line) && !line.replace(/\{\{\s*\w+\s*\}\}/g, '').trim();
    if (onlyPlaceholders && !filled.trim()) continue;
    out.push(filled.replace(/[ \t]+$/, ''));
  }
  return out
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function days(min: number, max: number): string {
  if (max === 0) return 'same day';
  if (min === max) return `${max} ${max === 1 ? 'day' : 'days'}`;
  return `${min}–${max} days`;
}

/** The placeholder values for one shop (English: templates are written in English first). */
export function policyValues(src: PolicySource): Record<string, string> {
  const en = (t: LocalizedText | undefined) => (t?.en ?? '').trim();
  const money = (paise: number) => formatMoney(paise, 'en');
  const shopName = en(src.name);
  const windowDays = src.returns?.windowDays ?? 0;
  const online = !!src.payments?.razorpay?.keyId;
  const cod = !!src.payments?.cod?.enabled;
  const threshold = src.shipping.freeShippingThreshold;
  const anyFree = threshold !== null && src.shipping.options.some((o) => o.freeAboveThreshold);

  const paymentLine =
    online && cod
      ? 'You can pay online (UPI, cards, net banking or wallets, through our payment provider) or with Cash on Delivery where it is offered.'
      : cod
        ? 'You pay with Cash on Delivery when your order arrives.'
        : 'You pay online (UPI, cards, net banking or wallets) through our payment provider.';

  const returnPolicy =
    windowDays > 0
      ? [
          `You can ask to return items within ${windowDays} ${windowDays === 1 ? 'day' : 'days'} of delivery, from the order page in your account. Tell us which items and why.`,
          '',
          '- Items should be unused and in their original packaging, unless they arrived damaged or wrong.',
          '- Once we approve your request, we tell you how to send the items back or arrange a pickup.',
          '- We check the items when we receive them and then refund the agreed amount.',
        ].join('\n')
      : 'We do not accept returns. If an item arrives damaged or wrong, contact us as soon as possible after delivery and we will help.';

  const shippingOptions = src.shipping.options
    .map((o) => `- ${en(o.label)}: ${o.fee === 0 ? 'free' : money(o.fee)}, usually ${days(o.etaDays.min, o.etaDays.max)}`)
    .join('\n');

  return {
    shopName,
    tagline: en(src.tagline),
    legalName: (src.business?.legalName ?? '').trim() || shopName,
    address: (src.business?.address ?? '').trim() || en(src.contact.address),
    gstinLine: src.business?.gstin ? `GSTIN: ${src.business.gstin}` : '',
    email: src.contact.email,
    phone: src.contact.phone,
    whatsappLine: src.contact.whatsapp ? ` You can also message us on WhatsApp at +${src.contact.whatsapp}.` : '',
    hoursLine: en(src.contact.hours) ? `Opening hours: ${en(src.contact.hours)}` : '',
    returnDays: String(windowDays),
    returnsShort:
      windowDays > 0
        ? `You can ask to return items within ${windowDays} ${windowDays === 1 ? 'day' : 'days'} of delivery.`
        : 'We do not accept returns, except for items that arrive damaged or wrong.',
    returnPolicy,
    paymentLine,
    deliveryArea: src.shipping.serviceablePincodes?.length
      ? 'We deliver to selected areas. Enter your pincode at checkout to see whether we deliver to you.'
      : 'We deliver across India.',
    shippingOptions,
    freeDeliveryLine: anyFree ? `Delivery is free on orders of ${money(threshold!)} or more.` : '',
  };
}

/** English title + body for a page, filled with the shop's details. */
export function buildPolicyTemplate(slug: PolicySlug, src: PolicySource): { title: string; body: string } {
  const values = policyValues(src);
  return { title: fillTemplate(TITLES[slug], values), body: fillTemplate(BODIES[slug], values) };
}
