import { ChangeDetectionStrategy, Component, ElementRef, Injectable, effect, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideUserRound, LucideX } from '@lucide/angular';

export type AccountPromptMode = 'signin' | 'signup' | 'account';

/**
 * Header "Log in / Sign up / Account" buttons in every skin call `open()`.
 * Customer sign-in screens arrive with checkout (Batch 3); AuthService already
 * exists, so this is the single place to swap the notice for the real dialog.
 */
@Injectable({ providedIn: 'root' })
export class AccountPromptStore {
  readonly mode = signal<AccountPromptMode | null>(null);

  open(mode: AccountPromptMode): void {
    this.mode.set(mode);
  }

  close(): void {
    this.mode.set(null);
  }
}

/** The notice dialog itself — rendered once by the storefront shell. */
@Component({
  selector: 'app-account-prompt',
  imports: [RouterLink, TranslatePipe, LucideX, LucideUserRound],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'prompt.close()' },
  template: `
    @if (prompt.mode(); as mode) {
      <div class="fixed inset-0 z-[60] grid place-items-center p-4" role="presentation">
        <button type="button" class="absolute inset-0 bg-ink/40 backdrop-blur-[2px]" [attr.aria-label]="'storefront.account.close' | translate" (click)="prompt.close()"></button>
        <section
          #panel
          tabindex="-1"
          role="dialog"
          aria-modal="true"
          aria-labelledby="account-prompt-title"
          class="relative w-full max-w-sm rounded-card bg-surface p-6 text-center shadow-2xl outline-none motion-safe:animate-[angadi-pop-in_.22s_ease-out]"
        >
          <button type="button" class="absolute right-3 top-3 grid size-9 place-items-center rounded-btn text-muted hover:bg-canvas hover:text-ink" [attr.aria-label]="'storefront.account.close' | translate" (click)="prompt.close()">
            <svg lucideX [size]="18"></svg>
          </button>
          <span class="mx-auto grid size-12 place-items-center rounded-full bg-primary/10 text-primary"><svg lucideUserRound [size]="24"></svg></span>
          <h2 id="account-prompt-title" class="mt-4 font-heading text-lg font-semibold text-ink">{{ 'storefront.account.title.' + mode | translate }}</h2>
          <p class="mt-2 text-sm leading-relaxed text-muted">{{ 'storefront.account.body' | translate }}</p>
          <a routerLink="/products" (click)="prompt.close()" class="mt-5 inline-flex h-11 w-full items-center justify-center rounded-btn bg-primary text-sm font-semibold text-primary-contrast hover:opacity-90">
            {{ 'storefront.account.continue' | translate }}
          </a>
        </section>
      </div>
    }
  `,
})
export class AccountPromptComponent {
  protected readonly prompt = inject(AccountPromptStore);
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  constructor() {
    effect(() => this.panel()?.nativeElement.focus());
  }
}
