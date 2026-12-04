import { PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router, type CanActivateFn, type UrlTree } from '@angular/router';
import { AuthService } from './auth.service';

/**
 * Route guards. The routes they protect (account/**, checkout/**, admin/**) are
 * SERVER-rendered like every page (the shop is resolved per request), but the session
 * lives only in the browser — so on the server the guards let the page render its
 * skeleton, and the browser re-runs them on hydration and redirects if needed.
 * They are UX gates — RLS in the database is the real security boundary.
 */

const onServer = () => !isPlatformBrowser(inject(PLATFORM_ID));

/** Signed-in customer of this shop, else → /account/login?returnUrl=… */
async function requireCustomer(returnUrl: string): Promise<true | UrlTree> {
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.ready;
  return auth.isSignedIn() && auth.customer()
    ? true
    : router.createUrlTree(['/account/login'], { queryParams: { returnUrl } });
}

export const authGuard: CanActivateFn = (_route, state) => (onServer() ? true : requireCustomer(state.url));

/** Login/sign-up pages: signed-in users go to their account instead. */
export const guestOnlyGuard: CanActivateFn = async () => {
  if (onServer()) return true;
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.ready;
  return auth.isSignedIn() ? router.createUrlTree(['/account']) : true;
};

/** Checkout: open to guests only when the shop allows guest checkout. */
export const checkoutGuard: CanActivateFn = (_route, state) => {
  if (onServer()) return true;
  const auth = inject(AuthService);
  // guestCheckout comes from shop config (already loaded), so no await is needed here;
  // inject() must run synchronously inside the guard's injection context.
  return auth.guestCheckout() ? true : requireCustomer(state.url);
};

/** Admin area: owner/staff of THIS shop, else → /admin/login. */
export const adminGuard: CanActivateFn = async (_route, state) => {
  if (onServer()) return true;
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.ready;
  return auth.isSignedIn() && auth.isAdmin()
    ? true
    : router.createUrlTree(['/admin/login'], { queryParams: { returnUrl: state.url } });
};

/** Owner-only admin pages (coupons, banners, staff, settings): staff go to the dashboard. */
export const ownerGuard: CanActivateFn = async () => {
  if (onServer()) return true;
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.ready;
  return auth.isOwner() ? true : router.createUrlTree(['/admin']);
};
