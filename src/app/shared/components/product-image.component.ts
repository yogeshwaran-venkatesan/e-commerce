import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { NgOptimizedImage } from '@angular/common';
import { LucideImageOff } from '@lucide/angular';

/** Aspect ratios used by the layouts. Literal class names so Tailwind generates them. */
const RATIOS = {
  square: 'aspect-square',
  portrait: 'aspect-[3/4]',
  landscape: 'aspect-[4/3]',
  video: 'aspect-video',
  wide: 'aspect-[21/9]',
  fill: 'h-full w-full',
} as const;

export type ImageRatio = keyof typeof RATIOS;

/**
 * Every storefront image goes through this component:
 *  • fixed aspect-ratio box → zero layout shift,
 *  • shimmer skeleton until the photo has loaded (fades in, GPU-cheap opacity),
 *  • NgOptimizedImage with the Angadi loader → responsive srcset, lazy by default,
 *    `priority` for the LCP image (hero) adds a preload link during SSR,
 *  • graceful fallback icon when there is no image.
 * The skeleton/fade only starts after hydration, so server HTML always shows the photo.
 */
@Component({
  selector: 'app-product-image',
  imports: [NgOptimizedImage, LucideImageOff],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="overflow-hidden bg-canvas" [class]="boxClass()">
      @if (src(); as url) {
        @if (hydrated() && !loaded()) {
          <div class="skeleton absolute inset-0" aria-hidden="true"></div>
        }
        <img
          #img
          [ngSrc]="url"
          fill
          [sizes]="sizes()"
          [priority]="priority()"
          [alt]="alt()"
          (load)="loaded.set(true)"
          (error)="failed.set(true)"
          class="transition-[opacity,transform] duration-500 ease-out"
          [class]="imgClass()"
          [class.opacity-0]="hydrated() && !loaded()"
        />
        @if (failed()) {
          <div class="absolute inset-0 grid place-items-center text-muted" aria-hidden="true">
            <svg lucideImageOff [size]="28"></svg>
          </div>
        }
      } @else {
        <div class="absolute inset-0 grid place-items-center text-muted" aria-hidden="true">
          <svg lucideImageOff [size]="28"></svg>
        </div>
      }
    </div>
  `,
})
export class ProductImageComponent {
  readonly src = input<string | null | undefined>(null);
  readonly alt = input('');
  readonly ratio = input<ImageRatio>('square');
  /** CSS `sizes` for the responsive srcset, e.g. "(min-width: 1024px) 25vw, 50vw". */
  readonly sizes = input('(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw');
  /** Set for above-the-fold images (hero, first product photo). */
  readonly priority = input(false);
  readonly fit = input<'cover' | 'contain'>('cover');
  /** Extra classes for the box (rounding, borders). */
  readonly boxClassName = input('', { alias: 'boxClass' });
  /** Extra classes for the <img> (hover zoom etc.). */
  readonly imgClassName = input('', { alias: 'imgClass' });

  protected readonly loaded = signal(false);
  protected readonly failed = signal(false);
  protected readonly hydrated = signal(false);
  private readonly img = viewChild<ElementRef<HTMLImageElement>>('img');

  /**
   * The box is `relative` (it anchors the fill image) unless the caller positions it
   * itself — e.g. a hero passes `absolute inset-0`. Never emit both: two position
   * utilities on one element resolve by stylesheet order, not by intent.
   */
  protected readonly boxClass = computed(() => {
    const extra = this.boxClassName();
    const positioned = /(^|\s)(absolute|fixed|sticky)(\s|$)/.test(extra);
    return `${positioned ? '' : 'relative '}${RATIOS[this.ratio()]} ${extra}`.trim();
  });
  protected readonly imgClass = computed(
    () => `${this.fit() === 'contain' ? 'object-contain p-4' : 'object-cover'} ${this.imgClassName()}`.trim(),
  );

  constructor() {
    afterNextRender(() => {
      // The image may have finished loading before hydration attached the (load) listener.
      if (this.img()?.nativeElement.complete) this.loaded.set(true);
      this.hydrated.set(true);
    });
  }
}
