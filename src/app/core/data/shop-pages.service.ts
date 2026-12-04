import { Injectable, inject } from '@angular/core';
import type { LocalizedText } from '../config/shop-config.model';
import { ShopConfigService } from '../config/shop-config.service';
import { SupabaseService } from '../supabase/supabase.service';
import { POLICY_SLUGS, isPolicySlug, type PolicySlug } from '../content/policy-text';

export interface PublishedPageLink {
  slug: PolicySlug;
  title: LocalizedText;
}

export interface PublishedPage extends PublishedPageLink {
  body: LocalizedText;
  updatedAt: string | null;
}

type Row = { slug: string; title: LocalizedText; body?: LocalizedText; updated_at?: string | null };

/**
 * The shop's PUBLISHED policy pages (shop_pages; RLS lets everyone read published pages of an
 * active shop). Always filtered by is_published too: a signed-in admin may read drafts through
 * RLS, and the storefront must never show them.
 */
@Injectable({ providedIn: 'root' })
export class ShopPagesService {
  private readonly supabase = inject(SupabaseService);
  private readonly shop = inject(ShopConfigService);

  /** Published pages (slug + title), in the fixed order terms, privacy, refund, shipping, about. */
  async listPublished(): Promise<PublishedPageLink[]> {
    const { data, error } = await (await this.supabase.db())
      .from('shop_pages')
      .select('slug, title')
      .eq('shop_id', this.shop.requireShopId())
      .eq('is_published', true);
    if (error) throw error;
    return (data as Row[])
      .filter((r) => isPolicySlug(r.slug))
      .map((r) => ({ slug: r.slug as PolicySlug, title: r.title }))
      .sort((a, b) => POLICY_SLUGS.indexOf(a.slug) - POLICY_SLUGS.indexOf(b.slug));
  }

  async getPublished(slug: PolicySlug): Promise<PublishedPage | null> {
    const { data, error } = await (await this.supabase.db())
      .from('shop_pages')
      .select('slug, title, body, updated_at')
      .eq('shop_id', this.shop.requireShopId())
      .eq('slug', slug)
      .eq('is_published', true)
      .maybeSingle();
    if (error) throw error;
    const r = data as Row | null;
    return r ? { slug, title: r.title, body: r.body ?? { en: '' }, updatedAt: r.updated_at ?? null } : null;
  }
}
