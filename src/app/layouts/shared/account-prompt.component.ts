import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';

export type AccountPromptMode = 'signin' | 'signup' | 'account';

/**
 * Header "Log in / Sign up / Account" buttons in every skin call `open()`, which goes to
 * the shared account pages: /account/login (sign in, or ?mode=signup) or /account
 * (signed-in customers; the guard sends everyone else to the login page first).
 */
@Injectable({ providedIn: 'root' })
export class AccountPromptStore {
  private readonly router = inject(Router);

  open(mode: AccountPromptMode): void {
    if (mode === 'account') {
      void this.router.navigateByUrl('/account');
      return;
    }
    void this.router.navigate(['/account/login'], { queryParams: mode === 'signup' ? { mode: 'signup' } : {} });
  }
}
