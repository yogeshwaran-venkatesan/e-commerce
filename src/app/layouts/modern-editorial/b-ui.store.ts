import { Injectable, signal } from '@angular/core';

/**
 * UI state shared inside Layout B: the header's search overlay and menu panel can
 * be opened from the header itself or from the detail page's editorial bar, and
 * the detail page switches the header to its dark "editorial" tone.
 */
@Injectable({ providedIn: 'root' })
export class BUiStore {
  readonly searchOpen = signal(false);
  readonly menuOpen = signal(false);
  /** True while a page wants the dark (primary) header — the product detail page. */
  readonly darkHeader = signal(false);

  openSearch(): void {
    this.menuOpen.set(false);
    this.searchOpen.set(true);
  }

  openMenu(): void {
    this.searchOpen.set(false);
    this.menuOpen.set(true);
  }

  closeAll(): void {
    this.searchOpen.set(false);
    this.menuOpen.set(false);
  }
}
