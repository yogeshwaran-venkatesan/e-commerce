import { Injectable, PLATFORM_ID, PendingTasks, TransferState, inject, makeStateKey } from '@angular/core';
import { isPlatformServer } from '@angular/common';

/**
 * Makes store data loaded during SSR available to the browser without a second
 * fetch, so hydration renders exactly what the server rendered (no flicker).
 *
 *  • Server: runs the loader inside a PendingTask (Angular waits for it before
 *    serialising the page) and stores the result in TransferState.
 *  • Browser: the first read of a key takes the transferred value (once);
 *    later reads (client-side navigation) call the loader normally.
 *
 * Supabase uses fetch() directly, so Angular's HttpClient transfer cache does
 * not cover it — this is the equivalent for the stores.
 */
@Injectable({ providedIn: 'root' })
export class SsrDataCache {
  private readonly state = inject(TransferState);
  private readonly tasks = inject(PendingTasks);
  private readonly isServer = isPlatformServer(inject(PLATFORM_ID));

  /**
   * Browser only, synchronous: the value the server rendered with, consumed once.
   * Stores use this to restore SSR data BEFORE the first browser render, so the
   * hydrated DOM matches the server HTML exactly (no "loading" flash, no mismatch).
   * `null` = nothing transferred (a `{ value: null }` hit means "server found nothing").
   */
  take<T>(key: string): { value: T } | null {
    if (this.isServer) return null;
    const stateKey = makeStateKey<T>(`angadi.data.${key}`);
    if (!this.state.hasKey(stateKey)) return null;
    const value = this.state.get(stateKey, null as T);
    this.state.remove(stateKey);
    return { value };
  }

  async get<T>(key: string, load: () => Promise<T>): Promise<T> {
    const hit = this.take<T>(key);
    if (hit) return hit.value;
    const stateKey = makeStateKey<T>(`angadi.data.${key}`);
    const done = this.tasks.add();
    try {
      const value = await load();
      if (this.isServer) this.state.set(stateKey, value);
      return value;
    } finally {
      done();
    }
  }
}
