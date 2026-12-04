import { Injectable, inject } from '@angular/core';
import { ShopConfigService } from '../config/shop-config.service';
import { SupabaseService } from '../supabase/supabase.service';

/** The signed-in customer's own review of one product. */
export interface MyReview {
  id: string;
  rating: number;
  title: string | null;
  body: string | null;
  isPublished: boolean;
  createdAt: string;
}

/**
 * What the product page offers the shopper (pure mapping, unit-tested):
 *  - off           reviews are switched off for this shop: show nothing
 *  - sign_in       guest: invite them to sign in
 *  - not_purchased signed in, no delivered order with this product: explain who can review
 *  - can_write     verified purchase, no review yet
 *  - can_edit      they already reviewed it (edit / delete)
 */
export type ReviewEligibility = 'off' | 'sign_in' | 'not_purchased' | 'can_write' | 'can_edit';

export function toReviewEligibility(input: { featureOn: boolean; signedIn: boolean; purchased: boolean; mine: MyReview | null }): ReviewEligibility {
  if (!input.featureOn) return 'off';
  if (!input.signedIn) return 'sign_in';
  if (input.mine) return 'can_edit';
  return input.purchased ? 'can_write' : 'not_purchased';
}

export interface ReviewDraft {
  rating: number;
  title: string;
  body: string;
}

export const REVIEW_TITLE_MAX = 120;
export const REVIEW_BODY_MAX = 2000;

const CONTROL_CHARS = new RegExp('[\\u0000-\\u0008\\u000B-\\u001F\\u007F]', 'g');

/** Trims and validates a draft (same limits as the DB). Null when the rating is not 1 to 5. Pure. */
export function cleanReviewDraft(d: ReviewDraft): { rating: number; title: string | null; body: string | null } | null {
  const rating = Math.trunc(Number(d.rating));
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) return null;
  const strip = (s: string) => (s ?? '').replace(CONTROL_CHARS, '').trim();
  const title = strip(d.title).slice(0, REVIEW_TITLE_MAX);
  const body = strip(d.body).slice(0, REVIEW_BODY_MAX);
  return { rating, title: title || null, body: body || null };
}

export type ReviewResult = { ok: true; review: MyReview | null } | { ok: false; error: 'INVALID' | 'NOT_ALLOWED' | 'FAILED' };

type Row = { id: string; rating: number; title: string | null; body: string | null; is_published: boolean; created_at: string };
const SELECT = 'id, rating, title, body, is_published, created_at';
const toMine = (r: Row): MyReview => ({ id: r.id, rating: r.rating, title: r.title, body: r.body, isPublished: r.is_published, createdAt: r.created_at });

/**
 * Verified-purchase reviews by customers. The database enforces the rules (RLS
 * reviews_insert_own: own customer id + has_purchased(); one review per product per
 * customer; owners may edit/delete their own; only admins change visibility).
 */
@Injectable({ providedIn: 'root' })
export class ReviewService {
  private readonly supabase = inject(SupabaseService);
  private readonly shop = inject(ShopConfigService);

  async hasPurchased(productId: string): Promise<boolean> {
    const { data, error } = await (await this.supabase.db()).rpc('has_purchased', { p_product_id: productId });
    if (error) throw error;
    return data === true;
  }

  async getMine(customerId: string, productId: string): Promise<MyReview | null> {
    const { data, error } = await (await this.supabase.db())
      .from('reviews')
      .select(SELECT)
      .eq('shop_id', this.shop.requireShopId())
      .eq('product_id', productId)
      .eq('customer_id', customerId)
      .maybeSingle();
    if (error) throw error;
    return data ? toMine(data as Row) : null;
  }

  /** Creates the review, or updates it when `existingId` is given. */
  async save(customerId: string, productId: string, draft: ReviewDraft, existingId?: string | null): Promise<ReviewResult> {
    const clean = cleanReviewDraft(draft);
    if (!clean) return { ok: false, error: 'INVALID' };
    const db = await this.supabase.db();
    const { data, error } = existingId
      ? await db.from('reviews').update(clean).eq('id', existingId).eq('customer_id', customerId).select(SELECT).single()
      : await db
          .from('reviews')
          .insert({ shop_id: this.shop.requireShopId(), product_id: productId, customer_id: customerId, ...clean })
          .select(SELECT)
          .single();
    if (error) return { ok: false, error: error.code === '42501' ? 'NOT_ALLOWED' : 'FAILED' };
    return { ok: true, review: toMine(data as Row) };
  }

  async remove(customerId: string, reviewId: string): Promise<ReviewResult> {
    const { error } = await (await this.supabase.db()).from('reviews').delete().eq('id', reviewId).eq('customer_id', customerId);
    return error ? { ok: false, error: 'FAILED' } : { ok: true, review: null };
  }
}
