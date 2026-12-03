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
  demo: {
    en: () => import('./en/demo.json'),
    ta: () => import('./ta/demo.json'),
    ml: () => import('./ml/demo.json'),
  },
};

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
