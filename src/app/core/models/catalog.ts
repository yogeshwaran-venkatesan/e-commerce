/**
 * Domain models used by the whole app (storefront skins, admin, future Ionic app).
 * camelCase, money in integer paise, localized text as {en, ta?, ml?}.
 * Built from database rows by core/data/mappers.ts — components never see raw rows.
 */
import type { LocalizedText } from '../config/shop-config.model';

export interface Category {
  id: string;
  slug: string;
  parentId: string | null;
  name: LocalizedText;
  description: LocalizedText | null;
  imageUrl: string | null;
  sortOrder: number;
}

export interface ProductImage {
  url: string;
  alt: LocalizedText | null;
  variantId: string | null;
}

export interface StockInfo {
  quantity: number;
  lowStockThreshold: number;
  status: 'in_stock' | 'low_stock' | 'out_of_stock';
}

export interface ProductVariant {
  id: string;
  sku: string;
  /** e.g. { size: 'M', colour: 'Maroon' } */
  options: Record<string, string>;
  /** Effective unit price in paise (variant override or product price). */
  price: number;
  stock: StockInfo;
}

/** Lightweight product for grids and lists. */
export interface ProductSummary {
  id: string;
  slug: string;
  name: LocalizedText;
  categoryId: string | null;
  price: number;
  compareAtPrice: number | null;
  /** Whole-percent discount vs compareAtPrice, or null. */
  discountPercent: number | null;
  image: ProductImage | null;
  /** Second photo (hover swap in editorial layouts), or null. */
  secondaryImage: ProductImage | null;
  /** First in-stock active variant (else the first active one) — lets list cards add to cart directly. */
  defaultVariant: ProductVariant | null;
  /** Number of active variants. >1 means the shopper should pick options on the detail page. */
  variantCount: number;
  flags: { featured: boolean; new: boolean; sale: boolean };
  rating: { average: number; count: number };
  createdAt: string;
}

/** Full product for the detail page. */
export interface Product extends ProductSummary {
  description: LocalizedText | null;
  images: ProductImage[];
  variants: ProductVariant[];
  /** Option names in display order with their distinct values, e.g. [{name:'size', values:['S','M']}]. */
  optionGroups: Array<{ name: string; values: string[] }>;
  category: { slug: string; name: LocalizedText } | null;
}

export interface Banner {
  id: string;
  placement: 'hero' | 'offer' | 'strip';
  title: LocalizedText;
  subtitle: LocalizedText | null;
  imageUrl: string | null;
  linkUrl: string | null;
}

export interface PublicCoupon {
  code: string;
  description: LocalizedText | null;
  discountType: 'percent' | 'flat';
  discountValue: number;
  minOrder: number;
  maxDiscount: number | null;
  endsAt: string | null;
}

export interface Review {
  id: string;
  rating: number;
  title: string | null;
  body: string | null;
  createdAt: string;
}

export type ProductSort = 'newest' | 'price_asc' | 'price_desc' | 'popular' | 'rating';

export interface ProductListQuery {
  search?: string;
  /** Only these products (e.g. the wishlist). Invalid slugs are ignored; max 100. */
  slugs?: string[];
  categorySlug?: string;
  /** paise */
  minPrice?: number;
  /** paise */
  maxPrice?: number;
  featured?: boolean;
  isNew?: boolean;
  onSale?: boolean;
  sort?: ProductSort;
  /** 1-based */
  page?: number;
  pageSize?: number;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}
