import { DestroyRef, afterNextRender, computed, inject, signal, type Signal } from '@angular/core';

/**
 * Tiny headless carousel for promo banners: current index, next/prev/goTo and a
 * browser-only autoplay that pauses on hover/focus and never runs for
 * `prefers-reduced-motion`. SSR always renders slide 0 (no hydration mismatch).
 * Create in an injection context (component field initializer).
 */
export function createCarousel(count: Signal<number>, intervalMs = 6000) {
  const index = signal(0);
  const paused = signal(false);
  const current = computed(() => (count() ? Math.min(index(), count() - 1) : 0));
  let timer: ReturnType<typeof setInterval> | null = null;

  const goTo = (i: number) => {
    const n = count();
    if (n) index.set(((i % n) + n) % n);
  };

  afterNextRender(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    timer = setInterval(() => {
      if (!paused() && count() > 1 && document.visibilityState === 'visible') goTo(current() + 1);
    }, intervalMs);
  });
  inject(DestroyRef).onDestroy(() => {
    if (timer) clearInterval(timer);
  });

  return {
    current,
    goTo,
    next: () => goTo(current() + 1),
    prev: () => goTo(current() - 1),
    pause: () => paused.set(true),
    resume: () => paused.set(false),
  };
}
