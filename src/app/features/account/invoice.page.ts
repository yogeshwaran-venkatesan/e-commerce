import { ChangeDetectionStrategy, Component, PLATFORM_ID, effect, inject, input, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Meta } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideArrowLeft, LucidePrinter } from '@lucide/angular';
import { loadInvoice, type Invoice } from '../../core/data/invoice';
import { SupabaseService } from '../../core/supabase/supabase.service';
import { InvoiceDocument } from '../../shared/components/invoice-document.component';

/**
 * Route "/account/orders/:id/invoice" (signed-in customers; authGuard): the GST invoice the shop
 * issued for this order, ready to print or save as PDF. RLS returns it only to the order's customer.
 */
@Component({
  selector: 'app-customer-invoice-page',
  imports: [RouterLink, TranslatePipe, InvoiceDocument, LucideArrowLeft, LucidePrinter],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
        <a [routerLink]="['/account/orders', id()]" class="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
          <svg lucideArrowLeft [size]="16"></svg>{{ 'storefront.invoice.backToOrder' | translate }}
        </a>
        @if (invoice()) {
          <button type="button" class="inline-flex h-10 items-center gap-2 rounded-btn bg-primary px-4 text-sm font-semibold text-primary-contrast hover:opacity-90" (click)="print()">
            <svg lucidePrinter [size]="16"></svg>{{ 'storefront.invoice.print' | translate }}
          </button>
        }
      </div>
      @switch (state()) {
        @case ('ready') {
          <app-invoice-document [invoice]="invoice()" />
        }
        @case ('none') {
          <p class="rounded-card border border-line bg-surface p-5 text-sm text-muted">{{ 'storefront.invoice.notIssued' | translate }}</p>
        }
        @case ('error') {
          <p class="rounded-card border border-line bg-surface p-5 text-sm text-danger" role="alert">{{ 'storefront.orders.loadError' | translate }}</p>
        }
        @default {
          <div class="h-96 animate-pulse rounded-card bg-line/40" role="status" [attr.aria-label]="'storefront.invoice.loading' | translate"></div>
        }
      }
    </div>
  `,
})
export class CustomerInvoicePage {
  private readonly supabase = inject(SupabaseService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  readonly id = input.required<string>();
  protected readonly invoice = signal<Invoice | null>(null);
  protected readonly state = signal<'loading' | 'ready' | 'none' | 'error'>('loading');

  constructor() {
    inject(Meta).updateTag({ name: 'robots', content: 'noindex' });
    if (this.isBrowser) {
      effect(() => void this.load(this.id()));
    }
  }

  private async load(id: string): Promise<void> {
    try {
      const inv = await loadInvoice(await this.supabase.db(), id);
      this.invoice.set(inv);
      this.state.set(inv ? 'ready' : 'none');
    } catch {
      this.state.set('error');
    }
  }

  protected print(): void {
    globalThis.print?.();
  }
}
