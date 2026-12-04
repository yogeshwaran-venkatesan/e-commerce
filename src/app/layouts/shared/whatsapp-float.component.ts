import { ChangeDetectionStrategy, Component, DOCUMENT, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { LucideMessageCircle } from '@lucide/angular';
import { filter, map } from 'rxjs';
import { ShopConfigService } from '../../core/config/shop-config.service';
import { LanguageService } from '../../core/i18n/language.service';
import { CatalogStore } from '../../core/stores/catalog.store';
import { absoluteUrl, whatsappChatLink } from '../../core/stores/share-links';

/** Paths where the button would get in the way of a task (checkout) — admin has its own shell. */
const HIDDEN_ON = /^\/(checkout|admin)(\/|$|\?)/;

/**
 * Floating "Chat on WhatsApp" button for every skin (rendered once by the storefront shell).
 * Uses the shop's `contact.whatsapp`; hidden when there is no valid number and on /checkout.
 * On a product page the pre-filled message names the product and links to it.
 * Bottom-right, above page content but below drawers/dialogs (z-40 < z-50); it moves up
 * when the demo switcher pill is shown in the same corner.
 */
@Component({
  selector: 'app-whatsapp-float',
  imports: [TranslatePipe, LucideMessageCircle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `
    @if (href(); as link) {
      <a
        [href]="link"
        target="_blank"
        rel="noopener noreferrer"
        class="fixed right-4 z-40 grid size-14 place-items-center rounded-full bg-success text-surface shadow-lg ring-1 ring-ink/10 transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-95 print:hidden"
        [class]="raised() ? 'bottom-20' : 'bottom-[max(1rem,env(safe-area-inset-bottom))]'"
        [attr.aria-label]="'engage.whatsapp.chat' | translate"
        [attr.title]="'engage.whatsapp.chat' | translate"
      >
        <svg lucideMessageCircle [size]="28" aria-hidden="true"></svg>
      </a>
    }
  `,
})
export class WhatsappFloatComponent {
  /** Another floating control (demo switcher) uses the same corner: sit above it. */
  readonly raised = input(false);

  private readonly shop = inject(ShopConfigService);
  private readonly catalog = inject(CatalogStore);
  private readonly language = inject(LanguageService);
  private readonly translate = inject(TranslateService);
  private readonly doc = inject(DOCUMENT);
  private readonly router = inject(Router);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  protected readonly href = computed(() => {
    const cfg = this.shop.config();
    const path = this.url() ?? '/';
    if (!cfg || HIDDEN_ON.test(path)) return null;
    this.language.current(); // rebuild the message when the language changes
    const shopName = this.language.text(cfg.name);
    const product = this.catalog.product();
    const slug = /^\/products\/([^/?#]+)/.exec(path)?.[1];
    let text: string;
    if (slug && product?.slug === slug) {
      const productPath = `/products/${product.slug}`;
      const link = absoluteUrl(this.doc.location?.origin ?? '', productPath) ?? productPath;
      text = this.translate.instant('engage.whatsapp.aboutProduct', { shop: shopName, product: this.language.text(product.name), url: link });
    } else {
      text = this.translate.instant('engage.whatsapp.greeting', { shop: shopName });
    }
    return whatsappChatLink(cfg.contact.whatsapp, text);
  });
}
