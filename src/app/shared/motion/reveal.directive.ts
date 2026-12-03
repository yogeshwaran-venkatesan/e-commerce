import { DestroyRef, Directive, ElementRef, afterNextRender, inject, input } from '@angular/core';

/**
 * Subtle GSAP entrance for a section: children marked `data-reveal` rise and
 * fade in (staggered) the first time the section scrolls into view.
 *
 *   <section appReveal> <h2 data-reveal>…</h2> <div data-reveal>…</div> </section>
 *
 * Browser-only and lazy: GSAP is imported on first use, nothing runs during SSR,
 * content is fully visible without JS, and `prefers-reduced-motion` disables it.
 * Elements already on screen at load are animated immediately (no flash: they
 * start from their rendered state only after GSAP has set the "from" values in
 * the same frame).
 */
@Directive({ selector: '[appReveal]' })
export class RevealDirective {
  /** Vertical travel in px. */
  readonly revealDistance = input(16);
  readonly revealStagger = input(0.07);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    afterNextRender(() => {
      const el = this.host.nativeElement;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
      const observer = new IntersectionObserver(
        async (entries) => {
          if (!entries.some((e) => e.isIntersecting)) return;
          observer.disconnect();
          const targets = el.querySelectorAll<HTMLElement>('[data-reveal]');
          if (!targets.length) return;
          const { gsap } = await import('gsap');
          gsap.from(targets, {
            y: this.revealDistance(),
            opacity: 0,
            duration: 0.6,
            stagger: this.revealStagger(),
            ease: 'power2.out',
            clearProps: 'transform,opacity',
          });
        },
        { rootMargin: '0px 0px -10% 0px' },
      );
      observer.observe(el);
      this.destroyRef.onDestroy(() => observer.disconnect());
    });
  }
}
