import { ChangeDetectionStrategy, Component, ViewEncapsulation, computed, inject, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import type { Invoice } from '../../core/data/invoice';
import { LanguageService } from '../../core/i18n/language.service';
import { LocalizePipe } from '../pipes/localize.pipe';
import { MoneyPipe } from '../pipes/money.pipe';

/**
 * Printable GST tax invoice / bill of supply, used by the admin panel and the customer's order
 * page. Amounts are the immutable snapshot from issue_invoice (paise). Prices include GST, so
 * each line shows the taxable value and the tax inside it. When printing, only this document
 * is shown (everything else on the page is hidden).
 */
@Component({
  selector: 'app-invoice-document',
  imports: [DatePipe, TranslatePipe, MoneyPipe, LocalizePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  styles: `
    @media print {
      body * {
        visibility: hidden !important;
      }
      .invoice-print,
      .invoice-print * {
        visibility: visible !important;
      }
      .invoice-print {
        position: absolute;
        inset: 0 auto auto 0;
        width: 100%;
        border: 0 !important;
        box-shadow: none !important;
      }
    }
    .invoice-table th,
    .invoice-table td {
      padding: 0.4rem 0.5rem;
      border-bottom: 1px solid var(--border);
      text-align: right;
      white-space: nowrap;
    }
    .invoice-table th:first-child,
    .invoice-table td:first-child {
      text-align: left;
      white-space: normal;
    }
  `,
  template: `
    @if (invoice(); as inv) {
      <article class="invoice-print rounded-card border border-line bg-surface p-5 text-sm text-ink sm:p-8">
        <header class="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
          <div class="min-w-0">
            <h1 class="font-heading text-xl font-bold">{{ (inv.kind === 'tax_invoice' ? 'storefront.invoice.taxInvoice' : 'storefront.invoice.billOfSupply') | translate }}</h1>
            <p class="mt-1 text-muted">{{ 'storefront.invoice.number' | translate }}: <span class="font-semibold text-ink">{{ inv.invoiceNumber }}</span></p>
            <p class="text-muted">{{ 'storefront.invoice.date' | translate }}: {{ inv.issuedAt | date: 'd MMM y' : undefined : locale() }}</p>
          </div>
          <div class="max-w-xs text-right">
            <p class="font-semibold">{{ inv.seller.name }}</p>
            <p class="whitespace-pre-line text-muted">{{ inv.seller.address }}</p>
            @if (inv.seller.state) { <p class="text-muted">{{ inv.seller.state }}</p> }
            @if (inv.seller.gstin) { <p>{{ 'storefront.invoice.gstin' | translate }}: <span class="font-mono">{{ inv.seller.gstin }}</span></p> }
            @if (inv.seller.phone) { <p class="text-muted">{{ inv.seller.phone }}</p> }
            @if (inv.seller.email) { <p class="text-muted">{{ inv.seller.email }}</p> }
          </div>
        </header>

        <section class="grid gap-4 border-b border-line py-4 sm:grid-cols-2">
          <div>
            <h2 class="text-xs font-semibold uppercase tracking-wide text-muted">{{ 'storefront.invoice.billTo' | translate }}</h2>
            <p class="mt-1 font-semibold">{{ inv.buyer.name }}</p>
            <p class="text-muted">
              {{ inv.buyer.address['line1'] }}@if (inv.buyer.address['line2']) {, {{ inv.buyer.address['line2'] }}}<br />
              {{ inv.buyer.address['city'] }}, {{ inv.buyer.address['state'] }} {{ inv.buyer.address['pincode'] }}
            </p>
            @if (inv.buyer.phone) { <p class="text-muted">{{ inv.buyer.phone }}</p> }
            @if (inv.buyer.email) { <p class="text-muted">{{ inv.buyer.email }}</p> }
          </div>
          <dl class="grid content-start gap-1 sm:text-right">
            <div><dt class="inline text-muted">{{ 'storefront.invoice.order' | translate }}: </dt><dd class="inline font-semibold">#{{ inv.buyer.orderNumber }}</dd></div>
            <div><dt class="inline text-muted">{{ 'storefront.invoice.orderDate' | translate }}: </dt><dd class="inline">{{ inv.buyer.orderDate | date: 'd MMM y' : undefined : locale() }}</dd></div>
            <div><dt class="inline text-muted">{{ 'storefront.invoice.payment' | translate }}: </dt>
              <dd class="inline">{{ (inv.buyer.paymentMethod === 'cod' ? 'storefront.invoice.cod' : 'storefront.invoice.online') | translate }}</dd></div>
            @if (inv.kind === 'tax_invoice') {
              <div><dt class="inline text-muted">{{ 'storefront.invoice.supply' | translate }}: </dt>
                <dd class="inline">{{ (inv.totals.intraState ? 'storefront.invoice.intraState' : 'storefront.invoice.interState') | translate }}</dd></div>
            }
          </dl>
        </section>

        <div class="overflow-x-auto py-4">
          <table class="invoice-table w-full border-collapse text-xs sm:text-sm">
            <thead class="text-muted">
              <tr>
                <th scope="col">{{ 'storefront.invoice.item' | translate }}</th>
                @if (taxed()) { <th scope="col">{{ 'storefront.invoice.hsn' | translate }}</th> }
                <th scope="col">{{ 'storefront.invoice.qty' | translate }}</th>
                <th scope="col">{{ 'storefront.invoice.price' | translate }}</th>
                @if (hasDiscount()) { <th scope="col">{{ 'storefront.invoice.discount' | translate }}</th> }
                @if (taxed()) {
                  <th scope="col">{{ 'storefront.invoice.taxable' | translate }}</th>
                  <th scope="col">{{ 'storefront.invoice.rate' | translate }}</th>
                  @if (inv.totals.intraState) {
                    <th scope="col">{{ 'storefront.invoice.cgst' | translate }}</th>
                    <th scope="col">{{ 'storefront.invoice.sgst' | translate }}</th>
                  } @else {
                    <th scope="col">{{ 'storefront.invoice.igst' | translate }}</th>
                  }
                }
                <th scope="col">{{ 'storefront.invoice.amount' | translate }}</th>
              </tr>
            </thead>
            <tbody>
              @for (l of inv.lines; track $index) {
                <tr>
                  <td>{{ l.name | localize }}<span class="block text-xs text-muted">{{ l.sku }}</span></td>
                  @if (taxed()) { <td>{{ l.hsn || '—' }}</td> }
                  <td class="tabular-nums">{{ l.qty }}</td>
                  <td class="tabular-nums">{{ l.unitPrice | money }}</td>
                  @if (hasDiscount()) { <td class="tabular-nums">{{ l.discount ? '−' : '' }}{{ l.discount | money }}</td> }
                  @if (taxed()) {
                    <td class="tabular-nums">{{ l.taxable | money }}</td>
                    <td class="tabular-nums">{{ l.rate }}%</td>
                    @if (inv.totals.intraState) {
                      <td class="tabular-nums">{{ l.cgst | money }}</td>
                      <td class="tabular-nums">{{ l.sgst | money }}</td>
                    } @else {
                      <td class="tabular-nums">{{ l.igst | money }}</td>
                    }
                  }
                  <td class="tabular-nums">{{ l.lineTotal - l.discount | money }}</td>
                </tr>
              }
              @if (inv.totals.shipping.amount > 0) {
                <tr>
                  <td>{{ 'storefront.invoice.delivery' | translate }}</td>
                  @if (taxed()) { <td>—</td> }
                  <td></td>
                  <td></td>
                  @if (hasDiscount()) { <td></td> }
                  @if (taxed()) {
                    <td class="tabular-nums">{{ inv.totals.shipping.taxable | money }}</td>
                    <td class="tabular-nums">{{ inv.totals.shipping.rate }}%</td>
                    @if (inv.totals.intraState) {
                      <td class="tabular-nums">{{ inv.totals.shipping.cgst | money }}</td>
                      <td class="tabular-nums">{{ inv.totals.shipping.sgst | money }}</td>
                    } @else {
                      <td class="tabular-nums">{{ inv.totals.shipping.igst | money }}</td>
                    }
                  }
                  <td class="tabular-nums">{{ inv.totals.shipping.amount | money }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        <dl class="ml-auto grid max-w-xs gap-1 text-sm">
          @if (taxed()) {
            <div class="flex justify-between gap-4"><dt class="text-muted">{{ 'storefront.invoice.taxableTotal' | translate }}</dt><dd class="tabular-nums">{{ inv.totals.taxable | money }}</dd></div>
            @if (inv.totals.intraState) {
              <div class="flex justify-between gap-4"><dt class="text-muted">{{ 'storefront.invoice.cgst' | translate }}</dt><dd class="tabular-nums">{{ inv.totals.cgst | money }}</dd></div>
              <div class="flex justify-between gap-4"><dt class="text-muted">{{ 'storefront.invoice.sgst' | translate }}</dt><dd class="tabular-nums">{{ inv.totals.sgst | money }}</dd></div>
            } @else {
              <div class="flex justify-between gap-4"><dt class="text-muted">{{ 'storefront.invoice.igst' | translate }}</dt><dd class="tabular-nums">{{ inv.totals.igst | money }}</dd></div>
            }
          }
          <div class="flex justify-between gap-4 border-t border-line pt-2 text-base font-bold"><dt>{{ 'storefront.invoice.total' | translate }}</dt><dd class="tabular-nums">{{ inv.totals.total | money }}</dd></div>
        </dl>

        <footer class="mt-6 border-t border-line pt-3 text-xs text-muted">
          <p>{{ (inv.kind === 'tax_invoice' ? 'storefront.invoice.inclusiveNote' : 'storefront.invoice.bosNote') | translate }}</p>
          <p class="mt-1">{{ 'storefront.invoice.computerGenerated' | translate }}</p>
        </footer>
      </article>
    }
  `,
})
export class InvoiceDocument {
  private readonly language = inject(LanguageService);
  readonly invoice = input.required<Invoice | null>();
  protected readonly locale = computed(() => `${this.language.current()}-IN`);
  protected readonly taxed = computed(() => this.invoice()?.kind === 'tax_invoice');
  protected readonly hasDiscount = computed(() => (this.invoice()?.totals.discount ?? 0) > 0);
}
