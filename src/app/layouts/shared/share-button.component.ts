import { ChangeDetectionStrategy, Component, DOCUMENT, ElementRef, PLATFORM_ID, computed, inject, input, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { LucideCopy, LucideMessageCircle, LucideShare2 } from '@lucide/angular';
import { absoluteUrl, whatsappShareLink } from '../../core/stores/share-links';

/**
 * Share a product (every skin's detail page). Uses the device share sheet
 * (`navigator.share`) when there is one; otherwise opens a small menu with
 * "Share on WhatsApp" and "Copy link" (with spoken feedback). The skin styles the
 * trigger via `buttonClass`; the menu uses surface tokens so it reads on dark skins too.
 */
@Component({
  selector: 'app-share-button',
  imports: [TranslatePipe, LucideShare2, LucideMessageCircle, LucideCopy],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'relative inline-flex',
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'open.set(false)',
  },
  template: `
    <button
      type="button"
      [class]="buttonClass()"
      [attr.aria-label]="'engage.share.label' | translate: { name: name() }"
      [attr.aria-expanded]="fallback() ? open() : null"
      [attr.aria-haspopup]="fallback() ? 'menu' : null"
      (click)="share()"
    >
      <svg lucideShare2 [size]="size()" aria-hidden="true"></svg>
      @if (showLabel()) {
        <span>{{ 'engage.share.button' | translate }}</span>
      }
    </button>
    @if (open()) {
      <div class="absolute right-0 top-full z-30 mt-2 w-56 rounded-card border border-line bg-surface p-1.5 text-ink shadow-lg" role="menu">
        <a
          role="menuitem"
          [href]="whatsappHref()"
          target="_blank"
          rel="noopener noreferrer"
          class="flex h-10 items-center gap-2.5 rounded-btn px-3 text-sm font-medium hover:bg-canvas focus-visible:bg-canvas"
          (click)="open.set(false)"
        >
          <svg lucideMessageCircle [size]="17" class="text-success" aria-hidden="true"></svg>{{ 'engage.share.whatsapp' | translate }}
        </a>
        <button role="menuitem" type="button" class="flex h-10 w-full items-center gap-2.5 rounded-btn px-3 text-left text-sm font-medium hover:bg-canvas focus-visible:bg-canvas" (click)="copy()">
          <svg lucideCopy [size]="17" class="text-muted" aria-hidden="true"></svg>{{ 'engage.share.copy' | translate }}
        </button>
      </div>
    }
    <span class="sr-only" aria-live="polite">{{ feedback() ? (feedback()! | translate) : '' }}</span>
    @if (feedback(); as f) {
      <span class="pointer-events-none absolute right-0 top-full z-30 mt-2 whitespace-nowrap rounded-btn bg-ink px-2.5 py-1 text-xs font-medium text-surface shadow" aria-hidden="true">{{ f | translate }}</span>
    }
  `,
})
export class ShareButtonComponent {
  /** Product name (already localized) for the label and message. */
  readonly name = input.required<string>();
  /** Same-site path to share, e.g. /products/silk-saree. */
  readonly path = input.required<string>();
  readonly size = input(18);
  readonly showLabel = input(false);
  readonly buttonClass = input('grid size-11 place-items-center rounded-btn border border-line bg-surface text-ink transition-colors hover:border-primary');

  private readonly doc = inject(DOCUMENT);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly translate = inject(TranslateService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly open = signal(false);
  protected readonly feedback = signal<string | null>(null);
  private feedbackTimer: ReturnType<typeof setTimeout> | null = null;

  /** No device share sheet: use the WhatsApp / copy menu. */
  protected readonly fallback = computed(() => !this.isBrowser || typeof this.doc.defaultView?.navigator?.share !== 'function');
  private readonly url = computed(() => absoluteUrl(this.doc.location?.origin ?? '', this.path()) ?? this.path());
  private readonly message = computed(() => this.translate.instant('engage.share.message', { name: this.name(), url: this.url() }) as string);
  protected readonly whatsappHref = computed(() => whatsappShareLink(this.message()));

  protected async share(): Promise<void> {
    const nav = this.doc.defaultView?.navigator;
    if (this.isBrowser && nav && typeof nav.share === 'function') {
      try {
        await nav.share({ title: this.name(), text: this.message(), url: this.url() });
        return;
      } catch (err) {
        // The shopper closed the sheet: nothing to do. Any other failure: show the menu.
        if ((err as DOMException)?.name === 'AbortError') return;
      }
    }
    this.open.update((o) => !o);
  }

  protected async copy(): Promise<void> {
    this.open.set(false);
    let ok = false;
    try {
      await this.doc.defaultView?.navigator?.clipboard?.writeText(this.url());
      ok = !!this.doc.defaultView?.navigator?.clipboard;
    } catch {
      ok = false;
    }
    this.say(ok ? 'engage.share.copied' : 'engage.share.copyFailed');
  }

  protected onDocumentClick(event: Event): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) this.open.set(false);
  }

  private say(key: string): void {
    this.feedback.set(key);
    if (this.feedbackTimer) clearTimeout(this.feedbackTimer);
    this.feedbackTimer = setTimeout(() => this.feedback.set(null), 2500);
  }
}
