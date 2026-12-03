import { Directive, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';

/**
 * `<a [appHref]="banner.linkUrl">` for links that come from data (banners, CMS):
 *  • internal paths ("/products?category=x") navigate inside the SPA (no reload),
 *    while still being real hrefs for SEO, middle-click and "open in new tab";
 *  • https links open normally (new tab, noopener);
 *  • anything else (javascript:, data:, protocol-relative) renders no href at all.
 */
@Directive({
  selector: 'a[appHref]',
  host: {
    '[attr.href]': 'href()',
    '[attr.target]': 'external() ? "_blank" : null',
    '[attr.rel]': 'external() ? "noopener noreferrer" : null',
    '(click)': 'onClick($event)',
  },
})
export class AppHrefDirective {
  readonly appHref = input<string | null | undefined>(null);
  private readonly router = inject(Router);

  protected readonly href = computed(() => {
    const url = this.appHref()?.trim() ?? '';
    if (url.startsWith('/') && !url.startsWith('//')) return url;
    if (url.startsWith('https://')) return url;
    return null;
  });
  protected readonly external = computed(() => this.href()?.startsWith('https://') ?? false);

  protected onClick(event: MouseEvent): void {
    const href = this.href();
    if (!href || this.external()) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    void this.router.navigateByUrl(href);
  }
}
