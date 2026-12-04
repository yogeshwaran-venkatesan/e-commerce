import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, effect, inject, signal } from '@angular/core';
import { DatePipe, isPlatformBrowser } from '@angular/common';
import { Meta, Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { LucideChevronRight, LucideLayoutDashboard, LucideLoaderCircle, LucideLogOut, LucideMapPin, LucidePackage, LucideTrash2, LucideUserRound } from '@lucide/angular';
import { AuthService, type AuthErrorCode } from '../../core/auth/auth.service';
import { ShopConfigService } from '../../core/config/shop-config.service';
import { AddressService, type SavedAddress } from '../../core/data/address.service';
import { OrderService } from '../../core/data/order.service';
import { LanguageService } from '../../core/i18n/language.service';
import type { Page } from '../../core/models/catalog';
import type { OrderSummary } from '../../core/models/commerce';
import { CatalogStore } from '../../core/stores/catalog.store';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { BuyAgainComponent } from '../../layouts/shared/buy-again.component';

type Tab = 'orders' | 'addresses' | 'profile';

/**
 * Route "/account" (signed-in customers; authGuard). Tabs: My orders (paged list →
 * /account/orders/:id), Saved addresses (make default / delete), Profile (name, phone).
 * Shop owners/staff also get a link to the admin panel (/admin).
 */
@Component({
  selector: 'app-account-page',
  imports: [RouterLink, DatePipe, TranslatePipe, MoneyPipe, BuyAgainComponent, LucideChevronRight, LucideLayoutDashboard, LucideLoaderCircle, LucideLogOut, LucideMapPin, LucidePackage, LucideTrash2, LucideUserRound],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .field {
      display: block;
      width: 100%;
      height: 2.75rem;
      border-radius: var(--radius-button);
      border: 1px solid var(--border);
      background: var(--surface);
      padding: 0 0.75rem;
      font-size: 0.875rem;
      color: var(--text);
    }
    .field:focus {
      outline: 2px solid var(--primary);
      outline-offset: -1px;
    }
  `,
  template: `
    <div class="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <header class="flex flex-wrap items-center justify-between gap-4">
        <div class="flex items-center gap-3">
          <span class="grid size-12 place-items-center rounded-full bg-primary/10 text-primary"><svg lucideUserRound [size]="24"></svg></span>
          <div>
            <h1 class="font-heading text-2xl font-bold text-ink">{{ 'storefront.account.title.account' | translate }}</h1>
            <p class="text-sm text-muted">{{ auth.customer()?.fullName || auth.customer()?.email || auth.customer()?.phone }}</p>
          </div>
        </div>
        <div class="flex flex-wrap gap-2">
          @if (auth.isAdmin()) {
            <a routerLink="/admin" class="inline-flex h-10 items-center gap-2 rounded-btn bg-primary px-4 text-sm font-semibold text-primary-contrast hover:opacity-90">
              <svg lucideLayoutDashboard [size]="16"></svg>{{ 'storefront.account.adminPanel' | translate }}
            </a>
          }
          <button type="button" class="inline-flex h-10 items-center gap-2 rounded-btn border border-line px-4 text-sm font-semibold text-ink hover:bg-canvas" (click)="signOut()">
            <svg lucideLogOut [size]="16"></svg>{{ 'storefront.account.signOut' | translate }}
          </button>
        </div>
      </header>

      <div class="mt-6 flex gap-1 border-b border-line" role="tablist">
        @for (t of tabs; track t.id) {
          <button
            type="button"
            role="tab"
            [attr.aria-selected]="tab() === t.id"
            class="-mb-px inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors"
            [class]="tab() === t.id ? 'border-primary text-ink' : 'border-transparent text-muted hover:text-ink'"
            (click)="selectTab(t.id)"
          >
            @switch (t.id) {
              @case ('orders') {
                <svg lucidePackage [size]="16"></svg>
              }
              @case ('addresses') {
                <svg lucideMapPin [size]="16"></svg>
              }
              @default {
                <svg lucideUserRound [size]="16"></svg>
              }
            }
            {{ t.label | translate }}
          </button>
        }
      </div>

      <div class="mt-6">
        @switch (tab()) {
          @case ('orders') {
            @if (ordersState() === 'loading') {
              <div class="space-y-3" aria-hidden="true">
                @for (i of [0, 1, 2]; track i) {
                  <div class="skeleton h-20 rounded-card"></div>
                }
              </div>
            } @else if (ordersState() === 'error') {
              <p class="text-sm text-danger">{{ 'storefront.orders.loadError' | translate }}</p>
            } @else if (!orders()?.items?.length) {
              <div class="rounded-card border border-dashed border-line bg-surface px-6 py-12 text-center">
                <p class="font-semibold text-ink">{{ 'storefront.orders.none' | translate }}</p>
                <a routerLink="/products" class="mt-4 inline-flex h-10 items-center rounded-btn bg-primary px-5 text-sm font-semibold text-primary-contrast hover:opacity-90">{{ 'storefront.cart.startShopping' | translate }}</a>
              </div>
            } @else {
              <ul class="space-y-3">
                @for (o of orders()!.items; track o.id) {
                  <li>
                    <a [routerLink]="['/account/orders', o.id]" class="flex items-center gap-4 rounded-card border border-line bg-surface p-4 transition-colors hover:border-primary/50">
                      <span class="min-w-0 flex-1">
                        <span class="block font-semibold text-ink">{{ 'storefront.orders.orderNumber' | translate: { number: o.orderNumber } }}</span>
                        <span class="block text-xs text-muted">{{ o.createdAt | date: 'mediumDate' }} · {{ 'storefront.orders.itemCount' | translate: { count: o.itemCount } }}</span>
                      </span>
                      <span class="text-right">
                        <span class="block font-semibold tabular-nums text-ink">{{ o.total | money }}</span>
                        <span class="mt-0.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold" [class]="badge(o.status)">{{ 'storefront.orders.statuses.' + o.status | translate }}</span>
                      </span>
                      <svg lucideChevronRight [size]="18" class="text-muted"></svg>
                    </a>
                    @if (o.status !== 'pending_payment') {
                      <app-buy-again
                        class="mt-1.5 pl-4"
                        [orderId]="o.id"
                        label="engage.reorder.buyAgainNamed"
                        [labelParams]="{ number: o.orderNumber }"
                        buttonClass="inline-flex h-9 items-center gap-1.5 rounded-btn px-2 text-xs font-semibold text-primary hover:bg-primary/5 disabled:opacity-60"
                      />
                    }
                  </li>
                }
              </ul>
              @if (orders()!.pageCount > 1) {
                <div class="mt-5 flex items-center justify-center gap-3 text-sm">
                  <button type="button" class="h-9 rounded-btn border border-line px-4 font-semibold text-ink disabled:opacity-40" [disabled]="orders()!.page <= 1" (click)="loadOrders(orders()!.page - 1)">{{ 'storefront.orders.prev' | translate }}</button>
                  <span class="text-muted tabular-nums">{{ orders()!.page }} / {{ orders()!.pageCount }}</span>
                  <button type="button" class="h-9 rounded-btn border border-line px-4 font-semibold text-ink disabled:opacity-40" [disabled]="orders()!.page >= orders()!.pageCount" (click)="loadOrders(orders()!.page + 1)">{{ 'storefront.orders.next' | translate }}</button>
                </div>
              }
            }
          }
          @case ('addresses') {
            @if (addresses() === null) {
              <div class="skeleton h-24 rounded-card" aria-hidden="true"></div>
            } @else if (!addresses()!.length) {
              <p class="rounded-card border border-dashed border-line bg-surface px-6 py-10 text-center text-sm text-muted">{{ 'storefront.account.noAddresses' | translate }}</p>
            } @else {
              <ul class="grid gap-3 sm:grid-cols-2">
                @for (a of addresses()!; track a.id) {
                  <li class="rounded-card border bg-surface p-4 text-sm" [class]="a.isDefault ? 'border-primary' : 'border-line'">
                    <p class="font-semibold text-ink">
                      {{ a.fullName }}
                      @if (a.isDefault) {
                        <span class="ml-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">{{ 'storefront.account.default' | translate }}</span>
                      }
                    </p>
                    <p class="mt-1 text-muted">{{ a.line1 }}{{ a.line2 ? ', ' + a.line2 : '' }}, {{ a.city }}, {{ a.state }} {{ a.pincode }}</p>
                    <p class="text-muted">{{ a.phone }}</p>
                    <div class="mt-3 flex gap-4">
                      @if (!a.isDefault) {
                        <button type="button" class="text-xs font-semibold text-primary hover:underline" (click)="makeDefault(a.id)">{{ 'storefront.account.makeDefault' | translate }}</button>
                      }
                      <button type="button" class="inline-flex items-center gap-1 text-xs font-semibold text-danger hover:underline" (click)="removeAddress(a.id)">
                        <svg lucideTrash2 [size]="13"></svg>{{ 'storefront.account.delete' | translate }}
                      </button>
                    </div>
                  </li>
                }
              </ul>
            }
            <p class="mt-4 text-xs text-muted">{{ 'storefront.account.addressHint' | translate }}</p>
          }
          @default {
            <form class="max-w-md space-y-4" novalidate (submit)="saveProfile($event)">
              <div>
                <label for="acc-name" class="text-sm font-medium text-ink">{{ 'storefront.checkout.fields.fullName' | translate }}</label>
                <input id="acc-name" name="name" class="field mt-1.5" maxlength="120" autocomplete="name" [value]="auth.customer()?.fullName ?? ''" />
              </div>
              <div>
                <label for="acc-phone" class="text-sm font-medium text-ink">{{ 'storefront.checkout.fields.phone' | translate }}</label>
                <input id="acc-phone" name="phone" type="tel" class="field mt-1.5" maxlength="20" autocomplete="tel" [value]="auth.customer()?.phone ?? ''" />
              </div>
              <div>
                <span class="text-sm font-medium text-ink">{{ 'storefront.checkout.fields.email' | translate }}</span>
                <p class="mt-1.5 text-sm text-muted">{{ auth.customer()?.email || '—' }}</p>
              </div>
              @if (profileError(); as e) {
                <p class="rounded-btn bg-danger/10 p-2.5 text-sm text-danger" role="alert">{{ 'storefront.auth.errors.' + e | translate }}</p>
              }
              @if (profileSaved()) {
                <p class="rounded-btn bg-success/10 p-2.5 text-sm text-ink" role="status">{{ 'storefront.account.saved' | translate }}</p>
              }
              <button type="submit" class="inline-flex h-11 items-center gap-2 rounded-btn bg-primary px-6 text-sm font-semibold text-primary-contrast hover:opacity-90 disabled:opacity-60" [disabled]="savingProfile()">
                @if (savingProfile()) {
                  <svg lucideLoaderCircle [size]="16" class="animate-spin"></svg>
                }
                {{ 'storefront.account.save' | translate }}
              </button>
            </form>
          }
        }
      </div>
    </div>
  `,
})
export class AccountPage {
  protected readonly auth = inject(AuthService);
  private readonly orderService = inject(OrderService);
  private readonly addressService = inject(AddressService);
  private readonly router = inject(Router);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly tabs: { id: Tab; label: string }[] = [
    { id: 'orders', label: 'storefront.orders.myOrders' },
    { id: 'addresses', label: 'storefront.account.addresses' },
    { id: 'profile', label: 'storefront.account.profile' },
  ];
  protected readonly tab = signal<Tab>('orders');
  protected readonly orders = signal<Page<OrderSummary> | null>(null);
  protected readonly ordersState = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly addresses = signal<SavedAddress[] | null>(null);
  protected readonly savingProfile = signal(false);
  protected readonly profileSaved = signal(false);
  protected readonly profileError = signal<AuthErrorCode | null>(null);

  constructor() {
    const title = inject(Title);
    const meta = inject(Meta);
    const translate = inject(TranslateService);
    const shop = inject(ShopConfigService);
    const language = inject(LanguageService);
    void inject(CatalogStore).ensureCategories();
    meta.updateTag({ name: 'robots', content: 'noindex' });
    inject(DestroyRef).onDestroy(() => meta.removeTag("name='robots'"));
    effect(() => {
      const cfg = shop.config();
      language.current();
      if (cfg) title.setTitle(`${translate.instant('storefront.account.title.account')} | ${language.text(cfg.name)}`);
    });
    if (this.isBrowser) void this.auth.ready.then(() => this.loadOrders(1));
  }

  protected selectTab(t: Tab): void {
    this.tab.set(t);
    this.profileSaved.set(false);
    if (t === 'addresses' && this.addresses() === null) void this.loadAddresses();
  }

  async loadOrders(page: number): Promise<void> {
    this.ordersState.set('loading');
    try {
      const customer = this.auth.customer();
      if (!customer) throw new Error('not signed in');
      this.orders.set(await this.orderService.listMyOrders(customer.id, page, 10));
      this.ordersState.set('ready');
    } catch {
      this.ordersState.set('error');
    }
  }

  private async loadAddresses(): Promise<void> {
    try {
      this.addresses.set(await this.addressService.list());
    } catch {
      this.addresses.set([]);
    }
  }

  protected async makeDefault(id: string): Promise<void> {
    await this.addressService.makeDefault(id).catch(() => undefined);
    await this.loadAddresses();
  }

  protected async removeAddress(id: string): Promise<void> {
    await this.addressService.remove(id).catch(() => undefined);
    await this.loadAddresses();
  }

  protected async saveProfile(event: Event): Promise<void> {
    event.preventDefault();
    const form = new FormData(event.target as HTMLFormElement);
    this.savingProfile.set(true);
    this.profileSaved.set(false);
    this.profileError.set(null);
    try {
      const r = await this.auth.updateProfile({ fullName: String(form.get('name') ?? ''), phone: String(form.get('phone') ?? '').trim() || null });
      if (r.ok) this.profileSaved.set(true);
      else this.profileError.set(r.error);
    } finally {
      this.savingProfile.set(false);
    }
  }

  protected async signOut(): Promise<void> {
    await this.auth.signOut();
    await this.router.navigateByUrl('/');
  }

  protected badge(status: string): string {
    switch (status) {
      case 'delivered':
        return 'bg-success/15 text-success';
      case 'cancelled':
      case 'refunded':
        return 'bg-danger/10 text-danger';
      case 'pending_payment':
        return 'bg-warning/15 text-warning';
      default:
        return 'bg-primary/10 text-primary';
    }
  }
}
