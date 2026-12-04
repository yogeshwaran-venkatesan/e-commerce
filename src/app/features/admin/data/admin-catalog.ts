import { Injectable, inject } from '@angular/core';
import type { LocalizedText } from '../../../core/config/shop-config.model';
import { AdminContext, type ApiResult } from './admin-context';
import type { StockUnit } from './admin-stock';
import { removeShopImages } from './media';

/**
 * Catalog data for the admin panel (products, variants, stock, photos, categories).
 * Shop admins (owner and staff) read/write these tables directly; RLS limits every query to
 * their own shop, and every query here filters by shop_id as well. Products are saved through
 * admin_save_product (one transaction: product + variants + stock + photos).
 */

export const PRODUCT_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,118}[a-z0-9]$/;
export const CATEGORY_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,78}[a-z0-9]$/;
export const SKU_RE = /^[A-Za-z0-9._-]{1,64}$/;
export const HSN_RE = /^[0-9]{4,8}$/;
export const GST_RATES = [0, 0.25, 1.5, 3, 5, 12, 18, 28, 40] as const;
export const MAX_VARIANTS = 100;
export const MAX_IMAGES_PER_PRODUCT = 20;
export const PRODUCTS_PAGE_SIZE = 20;

export interface AdminCategory {
  id: string;
  parentId: string | null;
  slug: string;
  name: LocalizedText;
  sortOrder: number;
  isActive: boolean;
}

export interface CategoryInput {
  id: string | null;
  parentId: string | null;
  slug: string;
  name: LocalizedText;
  sortOrder: number;
  isActive: boolean;
}

export interface AdminProductRow {
  id: string;
  slug: string;
  name: LocalizedText;
  price: number;
  isActive: boolean;
  categoryId: string | null;
  thumbnail: string | null;
  /** How stock is counted: pieces per variant, or one loose pool in grams / ml. */
  stockUnit: StockUnit;
  /** Pieces: total across active variants. Loose: the pool in grams / ml. */
  stock: number;
  /** Pieces: some active variant is at or below its threshold. Loose: the pool is at or below its threshold. */
  lowStock: boolean;
  /** Nothing the website can sell (pieces: 0; loose: pool at or below the reserve). */
  outOfStock: boolean;
  variantCount: number;
}

export interface AdminVariant {
  id: string;
  sku: string;
  options: Record<string, string>;
  price: number | null;
  isActive: boolean;
  quantity: number;
  lowStockThreshold: number;
  /** Loose products: grams / ml per pack. */
  packSize: number | null;
  barcode: string | null;
}

/** The stock pool of a loose product (grams / ml). */
export interface LooseStock {
  quantity: number;
  reserve: number;
  lowStockThreshold: number;
}

export interface AdminImage {
  url: string;
  alt: LocalizedText | null;
}

export interface AdminProduct {
  id: string;
  categoryId: string | null;
  slug: string;
  name: LocalizedText;
  description: LocalizedText | null;
  price: number;
  compareAtPrice: number | null;
  hsnCode: string | null;
  gstRate: number;
  isActive: boolean;
  isFeatured: boolean;
  isNew: boolean;
  isOnSale: boolean;
  stockUnit: StockUnit;
  /** The item code in the shop's billing software (matches stock updates). */
  billingCode: string | null;
  /** Loose products only. */
  loose: LooseStock | null;
  variants: AdminVariant[];
  images: AdminImage[];
}

/** The JSON admin_save_product expects (see its header comment in 20261206000100_stock_sync.sql). */
export interface SaveProductPayload {
  id: string | null;
  shop_id: string;
  category_id: string | null;
  slug: string;
  name: LocalizedText;
  description: LocalizedText | null;
  price: number;
  compare_at_price: number | null;
  hsn_code: string | null;
  gst_rate: number;
  is_active: boolean;
  is_featured: boolean;
  is_new: boolean;
  is_on_sale: boolean;
  stock_unit: StockUnit;
  billing_code: string | null;
  /** Grams / ml; only for loose products (null for pieces). */
  loose: { quantity: number; reserve: number; low_stock_threshold: number } | null;
  variants: {
    id: string | null;
    sku: string;
    barcode: string | null;
    options: Record<string, string>;
    price: number | null;
    is_active: boolean;
    /** Pieces only (ignored for loose packs). */
    quantity: number;
    low_stock_threshold: number;
    /** Loose only: grams / ml per pack (required). */
    pack_size: number | null;
  }[];
  images: { url: string; alt: LocalizedText | null }[];
}

type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const one = <T>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

/** Search text for ilike: letters (any script, with their vowel signs), digits and single spaces only. */
export function productSearchTerm(q: string): string {
  return q
    .replace(/[^\p{L}\p{M}\p{N} ]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .slice(0, 60);
}

/** A PostgREST unique violation on a slug column → SLUG_TAKEN; otherwise the shared code. */
function catalogErrorCode(error: { message?: string; code?: string; details?: string } | null): string {
  if (error?.code === '23505' && /slug/i.test(`${error.message ?? ''} ${error.details ?? ''}`)) return 'SLUG_TAKEN';
  return AdminContext.errorCode(error);
}

/** The full message for SKU_TAKEN:<sku> errors (errorCode keeps only the code). */
export function takenSku(error: { message?: string } | null | undefined): string | null {
  const m = /SKU_TAKEN:([A-Za-z0-9._-]{1,64})/.exec(error?.message ?? '');
  return m ? m[1] : null;
}

/** The barcode in BARCODE_TAKEN:<barcode> errors. */
export function takenBarcode(error: { message?: string } | null | undefined): string | null {
  const m = /BARCODE_TAKEN:([A-Za-z0-9-]{4,64})/.exec(error?.message ?? '');
  return m ? m[1] : null;
}

const asUnit = (v: unknown): StockUnit => (v === 'g' || v === 'ml' ? v : 'piece');

function toCategory(r: Row): AdminCategory {
  return {
    id: str(r['id']),
    parentId: (r['parent_id'] as string | null) ?? null,
    slug: str(r['slug']),
    name: r['name'] as LocalizedText,
    sortOrder: Number(r['sort_order'] ?? 0),
    isActive: r['is_active'] !== false,
  };
}

@Injectable({ providedIn: 'root' })
export class AdminCatalogService {
  private readonly ctx = inject(AdminContext);

  /**
   * Fire-and-forget: sends "back in stock" messages for alerts whose variant has stock again
   * (stock-alerts Edge Function). Called after a product is saved; errors are ignored.
   */
  sendStockAlerts(): void {
    const shopId = this.ctx.shopId();
    if (shopId) void this.ctx.invoke('stock-alerts', { shopId }).catch(() => undefined);
  }

  // ── categories ──────────────────────────────────────────────────────────────
  async categories(): Promise<ApiResult<AdminCategory[]>> {
    const { data, error } = await (await this.ctx.db())
      .from('categories')
      .select('id, parent_id, slug, name, sort_order, is_active')
      .eq('shop_id', this.ctx.shopId())
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true });
    if (error) return { ok: false, error: AdminContext.errorCode(error) };
    return { ok: true, data: (data as Row[]).map(toCategory) };
  }

  async saveCategory(c: CategoryInput): Promise<ApiResult<AdminCategory>> {
    const db = await this.ctx.db();
    const row = { parent_id: c.parentId, slug: c.slug, name: c.name, sort_order: c.sortOrder, is_active: c.isActive };
    const cols = 'id, parent_id, slug, name, sort_order, is_active';
    const { data, error } = c.id
      ? await db.from('categories').update(row).eq('shop_id', this.ctx.shopId()).eq('id', c.id).select(cols).maybeSingle()
      : await db.from('categories').insert({ ...row, shop_id: this.ctx.shopId() }).select(cols).maybeSingle();
    if (error) return { ok: false, error: catalogErrorCode(error) };
    if (!data) return { ok: false, error: 'FORBIDDEN' };
    return { ok: true, data: toCategory(data as Row) };
  }

  /** Products in it keep existing (category_id → null); sub-categories move to the top level. */
  async deleteCategory(id: string): Promise<ApiResult<null>> {
    const { error } = await (await this.ctx.db()).from('categories').delete().eq('shop_id', this.ctx.shopId()).eq('id', id);
    return error ? { ok: false, error: AdminContext.errorCode(error) } : { ok: true, data: null };
  }

  // ── products list ───────────────────────────────────────────────────────────
  async products(opts: { search: string; categoryId: string | null; status: 'all' | 'active' | 'hidden'; page: number }): Promise<ApiResult<{ rows: AdminProductRow[]; total: number }>> {
    const size = PRODUCTS_PAGE_SIZE;
    let q = (await this.ctx.db())
      .from('products')
      .select(
        'id, slug, name, price, is_active, category_id, created_at, stock_unit, product_images(url, sort_order), ' +
          'product_variants(id, is_active, inventory(quantity, low_stock_threshold)), product_stock(quantity, reserve, low_stock_threshold)',
        { count: 'exact' },
      )
      .eq('shop_id', this.ctx.shopId())
      .order('created_at', { ascending: false })
      .range(opts.page * size, opts.page * size + size - 1);
    if (opts.categoryId) q = q.eq('category_id', opts.categoryId);
    if (opts.status !== 'all') q = q.eq('is_active', opts.status === 'active');
    const term = productSearchTerm(opts.search);
    if (term) q = q.ilike('search_text', `%${term}%`);
    const { data, error, count } = await q;
    if (error) return { ok: false, error: AdminContext.errorCode(error) };
    const rows = (data as unknown as Row[]).map((r): AdminProductRow => {
      const images = ((r['product_images'] ?? []) as Row[]).slice().sort((a, b) => Number(a['sort_order']) - Number(b['sort_order']));
      const variants = (r['product_variants'] ?? []) as Row[];
      const stockUnit = asUnit(r['stock_unit']);
      let stock = 0;
      let lowStock = false;
      let outOfStock: boolean;
      if (stockUnit === 'piece') {
        for (const v of variants) {
          if (v['is_active'] === false) continue;
          const inv = one(v['inventory'] as Row | Row[] | null);
          const qty = Number(inv?.['quantity'] ?? 0);
          stock += qty;
          if (qty <= Number(inv?.['low_stock_threshold'] ?? 5)) lowStock = true;
        }
        outOfStock = stock === 0;
      } else {
        const pool = one(r['product_stock'] as Row | Row[] | null);
        stock = Number(pool?.['quantity'] ?? 0);
        lowStock = stock <= Number(pool?.['low_stock_threshold'] ?? 1000);
        outOfStock = stock <= Number(pool?.['reserve'] ?? 0);
      }
      return {
        id: str(r['id']),
        slug: str(r['slug']),
        name: r['name'] as LocalizedText,
        price: Number(r['price'] ?? 0),
        isActive: r['is_active'] !== false,
        categoryId: (r['category_id'] as string | null) ?? null,
        thumbnail: images.length ? str(images[0]['url']) : null,
        stockUnit,
        stock,
        lowStock,
        outOfStock,
        variantCount: variants.length,
      };
    });
    return { ok: true, data: { rows, total: count ?? 0 } };
  }

  async setProductActive(id: string, active: boolean): Promise<ApiResult<null>> {
    const { data, error } = await (await this.ctx.db())
      .from('products')
      .update({ is_active: active })
      .eq('shop_id', this.ctx.shopId())
      .eq('id', id)
      .select('id');
    if (error) return { ok: false, error: AdminContext.errorCode(error) };
    return (data as Row[]).length ? { ok: true, data: null } : { ok: false, error: 'FORBIDDEN' };
  }

  /** Deletes the product (variants, stock and photo rows cascade), then its photo files. */
  async deleteProduct(id: string): Promise<ApiResult<null>> {
    const db = await this.ctx.db();
    const shopId = this.ctx.shopId();
    if (!shopId) return { ok: false, error: 'FORBIDDEN' };
    const imgs = await db.from('product_images').select('url').eq('shop_id', shopId).eq('product_id', id);
    if (imgs.error) return { ok: false, error: AdminContext.errorCode(imgs.error) };
    const { data, error } = await db.from('products').delete().eq('shop_id', shopId).eq('id', id).select('id');
    if (error) return { ok: false, error: AdminContext.errorCode(error) };
    if (!(data as Row[]).length) return { ok: false, error: 'FORBIDDEN' };
    await removeShopImages(db, shopId, (imgs.data as Row[]).map((r) => str(r['url'])));
    return { ok: true, data: null };
  }

  // ── product editor ──────────────────────────────────────────────────────────
  async product(id: string): Promise<ApiResult<AdminProduct | null>> {
    const { data, error } = await (await this.ctx.db())
      .from('products')
      .select(
        'id, category_id, slug, name, description, price, compare_at_price, hsn_code, gst_rate, is_active, is_featured, is_new, is_on_sale, stock_unit, billing_code, ' +
          'product_images(url, alt, sort_order), product_variants(id, sku, barcode, pack_size, options, price, is_active, sort_order, inventory(quantity, low_stock_threshold)), ' +
          'product_stock(quantity, reserve, low_stock_threshold)',
      )
      .eq('shop_id', this.ctx.shopId())
      .eq('id', id)
      .maybeSingle();
    if (error) return { ok: false, error: AdminContext.errorCode(error) };
    if (!data) return { ok: true, data: null };
    const r = data as unknown as Row;
    const variants = ((r['product_variants'] ?? []) as Row[])
      .slice()
      .sort((a, b) => Number(a['sort_order']) - Number(b['sort_order']))
      .map((v): AdminVariant => {
        const inv = one(v['inventory'] as Row | Row[] | null);
        return {
          id: str(v['id']),
          sku: str(v['sku']),
          options: (v['options'] ?? {}) as Record<string, string>,
          price: v['price'] === null || v['price'] === undefined ? null : Number(v['price']),
          isActive: v['is_active'] !== false,
          quantity: Number(inv?.['quantity'] ?? 0),
          lowStockThreshold: Number(inv?.['low_stock_threshold'] ?? 5),
          packSize: v['pack_size'] === null || v['pack_size'] === undefined ? null : Number(v['pack_size']),
          barcode: (v['barcode'] as string | null) ?? null,
        };
      });
    const stockUnit = asUnit(r['stock_unit']);
    const pool = one(r['product_stock'] as Row | Row[] | null);
    const images = ((r['product_images'] ?? []) as Row[])
      .slice()
      .sort((a, b) => Number(a['sort_order']) - Number(b['sort_order']))
      .map((i): AdminImage => ({ url: str(i['url']), alt: (i['alt'] as LocalizedText | null) ?? null }));
    return {
      ok: true,
      data: {
        id: str(r['id']),
        categoryId: (r['category_id'] as string | null) ?? null,
        slug: str(r['slug']),
        name: r['name'] as LocalizedText,
        description: (r['description'] as LocalizedText | null) ?? null,
        price: Number(r['price'] ?? 0),
        compareAtPrice: r['compare_at_price'] === null || r['compare_at_price'] === undefined ? null : Number(r['compare_at_price']),
        hsnCode: (r['hsn_code'] as string | null) ?? null,
        gstRate: Number(r['gst_rate'] ?? 0),
        isActive: r['is_active'] !== false,
        isFeatured: r['is_featured'] === true,
        isNew: r['is_new'] === true,
        isOnSale: r['is_on_sale'] === true,
        stockUnit,
        billingCode: (r['billing_code'] as string | null) ?? null,
        loose:
          stockUnit === 'piece'
            ? null
            : {
                quantity: Number(pool?.['quantity'] ?? 0),
                reserve: Number(pool?.['reserve'] ?? 0),
                lowStockThreshold: Number(pool?.['low_stock_threshold'] ?? 1000),
              },
        variants,
        images,
      },
    };
  }

  /** One transaction; returns the product id. On SKU_TAKEN / BARCODE_TAKEN, `issues` holds the SKU / barcode. */
  async saveProduct(p: Omit<SaveProductPayload, 'shop_id'>): Promise<ApiResult<string>> {
    const payload: SaveProductPayload = { ...p, shop_id: this.ctx.shopId() ?? '' };
    const { data, error } = await (await this.ctx.db()).rpc('admin_save_product', { p: payload });
    if (error) {
      const code = AdminContext.errorCode(error);
      const taken = code === 'SKU_TAKEN' ? takenSku(error) : code === 'BARCODE_TAKEN' ? takenBarcode(error) : null;
      return { ok: false, error: code, issues: taken ? [taken] : undefined };
    }
    return { ok: true, data: String(data) };
  }
}
