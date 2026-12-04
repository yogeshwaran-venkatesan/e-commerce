/**
 * Database row → domain model mappers (pure; unit-tested).
 * Row shapes mirror the PostgREST selects in the data services.
 */
import type { LocalizedText } from '../config/shop-config.model';
import type { Banner, Category, Product, ProductImage, ProductSummary, ProductVariant, PublicCoupon, StockInfo } from '../models/catalog';
import type { Customer, Order, OrderItem, OrderStatus, OrderSummary, PaymentStatus } from '../models/commerce';
import { effectiveUnitPrice } from '../../../../supabase/functions/_shared/pricing';

// ── row shapes ───────────────────────────────────────────────────────────────
export interface ImageRow {
  url: string;
  alt: LocalizedText | null;
  sort_order: number;
  variant_id?: string | null;
}
export interface InventoryRow {
  quantity: number;
  low_stock_threshold: number;
}
export interface VariantRow {
  id: string;
  sku: string;
  options: Record<string, string> | null;
  price: number | null;
  is_active: boolean;
  sort_order: number;
  /** PostgREST returns the 1:1 inventory as an array or an object depending on detection. */
  inventory: InventoryRow | InventoryRow[] | null;
}
export interface ProductRow {
  id: string;
  slug: string;
  name: LocalizedText;
  description?: LocalizedText | null;
  category_id: string | null;
  price: number;
  compare_at_price: number | null;
  is_featured: boolean;
  is_new: boolean;
  is_on_sale: boolean;
  rating_avg: number | string;
  rating_count: number;
  created_at: string;
  product_images?: ImageRow[] | null;
  product_variants?: VariantRow[] | null;
  categories?: { slug: string; name: LocalizedText } | null;
}
export interface CategoryRow {
  id: string;
  slug: string;
  parent_id: string | null;
  name: LocalizedText;
  description: LocalizedText | null;
  image_url: string | null;
  sort_order: number;
}
export interface BannerRow {
  id: string;
  placement: Banner['placement'];
  title: LocalizedText;
  subtitle: LocalizedText | null;
  image_url: string | null;
  link_url: string | null;
}
export interface CouponRow {
  code: string;
  description: LocalizedText | null;
  discount_type: 'percent' | 'flat';
  discount_value: number;
  min_order: number;
  max_discount: number | null;
  ends_at: string | null;
}
export interface CustomerRow {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
}
export interface OrderRow {
  id: string;
  order_number: string;
  status: OrderStatus;
  payment_status: PaymentStatus;
  subtotal: number;
  discount: number;
  shipping_fee: number;
  total: number;
  coupon_code: string | null;
  shipping_option_id: string;
  shipping_address: Record<string, unknown>;
  tracking: Record<string, unknown> | null;
  created_at: string;
  payment_method?: 'cod' | 'razorpay';
  delivery_slot?: { date: string; start: string; end: string } | null;
  order_items?: Array<{
    id?: string;
    product_id: string | null;
    variant_id: string | null;
    name: LocalizedText;
    sku: string;
    options: Record<string, string> | null;
    unit_price: number;
    quantity: number;
    line_total: number;
  }> | null;
  order_status_history?: Array<{ status: OrderStatus; note: string | null; created_at: string }> | null;
}

// ── mappers ──────────────────────────────────────────────────────────────────
export function toStock(inv: VariantRow['inventory']): StockInfo {
  const row = Array.isArray(inv) ? inv[0] : inv;
  const quantity = row?.quantity ?? 0;
  const lowStockThreshold = row?.low_stock_threshold ?? 0;
  const status = quantity <= 0 ? 'out_of_stock' : quantity <= lowStockThreshold ? 'low_stock' : 'in_stock';
  return { quantity, lowStockThreshold, status };
}

const sortByOrder = <T extends { sort_order: number }>(rows: T[] | null | undefined): T[] =>
  [...(rows ?? [])].sort((a, b) => a.sort_order - b.sort_order);

function toImage(row: ImageRow): ProductImage {
  return { url: row.url, alt: row.alt ?? null, variantId: row.variant_id ?? null };
}

export function discountPercent(price: number, compareAt: number | null): number | null {
  if (!compareAt || compareAt <= price) return null;
  return Math.round(((compareAt - price) / compareAt) * 100);
}

export function toProductSummary(row: ProductRow): ProductSummary {
  const images = sortByOrder(row.product_images);
  const variants = sortByOrder(row.product_variants).filter((v) => v.is_active);
  // Default = first variant that is in stock, else the first one (cards show "out of stock").
  const variantModels = variants.map((v) => toVariant(v, row.price));
  const defaultVariant = variantModels.find((v) => v.stock.status !== 'out_of_stock') ?? variantModels[0] ?? null;
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    categoryId: row.category_id,
    price: row.price,
    compareAtPrice: row.compare_at_price,
    discountPercent: discountPercent(row.price, row.compare_at_price),
    image: images[0] ? toImage(images[0]) : null,
    secondaryImage: images[1] ? toImage(images[1]) : null,
    defaultVariant,
    variantCount: variantModels.length,
    flags: { featured: row.is_featured, new: row.is_new, sale: row.is_on_sale },
    rating: { average: Number(row.rating_avg) || 0, count: row.rating_count ?? 0 },
    createdAt: row.created_at,
  };
}

export function toVariant(row: VariantRow, productPrice: number): ProductVariant {
  return {
    id: row.id,
    sku: row.sku,
    options: row.options ?? {},
    price: effectiveUnitPrice(productPrice, row.price),
    stock: toStock(row.inventory),
  };
}

/** Distinct option values per option name, keeping first-seen order. */
export function optionGroups(variants: ProductVariant[]): Array<{ name: string; values: string[] }> {
  const groups = new Map<string, string[]>();
  for (const v of variants) {
    for (const [name, value] of Object.entries(v.options)) {
      const list = groups.get(name) ?? [];
      if (!list.includes(value)) list.push(value);
      groups.set(name, list);
    }
  }
  return [...groups].map(([name, values]) => ({ name, values }));
}

export function toProduct(row: ProductRow): Product {
  const variants = sortByOrder(row.product_variants)
    .filter((v) => v.is_active)
    .map((v) => toVariant(v, row.price));
  return {
    ...toProductSummary(row),
    description: row.description ?? null,
    images: sortByOrder(row.product_images).map(toImage),
    variants,
    optionGroups: optionGroups(variants),
    category: row.categories ?? null,
  };
}

export function toCategory(row: CategoryRow): Category {
  return {
    id: row.id,
    slug: row.slug,
    parentId: row.parent_id,
    name: row.name,
    description: row.description,
    imageUrl: row.image_url,
    sortOrder: row.sort_order,
  };
}

export function toBanner(row: BannerRow): Banner {
  return {
    id: row.id,
    placement: row.placement,
    title: row.title,
    subtitle: row.subtitle,
    imageUrl: row.image_url,
    linkUrl: row.link_url,
  };
}

export function toCoupon(row: CouponRow): PublicCoupon {
  return {
    code: row.code,
    description: row.description,
    discountType: row.discount_type,
    discountValue: row.discount_value,
    minOrder: row.min_order,
    maxDiscount: row.max_discount,
    endsAt: row.ends_at,
  };
}

export function toCustomer(row: CustomerRow): Customer {
  return { id: row.id, fullName: row.full_name, email: row.email, phone: row.phone };
}

export function toOrderSummary(row: OrderRow): OrderSummary {
  return {
    id: row.id,
    orderNumber: row.order_number,
    status: row.status,
    paymentStatus: row.payment_status,
    total: row.total,
    itemCount: (row.order_items ?? []).reduce((n, i) => n + i.quantity, 0),
    createdAt: row.created_at,
  };
}

export function toOrder(row: OrderRow): Order {
  const items: OrderItem[] = (row.order_items ?? []).map((i) => ({
    ...(i.id ? { id: i.id } : {}),
    productId: i.product_id,
    variantId: i.variant_id,
    name: i.name,
    sku: i.sku,
    options: i.options ?? {},
    unitPrice: i.unit_price,
    quantity: i.quantity,
    lineTotal: i.line_total,
  }));
  return {
    ...toOrderSummary(row),
    paymentMethod: row.payment_method ?? 'razorpay',
    deliverySlot: row.delivery_slot ?? null,
    subtotal: row.subtotal,
    discount: row.discount,
    shippingFee: row.shipping_fee,
    couponCode: row.coupon_code,
    shippingOptionId: row.shipping_option_id,
    shippingAddress: row.shipping_address,
    tracking: row.tracking,
    items,
    history: [...(row.order_status_history ?? [])]
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((h) => ({ status: h.status, note: h.note, createdAt: h.created_at })),
  };
}

/** Makes free-text search safe for a PostgREST ilike filter (strips wildcard/syntax chars). */
export function sanitizeSearch(input: string | undefined | null): string {
  return (input ?? '')
    .toLowerCase()
    .replace(/[%_*\\(),.:"']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

/**
 * Splits a search into match terms: every word must match (so "noise cancelling" finds
 * "Noise-Cancelling …"), a simple English plural is dropped ("phones" → "phone"), very
 * short words are ignored, and at most 5 terms are used. Output is already sanitized.
 */
export function searchTerms(input: string | undefined | null): string[] {
  const words = sanitizeSearch(input)
    .split(' ')
    .map((w) => (w.length > 3 && /[a-z]s$/.test(w) && !w.endsWith('ss') ? w.slice(0, -1) : w))
    .filter((w) => w.length >= 2);
  return [...new Set(words)].slice(0, 5);
}
