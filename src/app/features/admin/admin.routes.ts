import type { Routes } from '@angular/router';
import { adminGuard, ownerGuard } from '../../core/auth/guards';
import { adminI18nResolver } from './admin-i18n';

/**
 * /admin/** — lazy; admin text is loaded by adminI18nResolver (never shipped to shoppers).
 * adminGuard: owner/staff of THIS shop; ownerGuard: owner-only sections. Guards are UX only —
 * RLS and the admin Edge Functions enforce every rule again.
 */
export const ADMIN_ROUTES: Routes = [
  {
    path: 'login',
    resolve: { i18n: adminI18nResolver },
    loadComponent: () => import('./pages/admin-login.page').then((m) => m.AdminLoginPage),
  },
  {
    path: '',
    canActivate: [adminGuard],
    resolve: { i18n: adminI18nResolver },
    loadComponent: () => import('./admin-shell.component').then((m) => m.AdminShellComponent),
    children: [
      { path: '', pathMatch: 'full', loadComponent: () => import('./pages/dashboard.page').then((m) => m.AdminDashboardPage) },
      { path: 'orders', loadComponent: () => import('./pages/orders.page').then((m) => m.AdminOrdersPage) },
      { path: 'orders/:id', loadComponent: () => import('./pages/order-detail.page').then((m) => m.AdminOrderDetailPage) },
      { path: 'orders/:id/invoice', loadComponent: () => import('./pages/invoice.page').then((m) => m.AdminInvoicePage) },
      { path: 'products', loadComponent: () => import('./pages/products.page').then((m) => m.AdminProductsPage) },
      { path: 'products/new', loadComponent: () => import('./pages/product-editor.page').then((m) => m.AdminProductEditorPage) },
      { path: 'products/:id', loadComponent: () => import('./pages/product-editor.page').then((m) => m.AdminProductEditorPage) },
      { path: 'stock', loadComponent: () => import('./pages/stock-sync.page').then((m) => m.AdminStockSyncPage) },
      { path: 'categories', loadComponent: () => import('./pages/categories.page').then((m) => m.AdminCategoriesPage) },
      { path: 'reviews', loadComponent: () => import('./pages/reviews.page').then((m) => m.AdminReviewsPage) },
      { path: 'returns', loadComponent: () => import('./pages/returns.page').then((m) => m.AdminReturnsPage) },
      { path: 'coupons', canActivate: [ownerGuard], loadComponent: () => import('./pages/coupons.page').then((m) => m.AdminCouponsPage) },
      { path: 'banners', canActivate: [ownerGuard], loadComponent: () => import('./pages/banners.page').then((m) => m.AdminBannersPage) },
      { path: 'staff', canActivate: [ownerGuard], loadComponent: () => import('./pages/staff.page').then((m) => m.AdminStaffPage) },
      { path: 'pages', canActivate: [ownerGuard], loadComponent: () => import('./pages/policy-pages.page').then((m) => m.AdminPolicyPagesPage) },
      { path: 'pages/:slug', canActivate: [ownerGuard], loadComponent: () => import('./pages/policy-pages.page').then((m) => m.AdminPolicyPageEditorPage) },
      { path: 'settings', canActivate: [ownerGuard], loadComponent: () => import('./pages/settings.page').then((m) => m.AdminSettingsPage) },
      { path: '**', redirectTo: '' },
    ],
  },
];
