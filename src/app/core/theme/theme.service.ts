import { DOCUMENT, Injectable, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import type { Language, ShopConfig } from '../config/shop-config.model';
import { localize } from '../config/shop-config.model';

type ThemeConfig = ShopConfig['theme'];

/** Fallback fonts that cover Tamil and Malayalam scripts. */
const SCRIPT_FONTS: Partial<Record<Language, { family: string; href: string }>> = {
  ta: {
    family: 'Noto Sans Tamil',
    href: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Tamil:wght@400;500;700&display=swap',
  },
  ml: {
    family: 'Noto Sans Malayalam',
    href: 'https://fonts.googleapis.com/css2?family=Noto+Sans+Malayalam:wght@400;500;700&display=swap',
  },
};

/**
 * Builds the :root design-token block from a theme config. Pure + exported for
 * tests. Inputs are already allow-list validated by the zod schema; the extra
 * character strip below is defence in depth against "</style>" injection.
 */
export function buildThemeCss(theme: ThemeConfig, lang: Language = 'en'): string {
  const safe = (v: string) => v.replace(/[^A-Za-z0-9#%(),./ \-]/g, '');
  const c = theme.colors;
  const script = SCRIPT_FONTS[lang]?.family;
  const scriptFallback = script ? `'${script}', ` : '';
  const vars: Record<string, string> = {
    '--primary': c.primary,
    '--primary-contrast': c.primaryContrast,
    '--accent': c.accent,
    '--accent-contrast': c.accentContrast,
    '--background': c.background,
    '--surface': c.surface,
    '--text': c.text,
    '--text-muted': c.textMuted,
    '--border': c.border,
    '--success': c.success,
    '--warning': c.warning,
    '--danger': c.danger,
    '--radius': theme.radius,
    '--radius-button': theme.buttonRadius ?? theme.radius,
    // Layout Layer token names (PROJECT_GUIDE.md §5a). Same values, so skins written
    // against the TenantConfig spec and the Tailwind utilities always agree.
    '--color-primary': c.primary,
    '--color-accent': c.accent,
    '--color-bg': c.background,
    '--color-surface': c.surface,
    '--radius-card': theme.radius,
    '--radius-btn': theme.buttonRadius ?? theme.radius,
  };
  const body = Object.entries(vars)
    .map(([k, v]) => `${k}:${safe(v)};`)
    .join('');
  const heading = `'${safe(theme.fonts.heading)}', ${scriptFallback}ui-serif, Georgia, serif`;
  const bodyFont = `'${safe(theme.fonts.body)}', ${scriptFallback}ui-sans-serif, system-ui, sans-serif`;
  const fonts = `--shop-font-heading:${heading};--shop-font-body:${bodyFont};--font-heading:${heading};--font-body:${bodyFont};`;
  return `:root{${body}${fonts}}`;
}

/**
 * Applies the shop's look to the document: CSS tokens, fonts, favicon, title,
 * meta. Works identically during SSR (so the first paint is already branded)
 * and in the browser (when the language changes).
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly doc = inject(DOCUMENT);
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);

  apply(cfg: ShopConfig, lang: Language): void {
    this.upsertStyle('angadi-theme', buildThemeCss(cfg.theme, lang));
    this.upsertLink('angadi-favicon', 'icon', cfg.branding.faviconUrl);
    if (cfg.theme.fonts.googleFontsHref) {
      this.upsertLink('angadi-fonts', 'stylesheet', cfg.theme.fonts.googleFontsHref);
    }
    const script = SCRIPT_FONTS[lang];
    if (script) {
      this.upsertLink('angadi-script-font', 'stylesheet', script.href);
    } else {
      this.doc.getElementById('angadi-script-font')?.remove();
    }

    this.doc.documentElement.lang = lang;
    this.title.setTitle(localize(cfg.seo.title, lang));
    this.meta.updateTag({ name: 'description', content: localize(cfg.seo.description, lang) });
    this.meta.updateTag({ name: 'theme-color', content: cfg.theme.colors.primary });
    this.meta.updateTag({ property: 'og:title', content: localize(cfg.seo.title, lang) });
    this.meta.updateTag({ property: 'og:description', content: localize(cfg.seo.description, lang) });
    if (cfg.branding.ogImageUrl) {
      this.meta.updateTag({ property: 'og:image', content: cfg.branding.ogImageUrl });
    }
  }

  private upsertStyle(id: string, css: string): void {
    let el = this.doc.getElementById(id) as HTMLStyleElement | null;
    if (!el) {
      el = this.doc.createElement('style');
      el.id = id;
      this.doc.head.appendChild(el);
    }
    el.textContent = css;
  }

  private upsertLink(id: string, rel: string, href: string): void {
    let el = this.doc.getElementById(id) as HTMLLinkElement | null;
    if (!el) {
      el = this.doc.createElement('link');
      el.id = id;
      this.doc.head.appendChild(el);
    }
    el.rel = rel;
    el.href = href;
  }
}
