import { computed, inject } from '@angular/core';
import { ShopConfigService } from '../../core/config/shop-config.service';
import { LanguageService } from '../../core/i18n/language.service';
import type { Category, ProductSummary } from '../../core/models/catalog';

/**
 * Layout F data helpers — everything comes from shop config / catalog data, never
 * from copy in code. Create in an injection context.
 */
export function createFData() {
  const shop = inject(ShopConfigService);
  const language = inject(LanguageService);

  /** Delivery time shown on cards: the first shipping option's description (e.g. "20–30 minutes"). */
  const eta = computed(() => {
    const opt = shop.config()?.shipping.options.find((o) => o.description) ?? null;
    return opt ? language.text(opt.description) : null;
  });

  /** Shipping options as ETA pills: label + description. */
  const etaPills = computed(() =>
    (shop.config()?.shipping.options ?? []).map((o) => ({
      id: o.id,
      label: language.text(o.label),
      detail: o.description ? language.text(o.description) : null,
    })),
  );

  /** Lazy OpenStreetMap embed for the shop location (null when the shop has no geo). */
  const map = computed(() => {
    const geo = shop.config()?.contact.geo;
    if (!geo) return null;
    const dLat = 0.012;
    const dLng = 0.022;
    const bbox = [geo.lng - dLng, geo.lat - dLat, geo.lng + dLng, geo.lat + dLat].map((n) => n.toFixed(5)).join(',');
    return {
      embed: `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${geo.lat.toFixed(5)},${geo.lng.toFixed(5)}`,
      link: `https://www.openstreetmap.org/?mlat=${geo.lat.toFixed(5)}&mlon=${geo.lng.toFixed(5)}#map=15/${geo.lat.toFixed(5)}/${geo.lng.toFixed(5)}`,
    };
  });

  return { eta, etaPills, map };
}

/** Products grouped by their top-level category, in category order (list feed + scroll-spy). */
export function groupByCategory(products: readonly ProductSummary[], categories: readonly Category[]) {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const rootOf = (id: string | null): Category | null => {
    let c = id ? (byId.get(id) ?? null) : null;
    while (c?.parentId && byId.get(c.parentId)) c = byId.get(c.parentId)!;
    return c;
  };
  const groups = new Map<string, { category: Category | null; items: ProductSummary[] }>();
  for (const p of products) {
    const root = rootOf(p.categoryId);
    const key = root?.id ?? '_other';
    if (!groups.has(key)) groups.set(key, { category: root, items: [] });
    groups.get(key)!.items.push(p);
  }
  return [...groups.values()].sort((a, b) => (a.category?.sortOrder ?? 9999) - (b.category?.sortOrder ?? 9999));
}

/**
 * Side dishes / extras offered in the modifier drawer: other single-option, in-stock
 * products from a different category, cheapest first. Each is a real product, so
 * the server prices it at checkout.
 */
export function pickSides(products: readonly ProductSummary[], mainProductId: string, mainCategoryId: string | null, max = 6): ProductSummary[] {
  return products
    .filter(
      (p) =>
        p.id !== mainProductId &&
        p.categoryId !== mainCategoryId &&
        p.variantCount === 1 &&
        !!p.defaultVariant &&
        p.defaultVariant.stock.status !== 'out_of_stock',
    )
    .sort((a, b) => (a.defaultVariant?.price ?? a.price) - (b.defaultVariant?.price ?? b.price))
    .slice(0, max);
}
