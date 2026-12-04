/**
 * Per-shop configuration schema — the single source of truth for everything
 * that differs between shops (branding, theme, language, contact, payments,
 * shipping). See PROJECT_GUIDE.md §5 "Per-shop config schema".
 *
 * SECURITY: values from this config are written into <style> and <link> tags
 * during SSR, so every free-text field that reaches CSS/HTML attributes is
 * validated with a strict allow-list regex here. Never loosen these without
 * reviewing ThemeService.
 *
 * This file is imported at runtime ONLY on the server (config sources, the admin-settings
 * Edge Function) and in tests. Browser code must use `import type` so zod is not shipped to shoppers.
 */
import { z } from 'zod';

export const SUPPORTED_LANGUAGES = ['en', 'ta', 'ml'] as const;

/** Storefront skins (see PROJECT_GUIDE.md §5 "Layout presets"). */
export const LAYOUT_PRESETS = [
  'classic-retail', // A
  'modern-editorial', // B
  'compact-catalog', // C
  'single-product-d2c', // D
  'subscription-service', // E
  'hyperlocal-quick-commerce', // F
] as const;
export const languageSchema = z.enum(SUPPORTED_LANGUAGES);

/** Lowercase URL-safe identifier, 2–50 chars. Used in env vars, domains, URLs. */
export const SHOP_SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])$/;
export const shopSlugSchema = z.string().regex(SHOP_SLUG_PATTERN, 'invalid shop slug');

/** Text with an English value and optional Tamil/Malayalam values (fallback: en). */
export const localizedTextSchema = z.object({
  en: z.string().min(1).max(500),
  ta: z.string().max(500).optional(),
  ml: z.string().max(500).optional(),
});

/** Hex (#rgb/#rrggbb/#rrggbbaa) or functional rgb()/hsl()/oklch() — no other CSS. */
const CSS_COLOR = /^(#[0-9a-fA-F]{3,8}|(rgb|rgba|hsl|hsla|oklch)\([0-9.,%\s/-]+\))$/;
const colorSchema = z.string().regex(CSS_COLOR, 'invalid CSS colour');

/** A CSS length such as 0, 8px, 0.75rem. */
const cssLengthSchema = z.string().regex(/^(0|\d{1,3}(\.\d{1,3})?(px|rem|em))$/, 'invalid CSS length');

/** Font family name: letters, digits, spaces and hyphens only (it is injected into CSS). */
const fontFamilySchema = z.string().regex(/^[A-Za-z0-9 -]{1,60}$/, 'invalid font family');

/** Same-origin path (/shops/x/logo.svg) or https URL. No javascript:, data:, etc. */
const assetUrlSchema = z
  .string()
  .max(1000)
  .regex(/^(\/[A-Za-z0-9._~\-/]+|https:\/\/[^\s"'<>]+)$/, 'asset must be a /path or https URL');

const httpsUrlSchema = z.string().max(1000).regex(/^https:\/\/[^\s"'<>]+$/, 'must be an https URL');

/** Indian GSTIN: 2-digit state code, PAN (5 letters, 4 digits, 1 letter), entity, 'Z', check char. */
export const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** Amounts are integers in paise (₹1 = 100 paise) to avoid floating-point errors. */
const paiseSchema = z.number().int().min(0).max(100_000_000);

export const shippingOptionSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,30}$/),
  label: localizedTextSchema,
  description: localizedTextSchema.optional(),
  /** Delivery fee in paise. */
  fee: paiseSchema,
  /** If true, the fee becomes 0 when the order subtotal ≥ shipping.freeShippingThreshold. */
  freeAboveThreshold: z.boolean(),
  etaDays: z.object({ min: z.number().int().min(0).max(60), max: z.number().int().min(0).max(60) }),
  /** The shopper picks a delivery time window (IST) at checkout for this option. */
  slots: z.boolean().optional(),
});

export const shopConfigSchema = z
  .object({
    schemaVersion: z.literal(1),
    slug: shopSlugSchema,
    name: localizedTextSchema,
    tagline: localizedTextSchema,
    branding: z.object({
      logoUrl: assetUrlSchema,
      faviconUrl: assetUrlSchema,
      ogImageUrl: assetUrlSchema.optional(),
    }),
    theme: z.object({
      colors: z.object({
        primary: colorSchema,
        primaryContrast: colorSchema,
        accent: colorSchema,
        accentContrast: colorSchema,
        background: colorSchema,
        surface: colorSchema,
        text: colorSchema,
        textMuted: colorSchema,
        border: colorSchema,
        success: colorSchema,
        warning: colorSchema,
        danger: colorSchema,
      }),
      /** Corner radius of cards, panels and inputs. */
      radius: cssLengthSchema,
      /** Corner radius of buttons; defaults to `radius`. Use 9999px for pill buttons. */
      buttonRadius: z.string().regex(/^(0|\d{1,4}(\.\d{1,3})?(px|rem|em))$/, 'invalid CSS length').optional(),
      fonts: z.object({
        heading: fontFamilySchema,
        body: fontFamilySchema,
        /** Optional Google Fonts stylesheet for the two families above. */
        googleFontsHref: z
          .string()
          .regex(/^https:\/\/fonts\.googleapis\.com\/css2\?[A-Za-z0-9=&:;@,.+%-]+$/, 'must be a fonts.googleapis.com css2 URL')
          .optional(),
      }),
    }),
    i18n: z.object({
      defaultLanguage: languageSchema,
      enabledLanguages: z.array(languageSchema).min(1),
    }),
    contact: z.object({
      phone: z.string().regex(/^\+?[0-9 -]{6,20}$/),
      email: z.email(),
      /** WhatsApp number in international format, digits only (e.g. 919876543210). */
      whatsapp: z.string().regex(/^[1-9][0-9]{7,14}$/),
      address: localizedTextSchema,
      hours: localizedTextSchema.optional(),
      /** Google Maps embed URL (https://www.google.com/maps/embed?...). */
      mapEmbedUrl: z
        .string()
        .regex(/^https:\/\/www\.google\.com\/maps\/embed\?[^\s"'<>]+$/, 'must be a Google Maps embed URL')
        .optional(),
      geo: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).optional(),
    }),
    social: z.object({
      instagram: httpsUrlSchema.optional(),
      facebook: httpsUrlSchema.optional(),
      youtube: httpsUrlSchema.optional(),
      x: httpsUrlSchema.optional(),
    }),
    payments: z.object({
      razorpay: z.object({
        /**
         * PUBLIC key id only (rzp_test_… / rzp_live_…). Empty string = not configured yet.
         * The key SECRET and webhook secret are NEVER stored here — they live
         * server-side only (Edge Function secrets / private table, Batch 3).
         */
        keyId: z.union([z.literal(''), z.string().regex(/^rzp_(test|live)_[A-Za-z0-9]{8,32}$/)]),
        mode: z.enum(['test', 'live']),
      }),
      /**
       * Cash on Delivery. Absent = off. `maxOrderValue` (paise) caps COD orders
       * (null = no cap); larger orders must pay online.
       */
      cod: z
        .object({
          enabled: z.boolean(),
          maxOrderValue: paiseSchema.nullable(),
        })
        .optional(),
    }),
    shipping: z.object({
      currency: z.literal('INR'),
      /** Subtotal (paise) at or above which options with freeAboveThreshold cost 0. null = no free shipping. */
      freeShippingThreshold: paiseSchema.nullable(),
      options: z.array(shippingOptionSchema).min(1),
      /**
       * Where the shop delivers: full 6-digit pincodes or 3–5 digit prefixes ("682" = Ernakulam).
       * null = delivers everywhere in India. Checked at checkout (and by the delivery-zone UI
       * when features.deliveryZoneCheck is on).
       */
      serviceablePincodes: z.array(z.string().regex(/^[1-9][0-9]{2,5}$/)).max(2000).nullable(),
    }),
    /** Which storefront skin this shop uses. */
    layout: z.object({
      preset: z.enum(LAYOUT_PRESETS),
    }),
    /** Optional storefront features, switched per shop. */
    features: z.object({
      reviews: z.boolean(),
      wishlist: z.boolean(),
      /** "Bulk order / quote request" panel (compact-catalog). */
      bulkQuote: z.boolean(),
      /** "Do you deliver to my pincode?" check before browsing. */
      deliveryZoneCheck: z.boolean(),
    }),
    /**
     * How customers sign in — chosen per shop by the owner's requirement.
     * At least one method must be enabled. Admins always use email + password.
     * WhatsApp provider credentials are NOT here; they live server-side in
     * the shop_secrets table (see PROJECT_GUIDE.md §9).
     */
    auth: z.object({
      methods: z.object({
        emailPassword: z.boolean(),
        whatsappOtp: z.boolean(),
      }),
      /** Allow placing an order without creating an account. */
      guestCheckout: z.boolean(),
    }),
    storefront: z.object({
      /** Show the small optional "Powered by" credit in the footer. */
      showFooterCredit: z.boolean(),
    }),
    seo: z.object({
      title: localizedTextSchema,
      description: localizedTextSchema,
    }),
    /**
     * Seller details printed on GST invoices (issue_invoice). No GSTIN (empty) = "bill of supply"
     * without tax lines. `state` decides CGST+SGST (same state as the delivery) vs IGST.
     */
    /** Returns after delivery: days the customer may ask (0 / missing = no returns). Set by the owner. */
    returns: z
      .object({
        windowDays: z.number().int().min(0).max(90),
      })
      .optional(),
    business: z
      .object({
        legalName: z.string().min(1).max(200),
        gstin: z.union([z.literal(''), z.string().regex(GSTIN_PATTERN, 'invalid GSTIN')]),
        address: z.string().min(1).max(500),
        state: z.string().min(2).max(60),
      })
      .optional(),
  })
  .strict()
  .superRefine((cfg, ctx) => {
    if (!cfg.i18n.enabledLanguages.includes(cfg.i18n.defaultLanguage)) {
      ctx.addIssue({ code: 'custom', path: ['i18n', 'defaultLanguage'], message: 'defaultLanguage must be in enabledLanguages' });
    }
    if (cfg.payments.razorpay.keyId && !cfg.payments.razorpay.keyId.startsWith(`rzp_${cfg.payments.razorpay.mode}_`)) {
      ctx.addIssue({ code: 'custom', path: ['payments', 'razorpay', 'keyId'], message: 'keyId prefix does not match mode' });
    }
    cfg.shipping.options.forEach((o, i) => {
      if (o.etaDays.min > o.etaDays.max) {
        ctx.addIssue({ code: 'custom', path: ['shipping', 'options', i, 'etaDays'], message: 'min > max' });
      }
    });
    if (cfg.features.deliveryZoneCheck && !cfg.shipping.serviceablePincodes?.length) {
      ctx.addIssue({ code: 'custom', path: ['features', 'deliveryZoneCheck'], message: 'needs shipping.serviceablePincodes' });
    }
    if (!cfg.auth.methods.emailPassword && !cfg.auth.methods.whatsappOtp) {
      ctx.addIssue({ code: 'custom', path: ['auth', 'methods'], message: 'enable at least one sign-in method' });
    }
    const ids = cfg.shipping.options.map((o) => o.id);
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({ code: 'custom', path: ['shipping', 'options'], message: 'duplicate shipping option id' });
    }
  });

/** Parse unknown input into a validated ShopConfig, throwing a readable error. */
export function parseShopConfig(input: unknown): ShopConfigShape {
  const result = shopConfigSchema.safeParse(input);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ');
    throw new Error(`Invalid shop config: ${issues}`);
  }
  return result.data;
}

export type ShopConfigShape = z.infer<typeof shopConfigSchema>;
