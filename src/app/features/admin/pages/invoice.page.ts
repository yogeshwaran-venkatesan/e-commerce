import { ChangeDetectionStrategy, Component, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideArrowLeft, LucidePrinter } from '@lucide/angular';
import type { Invoice } from '../../../core/data/invoice';
import { InvoiceDocument } from '../../../shared/components/invoice-document.component';
import { AdminOrdersService } from '../data/admin-orders';

/** Route "/admin/orders/:id/invoice": the order's invoice, ready to print or save as PDF. */
@Component({
  selector: 'app-admin-invoice-page',
  imports: [RouterLink, TranslatePipe, InvoiceDocument, LucideArrowLeft, LucidePrinter],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="adm-no-print mb-4 flex flex-wrap items-center justify-between gap-2">
      <a [routerLink]="['/admin/orders', id()]" class="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
        <svg lucideArrowLeft [size]="16"></svg>{{ 'admin.invoicePage.back' | translate }}
      </a>
      @if (invoice()) {
        <button type="button" class="adm-btn adm-btn-primary" (click)="print()">
          <svg lucidePrinter [size]="16"></svg>{{ 'admin.invoicePage.print' | translate }}
        </button>
      }
    </div>
    @if (error(); as e) {
      <p class="adm-alert adm-alert-danger" role="alert">{{ 'admin.errors.' + e | translate }}</p>
    } @else if (loaded() && !invoice()) {
      <p class="adm-alert">{{ 'admin.invoicePage.notIssued' | translate }}</p>
    } @else if (invoice()) {
      <app-invoice-document class="mx-auto block max-w-4xl" [invoice]="invoice()" />
    } @else {
      <div class="adm-skeleton mx-auto h-96 max-w-4xl" role="status" [attr.aria-label]="'admin.common.loading' | translate"></div>
    }
  `,
})
export class AdminInvoicePage {
  private readonly orders = inject(AdminOrdersService);
  readonly id = input.required<string>();
  protected readonly invoice = signal<Invoice | null>(null);
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | null>(null);

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  private async load(id: string): Promise<void> {
    const res = await this.orders.invoiceForOrder(id);
    this.loaded.set(true);
    if (res.ok) this.invoice.set(res.data);
    else this.error.set(['FORBIDDEN', 'NETWORK'].includes(res.error) ? res.error : 'UNKNOWN');
  }

  protected print(): void {
    globalThis.print?.();
  }
}
