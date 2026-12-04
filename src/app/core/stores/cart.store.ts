import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { CartService } from '../cart/cart.service';
import { planReorder, type ReorderPlan } from '../cart/reorder';
import { CatalogService } from '../data/catalog.service';
import type { OrderItem } from '../models/commerce';
import type { LocalizedText } from '../config/shop-config.model';
import { ShopConfigService } from '../config/shop-config.service';
import type { ProductSummary } from '../models/catalog';

export type QuickAddResult = 'added' | 'needs_options' | 'unavailable' | 'error';

/** How long "added ✓" feedback stays visible. */
export const ADDED_FEEDBACK_MS = 2500;

/** Longest note a shopper can attach to a cart line (Layout F special notes, Layout E box preferences). */
export const MAX_NOTE_LENGTH = 300;

/** Strips control characters and trims to MAX_NOTE_LENGTH. Notes are plain text, never HTML. */
export function cleanNote(note: string): string {
  // eslint-disable-next-line no-control-regex
  return note.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim().slice(0, MAX_NOTE_LENGTH);
}

/**
 * Headless cart state for every storefront skin (PROJECT_GUIDE.md §5a).
 * A thin facade over CartService (guest localStorage / signed-in server cart),
 * plus UI state skins share: the cart drawer and "just added" feedback.
 *
 * Modifiers: sizes are product variants; extras/sides are separate cart lines
 * (real products, so the server prices them); free-text notes are kept per
 * variant in `notes` (localStorage) and travel with the order in Batch 3.
 */
@Injectable({ providedIn: 'root' })
export class CartStore {
  private readonly cart = inject(CartService);
  private readonly catalog = inject(CatalogService);
  private readonly shop = inject(ShopConfigService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly items = this.cart.items;
  readonly lines = this.cart.lines;
  readonly count = this.cart.count;
  readonly totals = this.cart.totals;
  readonly loading = this.cart.loading;
  readonly shippingOptions = this.cart.shippingOptions;
  readonly shippingOption = this.cart.shippingOption;
  readonly isEmpty = computed(() => this.count() === 0);

  readonly drawerOpen = signal(false);
  /** Variant currently being added/updated (to show a spinner on that button). */
  readonly busyVariantId = signal<string | null>(null);
  /** Last successful add, for toasts / button feedback. `at` changes on every add. */
  readonly lastAdded = signal<{ variantId: string; name: LocalizedText | null; quantity: number; at: number } | null>(null);
  readonly lastError = signal<string | null>(null);
  /** Free-text note per variant id (e.g. "less spicy", box preferences). */
  readonly notes = signal<Record<string, string>>({});

  constructor() {
    if (!this.isBrowser) return;
    try {
      const raw = localStorage.getItem(this.notesKey());
      const parsed: unknown = raw ? JSON.parse(raw) : {};
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const clean: Record<string, string> = {};
        for (const [k, v] of Object.entries(parsed as Record<string, unknown>).slice(0, 50)) {
          if (/^[0-9a-f-]{36}$/i.test(k) && typeof v === 'string' && v) clean[k] = cleanNote(v);
        }
        this.notes.set(clean);
      }
    } catch {
      /* storage blocked or corrupt — start without notes */
    }
  }

  quantityOf(variantId: string | null | undefined): number {
    if (!variantId) return 0;
    return this.lines().find((l) => l.variantId === variantId)?.quantity ?? 0;
  }

  async add(variantId: string, quantity = 1, name: LocalizedText | null = null): Promise<boolean> {
    this.busyVariantId.set(variantId);
    this.lastError.set(null);
    try {
      await this.cart.add(variantId, quantity);
      const at = Date.now();
      this.lastAdded.set({ variantId, name, quantity, at });
      // Feedback is short-lived: clear it unless another add replaced it meanwhile.
      setTimeout(() => {
        if (this.lastAdded()?.at === at) this.lastAdded.set(null);
      }, ADDED_FEEDBACK_MS);
      return true;
    } catch (err) {
      console.error('[CartStore] add failed', err);
      this.lastError.set('ADD_FAILED');
      return false;
    } finally {
      this.busyVariantId.set(null);
    }
  }

  /** One-tap add from a product card. Products with several variants need the detail page. */
  async quickAdd(product: ProductSummary, quantity = 1): Promise<QuickAddResult> {
    const variant = product.defaultVariant;
    if (!variant || variant.stock.status === 'out_of_stock') return 'unavailable';
    if (product.variantCount > 1) return 'needs_options';
    return (await this.add(variant.id, quantity, product.name)) ? 'added' : 'error';
  }

  /**
   * "Buy again": puts an old order's still-available variants back in the cart (current
   * prices and stock, max 99 per line, inactive products/variants skipped), then opens the
   * drawer. Returns the plan so the page can say what could not be added; null on failure.
   */
  async reorder(items: readonly OrderItem[]): Promise<ReorderPlan | null> {
    this.lastError.set(null);
    try {
      const ids = items.map((i) => i.variantId).filter((id): id is string => !!id);
      const products = ids.length ? await this.catalog.getProductsForVariants(ids, { activeOnly: true }) : [];
      const plan = planReorder(items, products, this.lines());
      if (plan.add.length) {
        await this.cart.addMany(plan.add);
        this.openDrawer();
      }
      return plan;
    } catch (err) {
      console.error('[CartStore] reorder failed', err);
      this.lastError.set('REORDER_FAILED');
      return null;
    }
  }

  async setQuantity(variantId: string, quantity: number): Promise<void> {
    if (quantity <= 0) this.setNote(variantId, '');
    this.busyVariantId.set(variantId);
    try {
      await this.cart.setQuantity(variantId, quantity);
    } finally {
      this.busyVariantId.set(null);
    }
  }

  remove(variantId: string): Promise<void> {
    this.setNote(variantId, '');
    return this.cart.remove(variantId);
  }

  clear(): Promise<void> {
    this.notes.set({});
    this.persistNotes();
    return this.cart.clear();
  }

  noteOf(variantId: string | null | undefined): string {
    return variantId ? (this.notes()[variantId] ?? '') : '';
  }

  /** Sets (or with '' removes) the note for a cart line. */
  setNote(variantId: string, note: string): void {
    const clean = cleanNote(note);
    this.notes.update((all) => {
      const next = { ...all };
      if (clean) next[variantId] = clean;
      else delete next[variantId];
      return next;
    });
    this.persistNotes();
  }

  private notesKey(): string {
    return `angadi-cart-notes:${this.shop.config()?.slug ?? 'shop'}`;
  }

  private persistNotes(): void {
    if (!this.isBrowser) return;
    try {
      localStorage.setItem(this.notesKey(), JSON.stringify(this.notes()));
    } catch {
      /* storage full or blocked */
    }
  }

  selectShippingOption(id: string): void {
    this.cart.selectShippingOption(id);
  }

  openDrawer(): void {
    this.drawerOpen.set(true);
  }

  closeDrawer(): void {
    this.drawerOpen.set(false);
  }

  toggleDrawer(): void {
    this.drawerOpen.update((open) => !open);
  }
}
