import { Injectable, inject } from '@angular/core';
import type { LocalizedText } from '../../../core/config/shop-config.model';
import { cleanLocalized, paiseToRupees, rupeesToPaise } from '../ui/admin-ui';
import { AdminContext, type ApiResult } from './admin-context';
import { prepareImage, removeShopImages, uploadShopImage } from './media';

/*
 * Coupons, banners (owner only — RLS: coupons_owner_write / banners_owner_write) and review
 * moderation (owner + staff — reviews_admin_moderate / reviews_admin_delete). Every query is
 * filtered by the current shop. The checks below mirror the database CHECK constraints so the
 * form can explain a problem before the database refuses it.
 */

// ── dates ─────────────────────────────────────────────────────────────────────
/** "2026-12-31" → ISO timestamp at the start (or, for an end date, the end) of that local day. */
export function dateInputToIso(value: string, endOfDay = false): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '');
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + (endOfDay ? 1 : 0));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** ISO timestamp → "YYYY-MM-DD" in local time (an end timestamp shows the last day it is valid). */
export function isoToDateInput(iso: string | null | undefined, endOfDay = false): string {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const d = new Date(endOfDay ? t - 1 : t);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Where a start/end window stands right now. */
export function scheduleState(startsAt: string | null, endsAt: string | null, now = Date.now()): 'live' | 'scheduled' | 'ended' {
  if (endsAt && new Date(endsAt).getTime() <= now) return 'ended';
  if (startsAt && new Date(startsAt).getTime() > now) return 'scheduled';
  return 'live';
}

// ── coupons ───────────────────────────────────────────────────────────────────
export const COUPON_CODE_RE = /^[A-Z0-9_-]{3,30}$/;

export interface Coupon {
  id: string;
  code: string;
  description: LocalizedText | null;
  discountType: 'percent' | 'flat';
  /** percent: 1–100; flat: paise. */
  discountValue: number;
  minOrder: number;
  maxDiscount: number | null;
  startsAt: string | null;
  endsAt: string | null;
  usageLimit: number | null;
  usedCount: number;
  isPublic: boolean;
  isActive: boolean;
}

/** What the coupon form edits (amounts in rupees, dates as YYYY-MM-DD). */
export interface CouponForm {
  code: string;
  description: LocalizedText | null;
  discountType: 'percent' | 'flat';
  value: string;
  minOrder: string;
  maxDiscount: string;
  startDate: string;
  endDate: string;
  usageLimit: string;
  isPublic: boolean;
  isActive: boolean;
}

export type CouponField = 'code' | 'value' | 'minOrder' | 'maxDiscount' | 'endDate' | 'usageLimit';
/** Field → error key (adminMarketing.coupons.errors.<key>). */
export type CouponErrors = Partial<Record<CouponField, string>>;

export interface CouponRowInput {
  code: string;
  description: LocalizedText | null;
  discount_type: 'percent' | 'flat';
  discount_value: number;
  min_order: number;
  max_discount: number | null;
  starts_at: string | null;
  ends_at: string | null;
  usage_limit: number | null;
  is_public: boolean;
  is_active: boolean;
}

export function emptyCouponForm(): CouponForm {
  return {
    code: '',
    description: null,
    discountType: 'percent',
    value: '',
    minOrder: '0',
    maxDiscount: '',
    startDate: '',
    endDate: '',
    usageLimit: '',
    isPublic: false,
    isActive: true,
  };
}

export function couponToForm(c: Coupon): CouponForm {
  return {
    code: c.code,
    description: c.description,
    discountType: c.discountType,
    value: c.discountType === 'percent' ? String(c.discountValue) : paiseToRupees(c.discountValue),
    minOrder: paiseToRupees(c.minOrder),
    maxDiscount: paiseToRupees(c.maxDiscount),
    startDate: isoToDateInput(c.startsAt),
    endDate: isoToDateInput(c.endsAt, true),
    usageLimit: c.usageLimit === null ? '' : String(c.usageLimit),
    isPublic: c.isPublic,
    isActive: c.isActive,
  };
}

/** Coupon codes are typed by shoppers: upper case, no spaces. */
export function normalizeCouponCode(code: string): string {
  return code.toUpperCase().replace(/\s+/g, '');
}

/** Validates the form against the database rules; returns the row to save or the errors. */
export function validateCoupon(f: CouponForm): { row: CouponRowInput | null; errors: CouponErrors } {
  const errors: CouponErrors = {};
  const code = normalizeCouponCode(f.code);
  if (!COUPON_CODE_RE.test(code)) errors.code = 'code';

  let value: number | null = null;
  if (f.discountType === 'percent') {
    const s = f.value.trim();
    value = /^\d{1,3}$/.test(s) ? Number(s) : null;
    if (value === null || value < 1 || value > 100) errors.value = 'percent';
  } else {
    value = rupeesToPaise(f.value);
    if (!value || value <= 0) errors.value = 'flat';
  }

  const minOrder = f.minOrder.trim() === '' ? 0 : rupeesToPaise(f.minOrder);
  if (minOrder === null) errors.minOrder = 'amount';

  let maxDiscount: number | null = null;
  if (f.discountType === 'percent' && f.maxDiscount.trim() !== '') {
    maxDiscount = rupeesToPaise(f.maxDiscount);
    if (!maxDiscount || maxDiscount <= 0) errors.maxDiscount = 'amount';
  }

  const startsAt = f.startDate ? dateInputToIso(f.startDate) : null;
  const endsAt = f.endDate ? dateInputToIso(f.endDate, true) : null;
  if ((f.startDate && !startsAt) || (f.endDate && !endsAt)) errors.endDate = 'date';
  else if (startsAt && endsAt && endsAt <= startsAt) errors.endDate = 'endBeforeStart';

  let usageLimit: number | null = null;
  if (f.usageLimit.trim() !== '') {
    const s = f.usageLimit.trim();
    usageLimit = /^\d{1,7}$/.test(s) ? Number(s) : null;
    if (!usageLimit) errors.usageLimit = 'usageLimit';
  }

  if (Object.keys(errors).length) return { row: null, errors };
  return {
    row: {
      code,
      description: cleanLocalized(f.description),
      discount_type: f.discountType,
      discount_value: value!,
      min_order: minOrder!,
      max_discount: maxDiscount,
      starts_at: startsAt,
      ends_at: endsAt,
      usage_limit: usageLimit,
      is_public: f.isPublic,
      is_active: f.isActive,
    },
    errors,
  };
}

// ── banners ───────────────────────────────────────────────────────────────────
export type BannerPlacement = 'hero' | 'offer' | 'strip';
export const BANNER_PLACEMENTS: BannerPlacement[] = ['hero', 'offer', 'strip'];

/** Same patterns as the banners table CHECKs. */
export const BANNER_LINK_RE = /^(\/[A-Za-z0-9._~/?=&%-]*|https:\/\/[^\s"'<>]+)$/;
export const BANNER_IMAGE_RE = /^(\/[A-Za-z0-9._~/-]+|https:\/\/[^\s"'<>]+)$/;

export interface Banner {
  id: string;
  placement: BannerPlacement;
  title: LocalizedText;
  subtitle: LocalizedText | null;
  imageUrl: string | null;
  linkUrl: string | null;
  sortOrder: number;
  isActive: boolean;
  startsAt: string | null;
  endsAt: string | null;
}

export interface BannerRowInput {
  placement: BannerPlacement;
  title: LocalizedText;
  subtitle: LocalizedText | null;
  image_url: string | null;
  link_url: string | null;
  sort_order: number;
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
}

// ── reviews ───────────────────────────────────────────────────────────────────
export type ReviewFilter = 'all' | 'published' | 'hidden';

export interface AdminReview {
  id: string;
  rating: number;
  title: string | null;
  body: string | null;
  isPublished: boolean;
  createdAt: string;
  productName: LocalizedText | null;
  customerName: string | null;
}

interface CouponDbRow {
  id: string;
  code: string;
  description: LocalizedText | null;
  discount_type: 'percent' | 'flat';
  discount_value: number;
  min_order: number;
  max_discount: number | null;
  starts_at: string | null;
  ends_at: string | null;
  usage_limit: number | null;
  used_count: number;
  is_public: boolean;
  is_active: boolean;
}
interface BannerDbRow {
  id: string;
  placement: BannerPlacement;
  title: LocalizedText;
  subtitle: LocalizedText | null;
  image_url: string | null;
  link_url: string | null;
  sort_order: number;
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
}
type One<T> = T | T[] | null;
interface ReviewDbRow {
  id: string;
  rating: number;
  title: string | null;
  body: string | null;
  is_published: boolean;
  created_at: string;
  products: One<{ name: LocalizedText | null }>;
  customers: One<{ full_name: string | null }>;
}
const one = <T>(v: One<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);

const COUPON_SELECT =
  'id, code, description, discount_type, discount_value, min_order, max_discount, starts_at, ends_at, usage_limit, used_count, is_public, is_active';
const BANNER_SELECT = 'id, placement, title, subtitle, image_url, link_url, sort_order, is_active, starts_at, ends_at';

@Injectable({ providedIn: 'root' })
export class AdminMarketing {
  private readonly ctx = inject(AdminContext);

  private fail<T>(error: { message?: string; code?: string } | null | undefined): ApiResult<T> {
    return { ok: false, error: AdminContext.errorCode(error) };
  }

  // coupons
  async listCoupons(): Promise<ApiResult<Coupon[]>> {
    try {
      const { data, error } = await (await this.ctx.db())
        .from('coupons')
        .select(COUPON_SELECT)
        .eq('shop_id', this.ctx.shopId())
        .order('created_at', { ascending: false });
      if (error) return this.fail(error);
      return {
        ok: true,
        data: (data as CouponDbRow[]).map((r) => ({
          id: r.id,
          code: r.code,
          description: r.description,
          discountType: r.discount_type,
          discountValue: r.discount_value,
          minOrder: r.min_order,
          maxDiscount: r.max_discount,
          startsAt: r.starts_at,
          endsAt: r.ends_at,
          usageLimit: r.usage_limit,
          usedCount: r.used_count,
          isPublic: r.is_public,
          isActive: r.is_active,
        })),
      };
    } catch {
      return { ok: false, error: 'NETWORK' };
    }
  }

  /** Creates (id null) or updates a coupon. */
  async saveCoupon(id: string | null, row: CouponRowInput): Promise<ApiResult<string>> {
    return this.write('coupons', id, row);
  }

  async setCouponActive(id: string, isActive: boolean): Promise<ApiResult<string>> {
    return this.write('coupons', id, { is_active: isActive });
  }

  async deleteCoupon(id: string): Promise<ApiResult<null>> {
    return this.remove('coupons', id);
  }

  // banners
  async listBanners(): Promise<ApiResult<Banner[]>> {
    try {
      const { data, error } = await (await this.ctx.db())
        .from('banners')
        .select(BANNER_SELECT)
        .eq('shop_id', this.ctx.shopId())
        .order('placement')
        .order('sort_order')
        .order('created_at');
      if (error) return this.fail(error);
      return {
        ok: true,
        data: (data as BannerDbRow[]).map((r) => ({
          id: r.id,
          placement: r.placement,
          title: r.title,
          subtitle: r.subtitle,
          imageUrl: r.image_url,
          linkUrl: r.link_url,
          sortOrder: r.sort_order,
          isActive: r.is_active,
          startsAt: r.starts_at,
          endsAt: r.ends_at,
        })),
      };
    } catch {
      return { ok: false, error: 'NETWORK' };
    }
  }

  async saveBanner(id: string | null, row: BannerRowInput): Promise<ApiResult<string>> {
    return this.write('banners', id, row);
  }

  async setBannerActive(id: string, isActive: boolean): Promise<ApiResult<string>> {
    return this.write('banners', id, { is_active: isActive });
  }

  /** Writes new sort_order values (0, 1, 2 …) for one placement, in the given order. */
  async reorderBanners(ids: string[]): Promise<ApiResult<null>> {
    for (let i = 0; i < ids.length; i++) {
      const r = await this.write('banners', ids[i], { sort_order: i });
      if (!r.ok) return r;
    }
    return { ok: true, data: null };
  }

  /** Deletes the banner, then its uploaded image (other URLs are left alone). */
  async deleteBanner(banner: Banner): Promise<ApiResult<null>> {
    const r = await this.remove('banners', banner.id);
    if (r.ok && banner.imageUrl) await this.removeBannerImage(banner.imageUrl);
    return r;
  }

  /** Checks, re-encodes (max 2000 px) and uploads a banner photo; returns its public URL. */
  async uploadBannerImage(file: File): Promise<ApiResult<string>> {
    const prepared = await prepareImage(file, 2000);
    if (!prepared.ok) return prepared;
    try {
      return await uploadShopImage(await this.ctx.db(), this.ctx.shopId()!, 'banners', prepared.data);
    } catch {
      return { ok: false, error: 'UPLOAD_FAILED' };
    }
  }

  /** Best effort: removes one of this shop's uploaded banner files. */
  async removeBannerImage(url: string): Promise<void> {
    const shopId = this.ctx.shopId();
    if (!shopId) return;
    try {
      await removeShopImages(await this.ctx.db(), shopId, [url]);
    } catch {
      /* best effort */
    }
  }

  // reviews
  async listReviews(filter: ReviewFilter, page: number, pageSize: number): Promise<ApiResult<{ items: AdminReview[]; total: number }>> {
    try {
      let q = (await this.ctx.db())
        .from('reviews')
        .select('id, rating, title, body, is_published, created_at, products(name), customers(full_name)', { count: 'exact' })
        .eq('shop_id', this.ctx.shopId())
        .order('created_at', { ascending: false })
        .range(page * pageSize, page * pageSize + pageSize - 1);
      if (filter !== 'all') q = q.eq('is_published', filter === 'published');
      const { data, error, count } = await q;
      if (error) return this.fail(error);
      return {
        ok: true,
        data: {
          total: count ?? 0,
          items: (data as unknown as ReviewDbRow[]).map((r) => ({
            id: r.id,
            rating: r.rating,
            title: r.title,
            body: r.body,
            isPublished: r.is_published,
            createdAt: r.created_at,
            productName: one(r.products)?.name ?? null,
            customerName: one(r.customers)?.full_name ?? null,
          })),
        },
      };
    } catch {
      return { ok: false, error: 'NETWORK' };
    }
  }

  async setReviewPublished(id: string, isPublished: boolean): Promise<ApiResult<string>> {
    return this.write('reviews', id, { is_published: isPublished });
  }

  async deleteReview(id: string): Promise<ApiResult<null>> {
    return this.remove('reviews', id);
  }

  // helpers
  /** Insert (id null) or update; an update that matches no row (RLS) is FORBIDDEN, not success. */
  private async write(table: 'coupons' | 'banners' | 'reviews', id: string | null, values: object): Promise<ApiResult<string>> {
    const shopId = this.ctx.shopId();
    if (!shopId) return { ok: false, error: 'UNKNOWN' };
    try {
      const db = await this.ctx.db();
      const { data, error } = id
        ? await db.from(table).update(values).eq('shop_id', shopId).eq('id', id).select('id')
        : await db
            .from(table)
            .insert({ ...values, shop_id: shopId })
            .select('id');
      if (error) return this.fail(error);
      const rows = data as { id: string }[] | null;
      if (!rows?.length) return { ok: false, error: 'FORBIDDEN' };
      return { ok: true, data: rows[0].id };
    } catch {
      return { ok: false, error: 'NETWORK' };
    }
  }

  private async remove(table: 'coupons' | 'banners' | 'reviews', id: string): Promise<ApiResult<null>> {
    const shopId = this.ctx.shopId();
    if (!shopId) return { ok: false, error: 'UNKNOWN' };
    try {
      const { data, error } = await (await this.ctx.db()).from(table).delete().eq('shop_id', shopId).eq('id', id).select('id');
      if (error) return this.fail(error);
      if (!(data as unknown[] | null)?.length) return { ok: false, error: 'FORBIDDEN' };
      return { ok: true, data: null };
    } catch {
      return { ok: false, error: 'NETWORK' };
    }
  }
}
