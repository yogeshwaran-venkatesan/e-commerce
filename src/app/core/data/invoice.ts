import type { SupabaseClient } from '@supabase/supabase-js';
import type { LocalizedText } from '../config/shop-config.model';

/**
 * A GST invoice / bill of supply (table `invoices`, written only by the issue_invoice DB function).
 * The row is an immutable snapshot. RLS: readable by the shop's admins and by the order's customer.
 */
export interface Invoice {
  id: string;
  invoiceNumber: string;
  kind: 'tax_invoice' | 'bill_of_supply';
  issuedAt: string;
  seller: { name: string; gstin: string | null; address: string; state: string | null; phone: string | null; email: string | null };
  buyer: {
    name: string;
    phone: string | null;
    email: string | null;
    address: Record<string, string>;
    orderNumber: string;
    orderDate: string;
    paymentMethod: string;
  };
  lines: {
    name: LocalizedText;
    sku: string;
    options: Record<string, string>;
    hsn: string | null;
    qty: number;
    unitPrice: number;
    lineTotal: number;
    discount: number;
    rate: number;
    taxable: number;
    cgst: number;
    sgst: number;
    igst: number;
  }[];
  totals: {
    subtotal: number;
    discount: number;
    shipping: { amount: number; taxable: number; rate: number; cgst: number; sgst: number; igst: number };
    taxable: number;
    cgst: number;
    sgst: number;
    igst: number;
    total: number;
    intraState: boolean;
  };
}

/** The invoice of an order, or null if none has been issued. Throws on a database error. */
export async function loadInvoice(db: SupabaseClient, orderId: string): Promise<Invoice | null> {
  const { data, error } = await db
    .from('invoices')
    .select('id, invoice_number, kind, issued_at, seller, buyer, lines, totals')
    .eq('order_id', orderId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    id: data.id,
    invoiceNumber: data.invoice_number,
    kind: data.kind,
    issuedAt: data.issued_at,
    seller: data.seller,
    buyer: data.buyer,
    lines: data.lines,
    totals: data.totals,
  } as Invoice;
}
