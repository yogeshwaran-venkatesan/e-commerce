import { Injectable, PLATFORM_ID, computed, effect, inject, signal, untracked } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { AuthService } from '../auth/auth.service';
import { ShopConfigService } from '../config/shop-config.service';
import { CatalogService } from '../data/catalog.service';
import { SupabaseService } from '../supabase/supabase.service';
import type { Product } from '../models/catalog';
import type { CartItem, CartLine } from '../models/commerce';
import { computeTotals, type PricingResult } from '../../../../supabase/functions/_shared/pricing';
import { addToLines, mergeLines, parseStoredLines, setLineQuantity } from './cart-lines';

/**
 * The shopping cart (signals). Storage:
 *  • guest           → localStorage "angadi-cart:<shop>"
 *  • signed-in user  → carts / cart_items tables (RLS: own cart only)
 * On sign-in the guest cart is merged into the server cart.
 *
 * Prices and totals shown here are for DISPLAY: the checkout Edge Function
 * recomputes everything from the database with the same pricing module.
 */
@Injectable({ providedIn: 'root' })
export class CartService {
  private readonly auth = inject(AuthService);
  private readonly shop = inject(ShopConfigService);
  private readonly catalog = inject(CatalogService);
  private readonly supabase = inject(SupabaseService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly _lines = signal<CartLine[]>([]);
  private readonly _products = signal<Map<string, Product>>(new Map()); // keyed by variant id
  private readonly _loading = signal(false);
  private readonly _shippingOptionId = signal<string | null>(null);
  private cartId: string | null = null;
  private syncedCustomerId: string | null = null;

  readonly lines = this._lines.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly count = computed(() => this._lines().reduce((n, l) => n + l.quantity, 0));

  /** Lines enriched with current product data (unknown/removed variants are skipped). */
  readonly items = computed<CartItem[]>(() => {
    const products = this._products();
    const out: CartItem[] = [];
    for (const line of this._lines()) {
      const product = products.get(line.variantId);
      const variant = product?.variants.find((v) => v.id === line.variantId);
      if (!product || !variant) continue;
      // Out-of-stock lines stay visible (stock.status tells the UI); checkout re-checks stock server-side.
      const quantity = line.quantity;
      out.push({
        variantId: variant.id,
        productId: product.id,
        productSlug: product.slug,
        name: product.name,
        sku: variant.sku,
        options: variant.options,
        imageUrl: (product.images.find((i) => i.variantId === variant.id) ?? product.images[0])?.url ?? null,
        unitPrice: variant.price,
        quantity,
        lineTotal: variant.price * quantity,
        stock: variant.stock,
      });
    }
    return out;
  });

  readonly shippingOptions = computed(() => this.shop.config()?.shipping.options ?? []);
  readonly shippingOption = computed(() => {
    const options = this.shippingOptions();
    return options.find((o) => o.id === this._shippingOptionId()) ?? options[0] ?? null;
  });

  /** Display totals (no coupon — coupons are validated server-side at checkout). */
  readonly totals = computed<PricingResult>(() =>
    computeTotals({
      lines: this.items().map((i) => ({ unitPrice: i.unitPrice, quantity: i.quantity })),
      shipping: this.shippingOption(),
      freeShippingThreshold: this.shop.config()?.shipping.freeShippingThreshold ?? null,
    }),
  );

  constructor() {
    if (!this.isBrowser) return;
    this._lines.set(parseStoredLines(this.readStorage()));
    void this.refreshProducts();

    // Switch storage when the customer signs in/out.
    effect(() => {
      const customer = this.auth.customer();
      untracked(() => void this.onCustomerChanged(customer?.id ?? null));
    });
  }

  async add(variantId: string, quantity = 1): Promise<void> {
    const max = this.stockFor(variantId);
    await this.commit(addToLines(this._lines(), variantId, quantity, max));
  }

  /** Adds several lines in one write (Buy again). Each is capped at stock and 99, like add(). */
  async addMany(lines: readonly CartLine[]): Promise<void> {
    if (!lines.length) return;
    await this.commit(lines.reduce((acc, l) => addToLines(acc, l.variantId, l.quantity, this.stockFor(l.variantId)), this._lines()));
  }

  async setQuantity(variantId: string, quantity: number): Promise<void> {
    await this.commit(setLineQuantity(this._lines(), variantId, quantity, this.stockFor(variantId)));
  }

  async remove(variantId: string): Promise<void> {
    await this.commit(setLineQuantity(this._lines(), variantId, 0));
  }

  async clear(): Promise<void> {
    await this.commit([]);
  }

  selectShippingOption(id: string): void {
    if (this.shippingOptions().some((o) => o.id === id)) this._shippingOptionId.set(id);
  }

  // ── internals ──────────────────────────────────────────────────────────────
  private stockFor(variantId: string): number | undefined {
    const v = this._products().get(variantId)?.variants.find((x) => x.id === variantId);
    return v ? Math.max(v.stock.quantity, 1) : undefined;
  }

  private async commit(next: CartLine[]): Promise<void> {
    const prev = this._lines();
    this._lines.set(next);
    if (this.syncedCustomerId) {
      await this.pushToServer(prev, next);
    } else {
      this.writeStorage(next);
    }
    if (next.some((l) => !this._products().has(l.variantId))) await this.refreshProducts();
  }

  private async onCustomerChanged(customerId: string | null): Promise<void> {
    if (customerId === this.syncedCustomerId) return;
    if (!customerId) {
      // Signed out: start a fresh guest cart.
      this.syncedCustomerId = null;
      this.cartId = null;
      this._lines.set([]);
      this.writeStorage([]);
      return;
    }
    this._loading.set(true);
    try {
      const server = await this.loadServerCart(customerId);
      const guest = parseStoredLines(this.readStorage());
      const merged = mergeLines(server, guest);
      this.syncedCustomerId = customerId;
      this._lines.set(merged);
      if (guest.length) {
        await this.pushToServer(server, merged);
        this.writeStorage([]);
      }
      await this.refreshProducts();
    } finally {
      this._loading.set(false);
    }
  }

  private async loadServerCart(customerId: string): Promise<CartLine[]> {
    const shopId = this.shop.requireShopId();
    const db = (await this.supabase.db());
    const found = await db.from('carts').select('id').eq('shop_id', shopId).eq('customer_id', customerId).maybeSingle();
    if (found.error) throw found.error;
    if (found.data) {
      this.cartId = found.data.id as string;
    } else {
      const created = await db.from('carts').insert({ shop_id: shopId, customer_id: customerId }).select('id').single();
      if (created.error) throw created.error;
      this.cartId = created.data.id as string;
    }
    const items = await db.from('cart_items').select('variant_id, quantity').eq('cart_id', this.cartId);
    if (items.error) throw items.error;
    return (items.data as Array<{ variant_id: string; quantity: number }>).map((r) => ({ variantId: r.variant_id, quantity: r.quantity }));
  }

  private async pushToServer(prev: CartLine[], next: CartLine[]): Promise<void> {
    if (!this.cartId) return;
    const db = (await this.supabase.db());
    const shopId = this.shop.requireShopId();
    const removed = prev.filter((p) => !next.some((n) => n.variantId === p.variantId)).map((p) => p.variantId);
    const changed = next.filter((n) => prev.find((p) => p.variantId === n.variantId)?.quantity !== n.quantity);
    if (removed.length) {
      const { error } = await db.from('cart_items').delete().eq('cart_id', this.cartId).in('variant_id', removed);
      if (error) throw error;
    }
    if (changed.length) {
      const { error } = await db.from('cart_items').upsert(
        changed.map((l) => ({ shop_id: shopId, cart_id: this.cartId, variant_id: l.variantId, quantity: l.quantity })),
        { onConflict: 'cart_id,variant_id' },
      );
      if (error) throw error;
    }
  }

  private async refreshProducts(): Promise<void> {
    const ids = this._lines().map((l) => l.variantId);
    if (!ids.length || !this.shop.shopId() || !this.supabase.isConfigured) {
      this._products.set(new Map());
      return;
    }
    const products = await this.catalog.getProductsForVariants(ids);
    const map = new Map<string, Product>();
    for (const p of products) for (const v of p.variants) map.set(v.id, p);
    this._products.set(map);
    // Drop lines whose variant no longer exists or is inactive.
    const valid = this._lines().filter((l) => map.has(l.variantId));
    if (valid.length !== this._lines().length) await this.commit(valid);
  }

  private storageKey(): string {
    return `angadi-cart:${this.shop.slug() ?? 'none'}`;
  }

  private readStorage(): string | null {
    try {
      return localStorage.getItem(this.storageKey());
    } catch {
      return null;
    }
  }

  private writeStorage(lines: CartLine[]): void {
    try {
      localStorage.setItem(this.storageKey(), JSON.stringify(lines));
    } catch {
      /* storage full or blocked — cart still works for this page view */
    }
  }
}
