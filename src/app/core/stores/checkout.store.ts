import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { TranslateService } from '@ngx-translate/core';
import { AuthService } from '../auth/auth.service';
import { ShopConfigService } from '../config/shop-config.service';
import { AddressService, type SavedAddress } from '../data/address.service';
import { CheckoutService, type CheckoutError, type CheckoutPreview, type OrderRequest, type PlacedOrder, type RazorpayCheckoutOptions } from '../data/checkout.service';
import { LanguageService } from '../i18n/language.service';
import { RazorpayCheckout } from '../payments/razorpay-checkout';
import { CartStore } from './cart.store';
import {
  EMPTY_ADDRESS,
  buildDeliverySlots,
  checkPincode,
  validateAddress,
  type CheckoutAddress,
  type DeliverySlot,
} from './checkout-rules';

export type PaymentChoice = 'cod' | 'razorpay';

export type PlaceOrderResult =
  | { ok: true; orderId: string; guestToken: string | null }
  | { ok: false; code: CheckoutError | 'INVALID' | 'EMPTY_CART' | 'PAYMENT_DISMISSED' | 'PAYMENT_NOT_VERIFIED'; details?: Record<string, unknown> };

export interface GuestOrderRef {
  id: string;
  token: string;
  number: string;
  createdAt: string;
}

const PINCODE_STORAGE = 'angadi-pincode';
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const MAX_GUEST_ORDERS = 20;

/**
 * Headless checkout state for every storefront skin (PROJECT_GUIDE.md §5a):
 * delivery pincode, address (or a saved one), delivery option + slot, coupon,
 * payment method, and placing the order.
 *
 * Money is NEVER decided here: `preview` asks the create-order Edge Function for the
 * exact totals (coupon, delivery) and `placeOrder` sends only ids/quantities + the
 * total the shopper saw (the server refuses with PRICE_CHANGED if it moved).
 *  COD      → order created → cart cleared.
 *  Razorpay → order created → Razorpay Checkout → verify-payment → cart cleared.
 *             Closing Razorpay keeps the order pending for 30 min; "Pay now" reopens
 *             the SAME Razorpay order (no duplicate order / stock hold).
 */
@Injectable({ providedIn: 'root' })
export class CheckoutStore {
  private readonly shop = inject(ShopConfigService);
  private readonly cart = inject(CartStore);
  private readonly auth = inject(AuthService);
  private readonly api = inject(CheckoutService);
  private readonly addresses = inject(AddressService);
  private readonly razorpay = inject(RazorpayCheckout);
  private readonly language = inject(LanguageService);
  private readonly translate = inject(TranslateService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  /** Shop's serviceable pincodes/prefixes (null = everywhere). */
  readonly serviceablePincodes = computed(() => this.shop.config()?.shipping.serviceablePincodes ?? null);

  // ── "Deliver to" pincode (Layout F hero, Layout C zone check) ─────────────
  readonly deliveryPincode = signal('');
  readonly deliveryPincodeStatus = computed(() => checkPincode(this.deliveryPincode(), this.serviceablePincodes()));

  // ── address & contact ─────────────────────────────────────────────────────
  readonly address = signal<CheckoutAddress>(EMPTY_ADDRESS);
  readonly addressErrors = computed(() => validateAddress(this.address(), this.serviceablePincodes()));
  readonly addressValid = computed(() => Object.keys(this.addressErrors()).length === 0);
  /** Guests may leave an email for the confirmation; signed-in customers use their account email. */
  readonly email = signal('');
  readonly emailValid = computed(() => !this.email().trim() || EMAIL.test(this.email().trim()));
  readonly orderNote = signal('');
  readonly saveAddress = signal(true);

  readonly savedAddresses = signal<SavedAddress[]>([]);
  readonly selectedAddressId = signal<string | null>(null);

  // ── delivery option & slot ────────────────────────────────────────────────
  /** Slots are only computed in the browser (they depend on the current time). */
  private readonly now = signal<Date | null>(null);
  readonly slots = computed<DeliverySlot[]>(() => {
    const now = this.now();
    return now ? buildDeliverySlots(now) : [];
  });
  readonly selectedSlotId = signal<string | null>(null);
  readonly selectedSlot = computed(() => this.slots().find((s) => s.id === this.selectedSlotId()) ?? null);
  readonly shippingOptions = this.cart.shippingOptions;
  readonly shippingOption = this.cart.shippingOption;
  readonly needsSlot = computed(() => this.shippingOption()?.slots === true);

  // ── coupon, preview, payment ──────────────────────────────────────────────
  readonly couponCode = signal<string | null>(null);
  readonly couponError = signal<CheckoutError | null>(null);
  readonly couponMinOrder = signal<number | null>(null);
  readonly preview = signal<CheckoutPreview | null>(null);
  readonly previewState = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');
  readonly previewError = signal<CheckoutError | null>(null);
  private previewSeq = 0;

  /** Public payment config only (key id + mode). The secret never leaves the server. */
  readonly payment = computed(() => {
    const p = this.shop.config()?.payments;
    const keyId = p?.razorpay.keyId ?? '';
    return {
      provider: 'razorpay' as const,
      keyId,
      mode: p?.razorpay.mode ?? 'test',
      configured: !!keyId,
      online: !!keyId,
      cod: !!p?.cod?.enabled,
      codMaxOrderValue: p?.cod?.enabled ? (p.cod.maxOrderValue ?? null) : null,
    };
  });
  /** The total the shopper sees: the server preview when ready, else the cart's own estimate. */
  readonly total = computed(() => this.preview()?.totals.total ?? this.cart.totals().total);
  readonly codAllowed = computed(() => {
    const p = this.payment();
    return p.cod && (p.codMaxOrderValue === null || this.total() <= p.codMaxOrderValue);
  });
  readonly paymentChoice = signal<PaymentChoice | null>(null);
  /** The chosen method if still available, else the first available one. */
  readonly paymentMethod = computed<PaymentChoice | null>(() => {
    const choice = this.paymentChoice();
    const online = this.payment().online;
    const cod = this.codAllowed();
    if (choice === 'razorpay' && online) return 'razorpay';
    if (choice === 'cod' && cod) return 'cod';
    return online ? 'razorpay' : cod ? 'cod' : null;
  });

  // ── placing ───────────────────────────────────────────────────────────────
  readonly placing = signal(false);
  readonly placeError = signal<{ code: string; details?: Record<string, unknown> } | null>(null);
  /** An online order awaiting payment (Razorpay closed): "Pay now" reopens it. */
  readonly pendingPayment = signal<{ placed: PlacedOrder; cartKey: string } | null>(null);

  readonly canPlaceOrder = computed(
    () =>
      !this.cart.isEmpty() &&
      this.addressValid() &&
      this.emailValid() &&
      (!this.needsSlot() || !!this.selectedSlot()) &&
      this.paymentMethod() !== null &&
      !this.placing(),
  );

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
    this.selectedAddressId.set(null);
  }

  selectSlot(id: string): void {
    if (this.slots().some((s) => s.id === id)) this.selectedSlotId.set(id);
  }

  refreshSlots(): void {
    if (this.isBrowser) this.now.set(new Date());
  }

  selectShippingOption(id: string): void {
    this.cart.selectShippingOption(id);
    void this.refreshPreview();
  }

  selectPayment(method: PaymentChoice): void {
    this.paymentChoice.set(method);
  }

  // ── checkout page lifecycle ───────────────────────────────────────────────
  /** Called by the checkout page (browser): prefill from the account and saved addresses. */
  async start(): Promise<void> {
    if (!this.isBrowser) return;
    this.placeError.set(null);
    this.refreshSlots();
    const customer = this.auth.customer();
    if (customer) {
      if (!this.email()) this.email.set(customer.email ?? '');
      try {
        const saved = await this.addresses.list();
        this.savedAddresses.set(saved);
        const def = saved.find((a) => a.isDefault) ?? saved[0];
        if (def && !this.address().line1) this.useSavedAddress(def.id);
      } catch {
        this.savedAddresses.set([]);
      }
      if (!this.address().fullName && customer.fullName) this.address.update((a) => ({ ...a, fullName: customer.fullName ?? '' }));
      if (!this.address().phone && customer.phone) this.address.update((a) => ({ ...a, phone: customer.phone ?? '' }));
    }
    if (!this.address().pincode && this.deliveryPincode()) this.address.update((a) => ({ ...a, pincode: this.deliveryPincode() }));
    await this.refreshPreview();
  }

  useSavedAddress(id: string): void {
    const a = this.savedAddresses().find((x) => x.id === id);
    if (!a) return;
    const { id: _id, isDefault: _d, ...address } = a;
    this.address.set(address);
    this.selectedAddressId.set(id);
    this.saveAddress.set(false);
  }

  async applyCoupon(code: string): Promise<boolean> {
    const clean = code.trim().toUpperCase();
    this.couponError.set(null);
    this.couponMinOrder.set(null);
    if (!/^[A-Z0-9_-]{3,30}$/.test(clean)) {
      this.couponError.set('COUPON_INVALID');
      return false;
    }
    const previous = this.couponCode();
    this.couponCode.set(clean);
    const ok = await this.refreshPreview();
    if (!ok && this.previewError()?.startsWith('COUPON')) {
      this.couponError.set(this.previewError());
      this.couponCode.set(previous);
      await this.refreshPreview();
      return false;
    }
    return ok;
  }

  async removeCoupon(): Promise<void> {
    this.couponCode.set(null);
    this.couponError.set(null);
    this.couponMinOrder.set(null);
    await this.refreshPreview();
  }

  /** Asks the server for the exact totals. Returns false on any refusal (see previewError). */
  async refreshPreview(): Promise<boolean> {
    if (!this.isBrowser) return false;
    const items = this.requestItems();
    const option = this.shippingOption();
    if (!items.length || !option) {
      this.preview.set(null);
      this.previewState.set('idle');
      return false;
    }
    const seq = ++this.previewSeq;
    this.previewState.set('loading');
    const r = await this.api.preview({
      items,
      couponCode: this.couponCode(),
      shippingOptionId: option.id,
      address: this.address(),
      email: null,
      notes: null,
      slotId: null,
      paymentMethod: this.paymentMethod() ?? 'cod',
      language: this.language.current(),
    });
    if (seq !== this.previewSeq) return r.ok;
    if (r.ok) {
      this.preview.set(r.value);
      this.previewError.set(null);
      this.previewState.set('ready');
      return true;
    }
    this.previewError.set(r.error);
    if (r.error === 'COUPON_MIN_ORDER' && typeof r.details['minOrder'] === 'number') this.couponMinOrder.set(r.details['minOrder']);
    this.previewState.set('error');
    return false;
  }

  // ── place order ───────────────────────────────────────────────────────────
  async placeOrder(): Promise<PlaceOrderResult> {
    if (this.cart.isEmpty()) return { ok: false, code: 'EMPTY_CART' };
    if (!this.canPlaceOrder()) return { ok: false, code: 'INVALID' };
    const method = this.paymentMethod()!;
    this.placing.set(true);
    this.placeError.set(null);
    try {
      const cartKey = this.cartKey();
      const pending = this.pendingPayment();
      if (method === 'razorpay' && pending && pending.cartKey === cartKey && pending.placed.razorpay) {
        return await this.payOnline(pending.placed);
      }
      this.pendingPayment.set(null);

      const option = this.shippingOption()!;
      const req: OrderRequest = {
        items: this.requestItems(),
        couponCode: this.couponCode(),
        shippingOptionId: option.id,
        address: this.address(),
        email: this.email().trim() || null,
        notes: this.buildNotes(),
        slotId: this.needsSlot() ? this.selectedSlotId() : null,
        paymentMethod: method,
        language: this.language.current(),
        saveAddress: !!this.auth.customer() && this.saveAddress() && !this.selectedAddressId(),
        expectedTotal: this.preview()?.totals.total ?? null,
      };
      const r = await this.api.createOrder(req);
      if (!r.ok) {
        this.placeError.set({ code: r.error, details: r.details });
        if (r.error === 'PRICE_CHANGED' || r.error.startsWith('COUPON') || r.error === 'OUT_OF_STOCK') void this.refreshPreview();
        return { ok: false, code: r.error, details: r.details };
      }
      const placed = r.value;
      if (placed.guestToken) this.rememberGuestOrder(placed);
      if (placed.paymentMethod === 'cod' || !placed.razorpay) {
        await this.finish();
        return { ok: true, orderId: placed.orderId, guestToken: placed.guestToken };
      }
      this.pendingPayment.set({ placed, cartKey });
      return await this.payOnline(placed);
    } finally {
      this.placing.set(false);
    }
  }

  private async payOnline(placed: PlacedOrder): Promise<PlaceOrderResult> {
    const opts = placed.razorpay as RazorpayCheckoutOptions;
    const outcome = await this.razorpay.pay(opts, {
      description: this.translate.instant('storefront.checkout.razorpayDescription', { number: placed.orderNumber }),
      color: this.shop.config()?.theme.colors.primary ?? null,
      language: this.language.current(),
    });
    if (outcome.status === 'unavailable') {
      this.placeError.set({ code: 'PAYMENT_UNAVAILABLE' });
      return { ok: false, code: 'PAYMENT_UNAVAILABLE' };
    }
    if (outcome.status === 'dismissed') {
      this.placeError.set({ code: 'PAYMENT_DISMISSED' });
      return { ok: false, code: 'PAYMENT_DISMISSED' };
    }
    const v = await this.api.verifyPayment({
      orderId: placed.orderId,
      razorpayOrderId: outcome.response.razorpay_order_id,
      razorpayPaymentId: outcome.response.razorpay_payment_id,
      razorpaySignature: outcome.response.razorpay_signature,
    });
    // Even if verification could not be confirmed here, the webhook settles it; the
    // order page shows the real status. The money was taken, so the cart is done.
    await this.finish();
    if (!v.ok) console.warn('[checkout] payment verification pending:', v.error);
    return { ok: true, orderId: placed.orderId, guestToken: placed.guestToken };
  }

  private async finish(): Promise<void> {
    this.pendingPayment.set(null);
    this.couponCode.set(null);
    this.preview.set(null);
    this.orderNote.set('');
    this.selectedSlotId.set(null);
    await this.cart.clear();
  }

  private requestItems(): { variantId: string; quantity: number }[] {
    return this.cart.lines().map((l) => ({ variantId: l.variantId, quantity: l.quantity }));
  }

  private cartKey(): string {
    return JSON.stringify([this.requestItems(), this.couponCode(), this.shippingOption()?.id, this.address(), this.selectedSlotId()]);
  }

  /** Order note + the per-item notes from the cart ("SKU: note"), max 300 chars. */
  private buildNotes(): string | null {
    const notes = this.cart.notes();
    const itemNotes = this.cart
      .items()
      .filter((i) => notes[i.variantId])
      .map((i) => `${i.sku}: ${notes[i.variantId]}`);
    const all = [this.orderNote().trim(), ...itemNotes].filter(Boolean).join('; ');
    return all ? all.slice(0, 300) : null;
  }

  // ── guest orders on this device ───────────────────────────────────────────
  private guestKey(): string {
    return `angadi-guest-orders:${this.shop.config()?.slug ?? 'shop'}`;
  }

  guestOrders(): GuestOrderRef[] {
    if (!this.isBrowser) return [];
    try {
      const raw: unknown = JSON.parse(localStorage.getItem(this.guestKey()) ?? '[]');
      if (!Array.isArray(raw)) return [];
      return raw
        .filter(
          (o): o is GuestOrderRef =>
            !!o &&
            typeof o.id === 'string' &&
            /^[0-9a-f-]{36}$/i.test(o.id) &&
            typeof o.token === 'string' &&
            /^[0-9a-f]{64}$/.test(o.token) &&
            typeof o.number === 'string' &&
            typeof o.createdAt === 'string',
        )
        .slice(0, MAX_GUEST_ORDERS);
    } catch {
      return [];
    }
  }

  guestToken(orderId: string): string | null {
    if (this.lastGuestToken?.id === orderId) return this.lastGuestToken.token;
    return this.guestOrders().find((o) => o.id === orderId)?.token ?? null;
  }

  private rememberGuestOrder(placed: PlacedOrder): void {
    if (!placed.guestToken) return;
    const list = [
      { id: placed.orderId, token: placed.guestToken, number: placed.orderNumber, createdAt: new Date().toISOString() },
      ...this.guestOrders().filter((o) => o.id !== placed.orderId),
    ].slice(0, MAX_GUEST_ORDERS);
    try {
      localStorage.setItem(this.guestKey(), JSON.stringify(list));
    } catch {
      /* storage full or blocked: the confirmation page still has the token in memory */
    }
    this.lastGuestToken = { id: placed.orderId, token: placed.guestToken };
  }

  /** Kept in memory too, in case storage is blocked. */
  lastGuestToken: { id: string; token: string } | null = null;
}
