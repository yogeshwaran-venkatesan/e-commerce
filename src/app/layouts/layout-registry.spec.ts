import { LAYOUT_PRESETS } from '../core/config/shop-config.schema';
import { LAYOUT_REGISTRY, loadSkin } from './layout-registry';

describe('layout registry', () => {
  it('has an entry for every preset in the config schema', () => {
    expect(Object.keys(LAYOUT_REGISTRY).sort()).toEqual([...LAYOUT_PRESETS].sort());
  });

  // One test per preset: the first dynamic import compiles that skin's chunk in the
  // test runner, which can take tens of seconds on a slow machine.
  it.each([...LAYOUT_PRESETS])('preset %s resolves to a complete skin', async (preset) => {
    const skin = await loadSkin(preset);
    for (const part of ['header', 'footer', 'home', 'list', 'detail'] as const) {
      expect(typeof skin[part]).toBe('function');
    }
    expect(skin.listPageSize).toBeGreaterThan(0);
  }, 120_000);

  it('falls back to the base skin for unknown or missing presets', async () => {
    expect((await loadSkin(undefined)).id).toBe('base');
    expect((await loadSkin('toString' as never)).id).toBe('base');
  }, 60_000);
});
