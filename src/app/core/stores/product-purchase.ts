import { computed, effect, inject, signal, untracked, type Signal } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { ShopConfigService } from '../config/shop-config.service';
import { LanguageService } from '../i18n/language.service';
import type { Product } from '../models/catalog';
import { formatMoney } from '../../shared/pipes/money.pipe';
import { TenantConfigService } from '../tenant/tenant-config.service';
import { CartStore } from './cart.store';
import { findVariant, initialSelection, isOptionAvailable, selectOption, type OptionSelection } from './variant-selection';

/** Option names with translations in `storefront.option.*`; anything else is shown as stored. */
export const KNOWN_OPTIONS: ReadonlySet<string> = new Set([
  'colour',
  'size',
  'weight',
  'storage',
  'connectivity',
  'strap',
  'memory',
  'pack',
  'grind',
  'bundle',
  'frequency',
  'length',
  'volume',
]);

export type StockTone = 'success' | 'warning' | 'danger';

/**
 * Headless "buy box" state for ONE product: option selection → variant → price,
 * stock, quantity, gallery order and add-to-cart. Every skin's detail page (and
 * overlays such as Layout B's quick view and Layout F's modifier drawer) uses this
 * instead of re-implementing the rules, so all layouts behave identically.
 *
 * Create it in an injection context (a component field initializer):
 *   protected readonly buy = createProductPurchase(this.catalog.product);
 */
export function createProductPurchase(source: Signal<Product | null>) {
  const cart = inject(CartStore);
  const shop = inject(ShopConfigService);
  const tenant = inject(TenantConfigService);
  const language = inject(LanguageService);
  const translate = inject(TranslateService);
  const t = (key: string, params?: Record<string, unknown>): string => translate.instant(key, params);

  const selection = signal<OptionSelection>({});
  const quantity = signal(1);
  const activeImage = signal(0);

  const product = source;
  const variant = computed(() => {
    const p = product();
    return p ? findVariant(p.variants, selection()) : null;
  });
  const price = computed(() => variant()?.price ?? product()?.price ?? 0);
  /** Compare-at price only when it is really higher than what the shopper pays. */
  const compareAt = computed(() => {
    const c = product()?.compareAtPrice ?? null;
    return c && c > price() ? c : null;
  });
  const discountPercent = computed(() => {
    const c = compareAt();
    return c ? Math.round(((c - price()) / c) * 100) : null;
  });
  const images = computed(() => {
    const p = product();
    if (!p) return [];
    const v = variant();
    // Variant-specific photos first (e.g. the chosen colour), then the rest.
    return v ? [...p.images.filter((i) => i.variantId === v.id), ...p.images.filter((i) => i.variantId !== v.id)] : p.images;
  });
  const canBuy = computed(() => !!variant() && variant()!.stock.status !== 'out_of_stock');
  const maxQuantity = computed(() => Math.max(1, Math.min(variant()?.stock.quantity ?? 1, 99)));
  const busy = computed(() => !!variant() && cart.busyVariantId() === variant()!.id);
  const justAdded = computed(() => !!variant() && cart.lastAdded()?.variantId === variant()!.id);
  const inCart = computed(() => cart.quantityOf(variant()?.id));

  const stockTone = computed<StockTone>(() => {
    const s = variant()?.stock.status;
    return s === 'in_stock' ? 'success' : s === 'low_stock' ? 'warning' : 'danger';
  });
  const stockText = computed(() => {
    language.current(); // re-evaluate on language change
    const v = variant();
    if (!v) return t('storefront.product.unavailable');
    if (v.stock.status === 'out_of_stock') return t('storefront.product.outOfStock');
    if (v.stock.status === 'low_stock') return t('storefront.product.lowStock', { count: v.stock.quantity });
    return t('storefront.product.inStock');
  });
  const shippingNote = computed(() => {
    const lang = language.current();
    const threshold = shop.config()?.shipping.freeShippingThreshold;
    return threshold ? t('storefront.product.freeShippingAbove', { amount: formatMoney(threshold, lang) }) : null;
  });
  const reviewsOn = computed(() => tenant.features()?.enable_reviews ?? false);

  // New product → reset option choice, quantity and gallery.
  effect(() => {
    const p = product();
    untracked(() => {
      selection.set(p ? initialSelection(p) : {});
      quantity.set(1);
      activeImage.set(0);
    });
  });
  // Different variant → keep the quantity within its stock and show its photo first.
  effect(() => {
    const max = maxQuantity();
    variant();
    untracked(() => {
      if (quantity() > max) quantity.set(max);
      activeImage.set(0);
    });
  });

  return {
    product,
    selection: selection.asReadonly(),
    quantity,
    activeImage,
    variant,
    price,
    compareAt,
    discountPercent,
    images,
    canBuy,
    maxQuantity,
    busy,
    justAdded,
    inCart,
    stockTone,
    stockText,
    shippingNote,
    reviewsOn,
    optionLabel(name: string): string {
      language.current();
      const key = name.toLowerCase();
      return KNOWN_OPTIONS.has(key) ? t(`storefront.option.${key}`) : name.charAt(0).toUpperCase() + name.slice(1);
    },
    isSelected(name: string, value: string): boolean {
      return selection()[name] === value;
    },
    isAvailable(name: string, value: string): boolean {
      const p = product();
      return p ? isOptionAvailable(p.variants, selection(), name, value) : false;
    },
    choose(name: string, value: string): void {
      const p = product();
      if (p) selection.set(selectOption(p.variants, selection(), name, value));
    },
    setQuantity(n: number): void {
      quantity.set(Math.min(Math.max(1, Math.trunc(n)), maxQuantity()));
    },
    /** Adds the chosen variant × quantity. Returns false if nothing could be added. */
    async addToCart(note?: string): Promise<boolean> {
      const v = variant();
      const p = product();
      if (!v || !p || !canBuy()) return false;
      const ok = await cart.add(v.id, quantity(), p.name);
      if (ok && note !== undefined) cart.setNote(v.id, note);
      return ok;
    },
  };
}

export type ProductPurchase = ReturnType<typeof createProductPurchase>;
