/**
 * Translation namespace registry. Each namespace is one JSON file per language:
 *   src/i18n/en/<ns>.json, src/i18n/ta/<ns>.json, src/i18n/ml/<ns>.json
 * Keys are used as "<ns>.<key>" in templates, e.g. {{ 'common.language.label' | translate }}.
 *
 * RULE: every component that shows text adds its keys to all three languages in
 * the same change. `npm run check:i18n` fails the build if any language is
 * missing a file, a key, has an empty value, or a namespace isn't registered here.
 *
 * Files are bundled (dynamic import), not fetched over HTTP, so SSR renders the
 * translated page without any request back to itself.
 */
type Dict = Record<string, unknown>;
type Loader = () => Promise<{ default: Dict }>;
type Lang = 'en' | 'ta' | 'ml';

export const I18N_NAMESPACES: Record<string, Record<Lang, Loader>> = {
  common: {
    en: () => import('./en/common.json'),
    ta: () => import('./ta/common.json'),
    ml: () => import('./ml/common.json'),
  },
  storefront: {
    en: () => import('./en/storefront.json'),
    ta: () => import('./ta/storefront.json'),
    ml: () => import('./ml/storefront.json'),
  },
  engage: {
    en: () => import('./en/engage.json'),
    ta: () => import('./ta/engage.json'),
    ml: () => import('./ml/engage.json'),
  },
  skinA: {
    en: () => import('./en/skin-a.json'),
    ta: () => import('./ta/skin-a.json'),
    ml: () => import('./ml/skin-a.json'),
  },
  skinB: {
    en: () => import('./en/skin-b.json'),
    ta: () => import('./ta/skin-b.json'),
    ml: () => import('./ml/skin-b.json'),
  },
  skinC: {
    en: () => import('./en/skin-c.json'),
    ta: () => import('./ta/skin-c.json'),
    ml: () => import('./ml/skin-c.json'),
  },
  skinD: {
    en: () => import('./en/skin-d.json'),
    ta: () => import('./ta/skin-d.json'),
    ml: () => import('./ml/skin-d.json'),
  },
  skinE: {
    en: () => import('./en/skin-e.json'),
    ta: () => import('./ta/skin-e.json'),
    ml: () => import('./ml/skin-e.json'),
  },
  skinF: {
    en: () => import('./en/skin-f.json'),
    ta: () => import('./ta/skin-f.json'),
    ml: () => import('./ml/skin-f.json'),
  },
  postPurchase: {
    en: () => import('./en/post-purchase.json'),
    ta: () => import('./ta/post-purchase.json'),
    ml: () => import('./ml/post-purchase.json'),
  },
  demo: {
    en: () => import('./en/demo.json'),
    ta: () => import('./ta/demo.json'),
    ml: () => import('./ml/demo.json'),
  },
};

/**
 * Admin panel namespaces. NOT part of loadTranslations: shoppers never download them;
 * the /admin routes merge them in with loadAdminTranslations (AdminI18n).
 */
export const ADMIN_NAMESPACES: Record<string, Record<Lang, Loader>> = {
  admin: {
    en: () => import('./en/admin.json'),
    ta: () => import('./ta/admin.json'),
    ml: () => import('./ml/admin.json'),
  },
  adminCatalog: {
    en: () => import('./en/admin-catalog.json'),
    ta: () => import('./ta/admin-catalog.json'),
    ml: () => import('./ml/admin-catalog.json'),
  },
  adminMarketing: {
    en: () => import('./en/admin-marketing.json'),
    ta: () => import('./ta/admin-marketing.json'),
    ml: () => import('./ml/admin-marketing.json'),
  },
  adminSettings: {
    en: () => import('./en/admin-settings.json'),
    ta: () => import('./ta/admin-settings.json'),
    ml: () => import('./ml/admin-settings.json'),
  },
  adminStock: {
    en: () => import('./en/admin-stock.json'),
    ta: () => import('./ta/admin-stock.json'),
    ml: () => import('./ml/admin-stock.json'),
  },
  adminPost: {
    en: () => import('./en/admin-post.json'),
    ta: () => import('./ta/admin-post.json'),
    ml: () => import('./ml/admin-post.json'),
  },
};

export async function loadAdminTranslations(lang: Lang): Promise<Dict> {
  const entries = await Promise.all(Object.entries(ADMIN_NAMESPACES).map(async ([ns, loaders]) => [ns, (await loaders[lang]()).default] as const));
  return Object.fromEntries(entries);
}

/**
 * Each layout preset's own namespace. Only the active shop's skin namespace is loaded,
 * so a shop never downloads the other five layouts' text.
 */
export const SKIN_NAMESPACE_BY_PRESET: Record<string, string> = {
  'classic-retail': 'skinA',
  'modern-editorial': 'skinB',
  'compact-catalog': 'skinC',
  'single-product-d2c': 'skinD',
  'subscription-service': 'skinE',
  'hyperlocal-quick-commerce': 'skinF',
};
const SKIN_NAMESPACES = new Set(Object.values(SKIN_NAMESPACE_BY_PRESET));

/**
 * Loads the namespaces for `lang` into one object: { common: {...}, storefront: {...}, … }.
 * Skin namespaces are loaded only for `preset` (all of them when no preset is given).
 */
export async function loadTranslations(lang: Lang, preset?: string | null): Promise<Dict> {
  const skinNs = preset ? SKIN_NAMESPACE_BY_PRESET[preset] : undefined;
  const wanted = Object.entries(I18N_NAMESPACES).filter(
    ([ns]) => !SKIN_NAMESPACES.has(ns) || !preset || ns === skinNs,
  );
  const entries = await Promise.all(wanted.map(async ([ns, loaders]) => [ns, (await loaders[lang]()).default] as const));
  return Object.fromEntries(entries);
}
