import { LAYOUT_PRESETS } from '../core/config/shop-config.schema';
import { LAYOUT_REGISTRY, loadSkin } from './layout-registry';

describe('layout registry', () => {
  it('has an entry for every preset in the config schema', () => {
    expect(Object.keys(LAYOUT_REGISTRY).sort()).toEqual([...LAYOUT_PRESETS].sort());
  });

  it('every preset resolves to a complete skin', async () => {
    for (const preset of LAYOUT_PRESETS) {
      const skin = await loadSkin(preset);
      for (const part of ['header', 'footer', 'home', 'list', 'detail'] as const) {
        expect(typeof skin[part]).toBe('function');
      }
      expect(skin.listPageSize).toBeGreaterThan(0);
    }
  }, 60_000); // the first dynamic import compiles the skin chunk in the test runner

  it('falls back to the base skin for unknown or missing presets', async () => {
    expect((await loadSkin(undefined)).id).toBe('base');
    expect((await loadSkin('toString' as never)).id).toBe('base');
  }, 60_000);
});
