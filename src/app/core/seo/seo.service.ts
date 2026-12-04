import { DOCUMENT, DestroyRef, Injectable, effect, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { NavigationEnd, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { filter } from 'rxjs';
import { RUNTIME_CONFIG } from '../config/runtime-config';
import { ShopConfigService } from '../config/shop-config.service';
import { localize } from '../config/shop-config.model';
import { LanguageService } from '../i18n/language.service';
import type { Category, Product } from '../models/catalog';
import {
  type Crumb,
  type JsonLd,
  absoluteUrl,
  breadcrumbJsonLd,
  canonicalUrl,
  normalizeOrigin,
  organizationJsonLd,
  productJsonLd,
  serializeJsonLd,
} from './seo-builders';

const LD_ORG = 'angadi-ld-org';
const LD_PAGE = 'angadi-ld-page';
const CANONICAL = 'angadi-canonical';

/**
 * Page-level SEO on top of ThemeService's shop-level tags (PROJECT_GUIDE.md §5, §16):
 *  • site-wide Store/LocalBusiness JSON-LD from shop config;
 *  • <link rel="canonical"> + og:url on every navigation (absolute, shop host, no tracking params);
 *  • per-product and per-list title/description/og/twitter tags and Product/BreadcrumbList JSON-LD,
 *    set by the page containers (features/storefront/pages) — never by the skins.
 * Works the same during SSR (so crawlers and WhatsApp previews get it) and in the browser.
 * JSON-LD is data, not script: browsers never execute it, so the CSP is unaffected, and
 * serializeJsonLd() escapes `<` so content cannot close the tag.
 */
@Injectable({ providedIn: 'root' })
export class SeoService {
  private readonly doc = inject(DOCUMENT);
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly shop = inject(ShopConfigService);
  private readonly language = inject(LanguageService);
  private readonly runtime = inject(RUNTIME_CONFIG);

  private readonly origin = normalizeOrigin(this.runtime.publicOrigin || (this.doc.defaultView?.location?.origin ?? ''));
  private readonly shopParam = this.runtime.shopParam ?? null;
  /** True while a page (product/list) owns title/description/og tags. */
  private pageOwnsMeta = false;
  private started = false;

  constructor() {
    // Site-wide Store JSON-LD; follows the language. Shop-level og:image made absolute when no page owns it.
    effect(() => {
      const cfg = this.shop.config();
      const lang = this.language.current();
      if (!cfg) return;
      this.setJsonLd(LD_ORG, this.origin ? organizationJsonLd(cfg, this.origin, lang, this.url('/')) : null);
      if (!this.pageOwnsMeta) this.shopLevelSocialTags();
    });
  }

  /** Start canonical tracking. Call once at boot (app initializer). */
  init(): void {
    if (this.started) return;
    this.started = true;
    this.updateCanonical(this.router.url);
    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => this.updateCanonical(e.urlAfterRedirects));
  }

  /** Absolute canonical URL for a site path ('' when the origin is unknown). */
  url(path: string): string {
    return canonicalUrl({ origin: this.origin, url: path, shopParam: this.shopParam }) ?? '';
  }

  /** Product page: title, description, og/twitter tags, Product + BreadcrumbList JSON-LD. */
  setProduct(product: Product): void {
    const cfg = this.shop.config();
    if (!cfg) return;
    this.pageOwnsMeta = true;
    const lang = this.language.current();
    const brand = localize(cfg.name, lang);
    const name = localize(product.name, lang);
    const description = (localize(product.description ?? undefined, lang) || localize(cfg.seo.description, lang)).slice(0, 160);
    const url = this.url(`/products/${product.slug}`);
    const image = absoluteUrl(this.origin, product.images[0]?.url ?? product.image?.url) ?? absoluteUrl(this.origin, cfg.branding.ogImageUrl);

    this.title.setTitle(`${name} | ${brand}`);
    this.meta.updateTag({ name: 'description', content: description });
    this.socialTags({ title: `${name} | ${brand}`, description, image, type: 'product' });

    if (!this.origin) return this.setJsonLd(LD_PAGE, null);
    const crumbs: Crumb[] = [{ name: this.t('storefront.nav.home'), url: this.url('/') }];
    if (product.category) {
      crumbs.push({ name: localize(product.category.name, lang), url: this.url(`/products?category=${product.category.slug}`) });
    } else {
      crumbs.push({ name: this.t('storefront.nav.allProducts'), url: this.url('/products') });
    }
    crumbs.push({ name, url });
    this.setJsonLd(LD_PAGE, [productJsonLd(product, { origin: this.origin, lang, shopName: brand, url }), breadcrumbJsonLd(crumbs)]);
  }

  /** Product list page: title + description for the category (or all products) and a BreadcrumbList. */
  setList(category: Category | null): void {
    const cfg = this.shop.config();
    if (!cfg) return;
    this.pageOwnsMeta = true;
    const lang = this.language.current();
    const brand = localize(cfg.name, lang);
    const allProducts = this.t('storefront.nav.allProducts');
    const heading = category ? localize(category.name, lang) : allProducts;
    const description = (localize(category?.description ?? undefined, lang) || localize(cfg.seo.description, lang)).slice(0, 160);

    this.title.setTitle(`${heading} | ${brand}`);
    this.meta.updateTag({ name: 'description', content: description });
    this.socialTags({
      title: `${heading} | ${brand}`,
      description,
      image: absoluteUrl(this.origin, category?.imageUrl) ?? absoluteUrl(this.origin, cfg.branding.ogImageUrl),
      type: 'website',
    });

    if (!this.origin) return this.setJsonLd(LD_PAGE, null);
    const crumbs: Crumb[] = [
      { name: this.t('storefront.nav.home'), url: this.url('/') },
      { name: allProducts, url: this.url('/products') },
    ];
    if (category) crumbs.push({ name: heading, url: this.url(`/products?category=${category.slug}`) });
    this.setJsonLd(LD_PAGE, breadcrumbJsonLd(crumbs));
  }

  /** A simple content page (e.g. a policy page): "<title> | <shop>", description and og/twitter tags. */
  setPage(heading: string, description: string): void {
    const cfg = this.shop.config();
    if (!cfg) return;
    this.pageOwnsMeta = true;
    const lang = this.language.current();
    const title = `${heading} | ${localize(cfg.name, lang)}`;
    const desc = (description.replace(/\s+/g, ' ').trim() || localize(cfg.seo.description, lang)).slice(0, 160);
    this.title.setTitle(title);
    this.meta.updateTag({ name: 'description', content: desc });
    this.socialTags({ title, description: desc, image: absoluteUrl(this.origin, cfg.branding.ogImageUrl), type: 'website' });
    this.setJsonLd(LD_PAGE, null);
  }

  /** A page that set its own tags is leaving: back to the shop-level title, description and og tags. */
  resetPage(): void {
    this.pageOwnsMeta = false;
    this.setJsonLd(LD_PAGE, null);
    const cfg = this.shop.config();
    if (!cfg) return;
    const lang = this.language.current();
    this.title.setTitle(localize(cfg.seo.title, lang));
    this.meta.updateTag({ name: 'description', content: localize(cfg.seo.description, lang) });
    this.shopLevelSocialTags();
  }

  /** Convenience for page containers: reset when the page is destroyed. */
  resetOnDestroy(destroyRef: DestroyRef): void {
    destroyRef.onDestroy(() => this.resetPage());
  }

  private shopLevelSocialTags(): void {
    const cfg = this.shop.config();
    if (!cfg) return;
    const lang = this.language.current();
    this.socialTags({
      title: localize(cfg.seo.title, lang),
      description: localize(cfg.seo.description, lang),
      image: absoluteUrl(this.origin, cfg.branding.ogImageUrl),
      type: 'website',
    });
  }

  private socialTags(t: { title: string; description: string; image: string | null; type: 'website' | 'product' }): void {
    const cfg = this.shop.config();
    this.meta.updateTag({ property: 'og:type', content: t.type });
    this.meta.updateTag({ property: 'og:title', content: t.title });
    this.meta.updateTag({ property: 'og:description', content: t.description });
    if (cfg) this.meta.updateTag({ property: 'og:site_name', content: localize(cfg.name, this.language.current()) });
    if (t.image) this.meta.updateTag({ property: 'og:image', content: t.image });
    else this.meta.removeTag("property='og:image'");
    this.meta.updateTag({ name: 'twitter:card', content: t.image ? 'summary_large_image' : 'summary' });
    this.meta.updateTag({ name: 'twitter:title', content: t.title });
    this.meta.updateTag({ name: 'twitter:description', content: t.description });
    if (t.image) this.meta.updateTag({ name: 'twitter:image', content: t.image });
    else this.meta.removeTag("name='twitter:image'");
  }

  private updateCanonical(routerUrl: string): void {
    const href = canonicalUrl({ origin: this.origin, url: routerUrl, shopParam: this.shopParam });
    let link = this.doc.getElementById(CANONICAL) as HTMLLinkElement | null;
    if (!href) {
      link?.remove();
      this.meta.removeTag("property='og:url'");
      return;
    }
    if (!link) {
      link = this.doc.createElement('link');
      link.id = CANONICAL;
      link.rel = 'canonical';
      this.doc.head.appendChild(link);
    }
    link.setAttribute('href', href);
    this.meta.updateTag({ property: 'og:url', content: href });
  }

  private setJsonLd(id: string, data: JsonLd | JsonLd[] | null): void {
    let el = this.doc.getElementById(id);
    if (!data) {
      el?.remove();
      return;
    }
    if (!el) {
      el = this.doc.createElement('script');
      el.id = id;
      el.setAttribute('type', 'application/ld+json');
      this.doc.head.appendChild(el);
    }
    el.textContent = serializeJsonLd(data);
  }

  private t(key: string): string {
    const value = this.translate.instant(key);
    return typeof value === 'string' ? value : key;
  }
}
