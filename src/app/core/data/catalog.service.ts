import { Injectable, inject } from '@angular/core';
import { ShopConfigService } from '../config/shop-config.service';
import { SupabaseService } from '../supabase/supabase.service';
import type { Banner, Category, Page, Product, ProductListQuery, ProductSummary, PublicCoupon, Review } from '../models/catalog';
import {
  searchTerms,
  toBanner,
  toCategory,
  toCoupon,
  toProduct,
  toProductSummary,
  type BannerRow,
  type CategoryRow,
  type CouponRow,
  type ProductRow,
} from './mappers';

/** PostgREST filter: started (or no start) AND not ended (or no end). One `or=` param. */
const liveBetween = (now: string) => `and(or(starts_at.is.null,starts_at.lte."${now}"),or(ends_at.is.null,ends_at.gt."${now}"))`;

const VARIANTS_SELECT = 'product_variants(id, sku, options, price, is_active, sort_order, inventory(quantity, low_stock_threshold))';

/** Grid/list rows: images + variants (default variant, stock badge, quick add). */
const SUMMARY_SELECT =
  'id, slug, name, category_id, price, compare_at_price, is_featured, is_new, is_on_sale, rating_avg, rating_count, created_at, ' +
  'product_images(url, alt, sort_order, variant_id), ' +
  VARIANTS_SELECT;

const DETAIL_SELECT = SUMMARY_SELECT + ', description, categories(slug, name)';

export const DEFAULT_PAGE_SIZE = 24;
export const MAX_PAGE_SIZE = 60;

/**
 * Read-only storefront catalog. Every query is scoped to the current shop
 * (shop_id filter) — RLS additionally limits results to active rows.
 * The single data entry point for product browsing in every storefront skin.
 */
@Injectable({ providedIn: 'root' })
export class CatalogService {
  private readonly supabase = inject(SupabaseService);
  private readonly shop = inject(ShopConfigService);
  private categoriesCache: Promise<Category[]> | null = null;

  private db() {
    return this.supabase.db();
  }

  /** All active categories, sorted. Cached for the lifetime of the app/request. */
  getCategories(): Promise<Category[]> {
    this.categoriesCache ??= (async () => {
      const { data, error } = await (await this.db())
        .from('categories')
        .select('id, slug, parent_id, name, description, image_url, sort_order')
        .eq('shop_id', this.shop.requireShopId())
        .order('sort_order');
      if (error) {
        this.categoriesCache = null;
        throw error;
      }
      return (data as CategoryRow[]).map(toCategory);
    })();
    return this.categoriesCache;
  }

  async listProducts(query: ProductListQuery = {}): Promise<Page<ProductSummary>> {
    const pageSize = Math.min(Math.max(Math.trunc(query.pageSize ?? DEFAULT_PAGE_SIZE), 1), MAX_PAGE_SIZE);
    const page = Math.max(Math.trunc(query.page ?? 1), 1);
    const from = (page - 1) * pageSize;

    let q = (await this.db())
      .from('products')
      .select(SUMMARY_SELECT, { count: 'exact' })
      .eq('shop_id', this.shop.requireShopId())
      .eq('is_active', true);

    if (query.categorySlug) {
      const ids = await this.categoryIdsWithChildren(query.categorySlug);
      if (!ids.length) return { items: [], total: 0, page, pageSize, pageCount: 0 };
      q = q.in('category_id', ids);
    }
    if (query.slugs) {
      const slugs = query.slugs.filter((x) => /^[a-z0-9][a-z0-9-]{0,98}[a-z0-9]$/.test(x)).slice(0, 100);
      if (!slugs.length) return { items: [], total: 0, page, pageSize, pageCount: 0 };
      q = q.in('slug', slugs);
    }
    // Every word must match the product text OR the product's category name (any language),
    // so "mobile" finds everything in "Mobiles & Tablets". Terms are sanitized (no , ( ) * . %).
    const terms = searchTerms(query.search);
    if (terms.length) {
      const categories = await this.getCategories();
      for (const term of terms) {
        const catIds = this.withChildren(
          categories,
          categories.filter((c) => Object.values(c.name ?? {}).some((n) => typeof n === 'string' && n.toLowerCase().includes(term))).map((c) => c.id),
        );
        q = q.or(`search_text.ilike.*${term}*${catIds.length ? `,category_id.in.(${catIds.join(',')})` : ''}`);
      }
    }
    if (Number.isInteger(query.minPrice)) q = q.gte('price', query.minPrice!);
    if (Number.isInteger(query.maxPrice)) q = q.lte('price', query.maxPrice!);
    if (query.featured) q = q.eq('is_featured', true);
    if (query.isNew) q = q.eq('is_new', true);
    if (query.onSale) q = q.eq('is_on_sale', true);

    switch (query.sort ?? 'newest') {
      case 'price_asc':
        q = q.order('price', { ascending: true });
        break;
      case 'price_desc':
        q = q.order('price', { ascending: false });
        break;
      case 'popular':
        q = q.order('rating_count', { ascending: false });
        break;
      case 'rating':
        q = q.order('rating_avg', { ascending: false });
        break;
      default:
        q = q.order('created_at', { ascending: false });
    }
    q = q.order('id').range(from, from + pageSize - 1);

    const { data, error, count } = await q;
    if (error) throw error;
    const total = count ?? 0;
    return {
      items: (data as unknown as ProductRow[]).map(toProductSummary),
      total,
      page,
      pageSize,
      pageCount: Math.ceil(total / pageSize),
    };
  }

  /** Full product with variants, stock and images, or null if not found/inactive. */
  async getProductBySlug(slug: string): Promise<Product | null> {
    if (!/^[a-z0-9-]{1,120}$/.test(slug)) return null;
    const { data, error } = await (await this.db())
      .from('products')
      .select(DETAIL_SELECT)
      .eq('shop_id', this.shop.requireShopId())
      .eq('slug', slug)
      .eq('is_active', true)
      .maybeSingle();
    if (error) throw error;
    return data ? toProduct(data as unknown as ProductRow) : null;
  }

  /** Products (with variants) containing the given variant ids — used to render the cart. */
  async getProductsForVariants(variantIds: string[], opts: { activeOnly?: boolean } = {}): Promise<Product[]> {
    const ids = [...new Set(variantIds)].filter((id) => /^[0-9a-f-]{36}$/i.test(id));
    if (!ids.length) return [];
    const { data: variantRows, error: vErr } = await (await this.db())
      .from('product_variants')
      .select('product_id')
      .eq('shop_id', this.shop.requireShopId())
      .in('id', ids);
    if (vErr) throw vErr;
    const productIds = [...new Set((variantRows as Array<{ product_id: string }>).map((r) => r.product_id))];
    if (!productIds.length) return [];
    let q = (await this.db())
      .from('products')
      .select(DETAIL_SELECT)
      .eq('shop_id', this.shop.requireShopId())
      .in('id', productIds);
    // Shop admins can read inactive products through RLS: "Buy again" must skip them.
    if (opts.activeOnly) q = q.eq('is_active', true);
    const { data, error } = await q;
    if (error) throw error;
    return (data as unknown as ProductRow[]).map(toProduct);
  }

  /** product id → slug for active products (e.g. "Review" links on an order). Max 100 ids. */
  async getProductSlugs(productIds: readonly string[]): Promise<Record<string, string>> {
    const ids = [...new Set(productIds)].filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 100);
    if (!ids.length) return {};
    const { data, error } = await (await this.db())
      .from('products')
      .select('id, slug')
      .eq('shop_id', this.shop.requireShopId())
      .eq('is_active', true)
      .in('id', ids);
    if (error) throw error;
    return Object.fromEntries((data as Array<{ id: string; slug: string }>).map((r) => [r.id, r.slug]));
  }

  async getBanners(placement: Banner['placement'] = 'hero'): Promise<Banner[]> {
    const now = new Date().toISOString();
    const { data, error } = await (await this.db())
      .from('banners')
      .select('id, placement, title, subtitle, image_url, link_url')
      .eq('shop_id', this.shop.requireShopId())
      .eq('placement', placement)
      // RLS shows admins every banner; the storefront must show only live ones (admins browse it too).
      .eq('is_active', true)
      .or(liveBetween(now))
      .order('sort_order');
    if (error) throw error;
    return (data as BannerRow[]).map(toBanner);
  }

  /** Coupons the shop chose to advertise (offers page). Private codes are never listed. */
  async getPublicCoupons(): Promise<PublicCoupon[]> {
    const now = new Date().toISOString();
    const { data, error } = await (await this.db())
      .from('coupons')
      .select('code, description, discount_type, discount_value, min_order, max_discount, ends_at')
      .eq('shop_id', this.shop.requireShopId())
      .eq('is_public', true)
      .eq('is_active', true)
      .or(liveBetween(now))
      .order('min_order');
    if (error) throw error;
    return (data as CouponRow[]).map(toCoupon);
  }

  async getReviews(productId: string, limit = 20): Promise<Review[]> {
    const { data, error } = await (await this.db())
      .from('reviews')
      .select('id, rating, title, body, created_at')
      .eq('shop_id', this.shop.requireShopId())
      .eq('product_id', productId)
      .eq('is_published', true)
      .order('created_at', { ascending: false })
      .limit(Math.min(limit, 50));
    if (error) throw error;
    return (data as Array<{ id: string; rating: number; title: string | null; body: string | null; created_at: string }>).map(
      (r) => ({ id: r.id, rating: r.rating, title: r.title, body: r.body, createdAt: r.created_at }),
    );
  }

  private async categoryIdsWithChildren(slug: string): Promise<string[]> {
    const all = await this.getCategories();
    const root = all.find((c) => c.slug === slug);
    return root ? this.withChildren(all, [root.id]) : [];
  }

  /** The given category ids plus all their descendants. */
  private withChildren(all: Category[], roots: string[]): string[] {
    const ids = [...roots];
    for (let i = 0; i < ids.length; i++) {
      for (const c of all) if (c.parentId === ids[i] && !ids.includes(c.id)) ids.push(c.id);
    }
    return ids;
  }
}
