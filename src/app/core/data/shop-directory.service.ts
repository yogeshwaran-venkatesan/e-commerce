import { Injectable, inject } from '@angular/core';
import type { LocalizedText } from '../config/shop-config.model';
import { SupabaseService } from '../supabase/supabase.service';
import { LAYOUT_PRESET_IDS, type LayoutPreset } from '../tenant/tenant-config';

export interface DirectoryShop {
  slug: string;
  name: LocalizedText;
  preset: LayoutPreset;
  logoUrl: string;
}

interface DirectoryRow {
  slug: string;
  name: LocalizedText | null;
  preset: string | null;
  logo: string | null;
}

/**
 * Lists the active shops on this deployment (shared mode). Used only by the
 * Demo Layout Switcher on showcase deployments. Reads public config fields via
 * JSON paths (RLS: anyone may read active shops), never whole configs.
 */
@Injectable({ providedIn: 'root' })
export class ShopDirectoryService {
  private readonly supabase = inject(SupabaseService);
  private cache: Promise<DirectoryShop[]> | null = null;

  list(): Promise<DirectoryShop[]> {
    if (!this.supabase.isConfigured) return Promise.resolve([]);
    this.cache ??= (async () => {
      const { data, error } = await (await this.supabase.db())
        .from('shops')
        .select('slug, name:config->name, preset:config->layout->>preset, logo:config->branding->>logoUrl')
        .eq('status', 'active')
        .order('slug');
      if (error) {
        this.cache = null;
        throw error;
      }
      return (data as unknown as DirectoryRow[])
        .filter((r) => r.name && r.logo && (LAYOUT_PRESET_IDS as readonly string[]).includes(r.preset ?? ''))
        .map((r) => ({ slug: r.slug, name: r.name!, preset: r.preset as LayoutPreset, logoUrl: r.logo! }));
    })();
    return this.cache;
  }
}
