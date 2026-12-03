import { loadTranslations, SKIN_NAMESPACE_BY_PRESET } from './index';

describe('loadTranslations', () => {
  it('loads only the active preset skin namespace', async () => {
    const dict = await loadTranslations('en', 'compact-catalog');
    expect(Object.keys(dict)).toContain('storefront');
    expect(Object.keys(dict)).toContain('skinC');
    for (const ns of ['skinA', 'skinB', 'skinD', 'skinE', 'skinF']) expect(Object.keys(dict)).not.toContain(ns);
  });

  it('loads every skin namespace when no preset is known', async () => {
    const dict = await loadTranslations('ta');
    for (const ns of Object.values(SKIN_NAMESPACE_BY_PRESET)) expect(Object.keys(dict)).toContain(ns);
  });
});
