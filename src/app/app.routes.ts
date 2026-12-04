import { Routes } from '@angular/router';
import { authGuard, checkoutGuard, guestOnlyGuard } from './core/auth/guards';
import { wishlistEnabledGuard } from './core/stores/feature-guards';

/**
 * Storefront routes render inside the StorefrontShell, which draws the active
 * layout preset's header/footer; each page renders that preset's view
 * (see layouts/layout-registry.ts). Checkout and account pages are shared by every
 * skin (theme tokens only). /admin (lazy, role-guarded) has its own shell.
 */
export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./layouts/shell/storefront-shell.component').then((m) => m.StorefrontShellComponent),
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () => import('./features/storefront/pages/home.page').then((m) => m.HomePage),
      },
      {
        path: 'products',
        loadComponent: () => import('./features/storefront/pages/product-list.page').then((m) => m.ProductListPage),
      },
      {
        path: 'wishlist',
        canActivate: [wishlistEnabledGuard],
        loadComponent: () => import('./features/storefront/pages/wishlist.page').then((m) => m.WishlistPage),
      },
      {
        path: 'offers',
        loadComponent: () => import('./features/storefront/pages/offers.page').then((m) => m.OffersPage),
      },
      {
        path: 'pages/:slug',
        loadComponent: () => import('./features/storefront/pages/policy.page').then((m) => m.PolicyPage),
      },
      {
        path: 'products/:slug',
        loadComponent: () => import('./features/storefront/pages/product-detail.page').then((m) => m.ProductDetailPage),
      },
      {
        path: 'checkout',
        canActivate: [checkoutGuard],
        loadComponent: () => import('./features/checkout/checkout.page').then((m) => m.CheckoutPage),
      },
      {
        path: 'checkout/order/:id',
        data: { confirmation: true },
        loadComponent: () => import('./features/checkout/order.page').then((m) => m.OrderPage),
      },
      {
        path: 'account/login',
        canActivate: [guestOnlyGuard],
        loadComponent: () => import('./features/account/login.page').then((m) => m.LoginPage),
      },
      {
        path: 'account/callback',
        loadComponent: () => import('./features/account/auth-callback.page').then((m) => m.AuthCallbackPage),
      },
      {
        path: 'account/reset-password',
        loadComponent: () => import('./features/account/auth-callback.page').then((m) => m.ResetPasswordPage),
      },
      {
        path: 'account/orders/:id/invoice',
        canActivate: [authGuard],
        loadComponent: () => import('./features/account/invoice.page').then((m) => m.CustomerInvoicePage),
      },
      {
        path: 'account/orders/:id',
        canActivate: [authGuard],
        loadComponent: () => import('./features/checkout/order.page').then((m) => m.OrderPage),
      },
      {
        path: 'account',
        pathMatch: 'full',
        canActivate: [authGuard],
        loadComponent: () => import('./features/account/account.page').then((m) => m.AccountPage),
      },
    ],
  },
  {
    path: 'admin',
    loadChildren: () => import('./features/admin/admin.routes').then((m) => m.ADMIN_ROUTES),
  },
  { path: '**', redirectTo: '' },
];
