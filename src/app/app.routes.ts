import { Routes } from '@angular/router';

/**
 * Storefront routes are filled in Batch 2–3; /admin (lazy, role-guarded) in Batch 4.
 * The current home page is a temporary branded preview used to verify the
 * Batch 0 foundation (config → theme → i18n → SSR).
 */
export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./features/storefront/home/home.page').then((m) => m.HomePage),
  },
  { path: '**', redirectTo: '' },
];
