/** Cart, customer and order models. Money in integer paise. */
import type { LocalizedText } from '../config/shop-config.model';
import type { StockInfo } from './catalog';

/** What is stored (localStorage for guests, cart_items for signed-in customers). */
export interface CartLine {
  variantId: string;
  quantity: number;
}

/** A cart line enriched with current product data for display. */
export interface CartItem {
  variantId: string;
  productId: string;
  productSlug: string;
  name: LocalizedText;
  sku: string;
  options: Record<string, string>;
  imageUrl: string | null;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  stock: StockInfo;
}

export interface Customer {
  id: string;
  fullName: string | null;
  email: string | null;
  phone: string | null;
}

export type OrderStatus = 'pending_payment' | 'new' | 'packing' | 'shipped' | 'delivered' | 'cancelled' | 'refunded';
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'refunded';
export type PaymentMethod = 'cod' | 'razorpay';

export interface OrderSummary {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  total: number;
  itemCount: number;
  createdAt: string;
}

export interface OrderItem {
  /** order_items.id (signed-in customers' own orders; used for return requests). */
  id?: string;
  productId: string | null;
  variantId: string | null;
  name: LocalizedText;
  sku: string;
  options: Record<string, string>;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface OrderStatusChange {
  status: OrderStatus;
  note: string | null;
  createdAt: string;
}

export interface Order extends OrderSummary {
  paymentMethod: PaymentMethod;
  /** Chosen delivery window (IST), when the delivery option has slots. */
  deliverySlot: { date: string; start: string; end: string } | null;
  subtotal: number;
  discount: number;
  shippingFee: number;
  couponCode: string | null;
  shippingOptionId: string;
  shippingAddress: Record<string, unknown>;
  tracking: Record<string, unknown> | null;
  items: OrderItem[];
  history: OrderStatusChange[];
}
