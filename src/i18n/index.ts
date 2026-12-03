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
  demo: {
    en: () => import('./en/demo.json'),
    ta: () => import('./ta/demo.json'),
    ml: () => import('./ml/demo.json'),
  },
};

/** Loads every namespace for `lang` into one object: { common: {...}, storefront: {...}, … }. */
export async function loadTranslations(lang: Lang): Promise<Dict> {
  const entries = await Promise.all(
    Object.entries(I18N_NAMESPACES).map(async ([ns, loaders]) => [ns, (await loaders[lang]()).default] as const),
  );
  return Object.fromEntries(entries);
}
