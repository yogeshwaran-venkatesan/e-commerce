import { Injectable, inject } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import type { LocalizedText, ShopConfig } from '../../../core/config/shop-config.model';
import { POLICY_BODY_MAX, POLICY_SLUGS, POLICY_TITLE_MAX, isPolicySlug, type PolicySlug } from '../../../core/content/policy-text';
import { AdminContext, type ApiResult } from './admin-context';

export type PageStatus = 'not_started' | 'draft' | 'published';

export interface AdminPageSummary {
  slug: PolicySlug;
  status: PageStatus;
  updatedAt: string | null;
}

export interface AdminPage {
  slug: PolicySlug;
  title: LocalizedText | null;
  body: LocalizedText | null;
  isPublished: boolean;
  updatedAt: string | null;
}

/** Problems with a page draft before saving (keys under adminPost.pages.*). Pure. */
export function pageDraftIssues(title: LocalizedText | null, body: LocalizedText | null): string[] {
  const out: string[] = [];
  if (!title?.en?.trim()) out.push('titleRequired');
  if (!body?.en?.trim()) out.push('bodyRequired');
  for (const l of ['en', 'ta', 'ml'] as const) {
    if ((title?.[l] ?? '').length > POLICY_TITLE_MAX || (body?.[l] ?? '').length > POLICY_BODY_MAX) {
      out.push('tooLong');
      break;
    }
  }
  return out;
}

/** Trims every language and drops empty ones (English stays). */
function clean(v: LocalizedText | null): LocalizedText {
  const out: Record<string, string> = { en: (v?.en ?? '').trim() };
  for (const l of ['ta', 'ml'] as const) if (v?.[l]?.trim()) out[l] = v[l]!.trim();
  return out as LocalizedText;
}

type Row = { slug: string; title: LocalizedText; body?: LocalizedText; is_published: boolean; updated_at: string | null };

/**
 * The shop's policy pages for the OWNER (shop_pages; RLS: owners write, admins read drafts).
 * Written directly through the signed-in owner's database client.
 */
@Injectable({ providedIn: 'root' })
export class AdminPagesService {
  private readonly ctx = inject(AdminContext);
  private readonly auth = inject(AuthService);

  /** The shop's current config (fresh from the database, for the starter templates). */
  async shopConfig(): Promise<ShopConfig | null> {
    const { data, error } = await (await this.ctx.db()).from('shops').select('config').eq('id', this.ctx.shopId()).single();
    return error || !data?.config ? null : (data.config as ShopConfig);
  }

  /** All five pages with their state, in the fixed order. */
  async list(): Promise<ApiResult<AdminPageSummary[]>> {
    const { data, error } = await (await this.ctx.db()).from('shop_pages').select('slug, is_published, updated_at').eq('shop_id', this.ctx.shopId());
    if (error) return { ok: false, error: AdminContext.errorCode(error) };
    const rows = new Map((data as Row[]).map((r) => [r.slug, r]));
    return {
      ok: true,
      data: POLICY_SLUGS.map((slug) => {
        const r = rows.get(slug);
        return { slug, status: !r ? 'not_started' : r.is_published ? 'published' : 'draft', updatedAt: r?.updated_at ?? null };
      }),
    };
  }

  async get(slug: PolicySlug): Promise<ApiResult<AdminPage>> {
    const { data, error } = await (await this.ctx.db())
      .from('shop_pages')
      .select('slug, title, body, is_published, updated_at')
      .eq('shop_id', this.ctx.shopId())
      .eq('slug', slug)
      .maybeSingle();
    if (error) return { ok: false, error: AdminContext.errorCode(error) };
    const r = data as Row | null;
    return { ok: true, data: { slug, title: r?.title ?? null, body: r?.body ?? null, isPublished: r?.is_published ?? false, updatedAt: r?.updated_at ?? null } };
  }

  async save(slug: PolicySlug, page: { title: LocalizedText | null; body: LocalizedText | null; isPublished: boolean }): Promise<ApiResult<AdminPage>> {
    if (!isPolicySlug(slug) || pageDraftIssues(page.title, page.body).length) return { ok: false, error: 'INVALID_INPUT' };
    // Update first, insert when the page doesn't exist yet (no upsert: the owner may update only
    // title / body / is_published / updated_by — the column grants of shop_pages).
    const db = await this.ctx.db();
    const fields = { title: clean(page.title), body: clean(page.body), is_published: page.isPublished, updated_by: this.auth.user()?.id ?? null };
    const cols = 'slug, title, body, is_published, updated_at';
    const upd = await db.from('shop_pages').update(fields).eq('shop_id', this.ctx.shopId()).eq('slug', slug).select(cols);
    let data: unknown = upd.data?.[0] ?? null;
    let error = upd.error;
    if (!error && !data) {
      const ins = await db.from('shop_pages').insert({ shop_id: this.ctx.shopId(), slug, ...fields }).select(cols).single();
      data = ins.data;
      error = ins.error;
    }
    if (error) return { ok: false, error: AdminContext.errorCode(error) };
    const r = data as Row;
    return { ok: true, data: { slug, title: r.title, body: r.body ?? null, isPublished: r.is_published, updatedAt: r.updated_at } };
  }
}
