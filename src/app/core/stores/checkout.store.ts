import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { ShopConfigService } from '../config/shop-config.service';
import { CartStore } from './cart.store';
import {
  EMPTY_ADDRESS,
  buildDeliverySlots,
  checkPincode,
  validateAddress,
  type CheckoutAddress,
  type DeliverySlot,
} from './checkout-rules';

export type PlaceOrderResult = { ok: true; orderId: string } | { ok: false; code: 'NOT_AVAILABLE_YET' | 'INVALID' | 'EMPTY_CART' };

const PINCODE_STORAGE = 'angadi-pincode';

/**
 * Headless checkout state for every storefront skin (PROJECT_GUIDE.md §5a):
 * delivery pincode, address, delivery slot, shipping option and the payment
 * config placeholder. Presentation-only for now: `placeOrder()` is a dead end
 * until Batch 3 wires the `create-order` Edge Function + Razorpay. All amounts
 * are recomputed server-side then; nothing here is trusted for pricing.
 */
@Injectable({ providedIn: 'root' })
export class CheckoutStore {
  private readonly shop = inject(ShopConfigService);
  private readonly cart = inject(CartStore);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  /** Shop's serviceable pincodes/prefixes (null = everywhere). */
  readonly serviceablePincodes = computed(() => this.shop.config()?.shipping.serviceablePincodes ?? null);

  // ── "Deliver to" pincode (Layout F hero, Layout C zone check) ─────────────
  readonly deliveryPincode = signal('');
  readonly deliveryPincodeStatus = computed(() => checkPincode(this.deliveryPincode(), this.serviceablePincodes()));

  // ── address ───────────────────────────────────────────────────────────────
  readonly address = signal<CheckoutAddress>(EMPTY_ADDRESS);
  readonly addressErrors = computed(() => validateAddress(this.address(), this.serviceablePincodes()));
  readonly addressValid = computed(() => Object.keys(this.addressErrors()).length === 0);

  // ── delivery slot ─────────────────────────────────────────────────────────
  /** Slots are only computed in the browser (they depend on the current time). */
  private readonly now = signal<Date | null>(null);
  readonly slots = computed<DeliverySlot[]>(() => {
    const now = this.now();
    return now ? buildDeliverySlots(now) : [];
  });
  readonly selectedSlotId = signal<string | null>(null);
  readonly selectedSlot = computed(() => this.slots().find((s) => s.id === this.selectedSlotId()) ?? null);

  // ── shipping & payment ────────────────────────────────────────────────────
  readonly shippingOptions = this.cart.shippingOptions;
  readonly shippingOption = this.cart.shippingOption;
  /** Public payment config only (key id + mode). The secret never leaves the server. */
  readonly payment = computed(() => {
    const rp = this.shop.config()?.payments.razorpay;
    return { provider: 'razorpay' as const, keyId: rp?.keyId ?? '', mode: rp?.mode ?? 'test', configured: !!rp?.keyId };
  });

  readonly canPlaceOrder = computed(() => !this.cart.isEmpty() && this.addressValid());

  constructor() {
    if (!this.isBrowser) return;
    this.now.set(new Date());
    try {
      this.deliveryPincode.set(sessionStorage.getItem(PINCODE_STORAGE) ?? '');
    } catch {
      /* storage blocked */
    }
  }

  setDeliveryPincode(pincode: string): void {
    const clean = pincode.replace(/\D/g, '').slice(0, 6);
    this.deliveryPincode.set(clean);
    if (this.isBrowser) {
      try {
        sessionStorage.setItem(PINCODE_STORAGE, clean);
      } catch {
        /* storage blocked */
      }
    }
    if (!this.address().pincode) this.updateAddress({ pincode: clean });
  }

  updateAddress(patch: Partial<CheckoutAddress>): void {
    this.address.update((a) => ({ ...a, ...patch }));
  }

  selectSlot(id: string): void {
    if (this.slots().some((s) => s.id === id)) this.selectedSlotId.set(id);
  }

  refreshSlots(): void {
    if (this.isBrowser) this.now.set(new Date());
  }

  selectShippingOption(id: string): void {
    this.cart.selectShippingOption(id);
  }

  /** Dead end until Batch 3 (create-order Edge Function + Razorpay Checkout). */
  async placeOrder(): Promise<PlaceOrderResult> {
    if (this.cart.isEmpty()) return { ok: false, code: 'EMPTY_CART' };
    if (!this.addressValid()) return { ok: false, code: 'INVALID' };
    return { ok: false, code: 'NOT_AVAILABLE_YET' };
  }
}
