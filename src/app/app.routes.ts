import { Routes } from '@angular/router';

/**
 * Storefront routes render inside the StorefrontShell, which draws the active
 * layout preset's header/footer; each page renders that preset's view
 * (see layouts/layout-registry.ts). Cart/checkout/account arrive in Batch 3,
 * /admin (lazy, role-guarded) in Batch 4.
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
        loadComponent: () => import('./features/storefront/pages/wishlist.page').then((m) => m.WishlistPage),
      },
      {
        path: 'products/:slug',
        loadComponent: () => import('./features/storefront/pages/product-detail.page').then((m) => m.ProductDetailPage),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
