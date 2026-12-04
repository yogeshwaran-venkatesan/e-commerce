import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { ShopConfigService } from '../config/shop-config.service';

/** /wishlist only exists when the shop has `features.wishlist` on; otherwise go home. */
export const wishlistEnabledGuard: CanActivateFn = () =>
  inject(ShopConfigService).config()?.features.wishlist ? true : inject(Router).createUrlTree(['/']);
