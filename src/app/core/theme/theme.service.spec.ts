import { buildThemeCss } from './theme.service';
import { parseShopConfig } from '../config/shop-config.schema';
import kaveri from '../../../shops/kaveri-silks.json';

describe('buildThemeCss', () => {
  const theme = parseShopConfig(kaveri).theme;

  it('emits the design tokens from config', () => {
    const css = buildThemeCss(theme);
    expect(css).toContain('--primary:#7A1F3D;');
    expect(css).toContain('--accent:#C9962B;');
    expect(css).toContain("--shop-font-heading:'Fraunces'");
  });

  it('also emits the Layout Layer token names with the same values', () => {
    const css = buildThemeCss(theme);
    expect(css).toContain('--color-primary:#7A1F3D;');
    expect(css).toContain(`--color-bg:${theme.colors.background};`);
    expect(css).toContain(`--color-surface:${theme.colors.surface};`);
    expect(css).toContain(`--radius-card:${theme.radius};`);
    expect(css).toContain("--font-heading:'Fraunces'");
  });

  it('uses buttonRadius for buttons and falls back to radius', () => {
    expect(buildThemeCss(theme)).toContain(`--radius-btn:${theme.radius};`);
    const pill = buildThemeCss({ ...theme, buttonRadius: '9999px' });
    expect(pill).toContain('--radius-btn:9999px;');
    expect(pill).toContain('--radius-button:9999px;');
  });

  it('adds the script font for Tamil and Malayalam', () => {
    expect(buildThemeCss(theme, 'ta')).toContain("'Noto Sans Tamil'");
    expect(buildThemeCss(theme, 'ml')).toContain("'Noto Sans Malayalam'");
    expect(buildThemeCss(theme, 'en')).not.toContain('Noto Sans');
  });

  it('strips characters that could break out of the style tag (defence in depth)', () => {
    const evil = { ...theme, colors: { ...theme.colors, primary: 'red;}</style><script>x</script>' } };
    const css = buildThemeCss(evil);
    expect(css).not.toContain('<');
    expect(css.match(/}/g)?.length).toBe(1);
  });
});
