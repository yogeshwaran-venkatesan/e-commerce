import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideEye, LucideEyeOff, LucideInfo, LucideLoaderCircle, LucidePencil, LucidePlus, LucideTicketPercent, LucideTrash2 } from '@lucide/angular';
import { LanguageService } from '../../../core/i18n/language.service';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { AdminContext } from '../data/admin-context';
import {
  AdminMarketing,
  couponToForm,
  emptyCouponForm,
  normalizeCouponCode,
  scheduleState,
  validateCoupon,
  type Coupon,
  type CouponErrors,
  type CouponForm,
} from '../data/admin-marketing';
import { AdminPageHeader, LocalizedFields } from '../ui/admin-ui';

type CouponStatus = 'active' | 'inactive' | 'scheduled' | 'expired' | 'usedUp';

/**
 * Route "/admin/coupons" (owner only; ownerGuard + RLS coupons_owner_write).
 * Lists the shop's coupons and lets the owner create, edit, switch on/off and delete them.
 * Public coupons are listed for shoppers; private ones work only when typed at checkout.
 */
@Component({
  selector: 'app-coupons-page',
  imports: [
    DatePipe,
    TranslatePipe,
    MoneyPipe,
    AdminPageHeader,
    LocalizedFields,
    LucideEye,
    LucideEyeOff,
    LucideInfo,
    LucideLoaderCircle,
    LucidePencil,
    LucidePlus,
    LucideTicketPercent,
    LucideTrash2,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <adm-page-header [title]="'adminMarketing.coupons.title' | translate" [subtitle]="'adminMarketing.coupons.subtitle' | translate">
      @if (ctx.isOwner() && !form()) {
        <button type="button" class="adm-btn adm-btn-primary" (click)="openNew()">
          <svg lucidePlus [size]="16"></svg>{{ 'adminMarketing.coupons.new' | translate }}
        </button>
      }
    </adm-page-header>

    <div class="adm-alert mb-4">
      <svg lucideInfo [size]="18" class="mt-0.5 shrink-0 text-primary"></svg>
      <p>{{ 'adminMarketing.coupons.publicPrivateHelp' | translate }}</p>
    </div>

    <div aria-live="polite">
      @if (notice(); as n) {
        <p class="adm-alert adm-alert-success mb-4" role="status">{{ n | translate }}</p>
      }
    </div>
    @if (actionError(); as e) {
      <p class="adm-alert adm-alert-danger mb-4" role="alert">{{ errorKey(e) | translate }}</p>
    }

    @if (form(); as f) {
      <form class="adm-card mb-6 grid gap-4" novalidate (submit)="save($event)">
        <h2 #formHeading tabindex="-1" class="font-heading text-lg font-bold text-ink outline-none">
          {{ (editingId() ? 'adminMarketing.coupons.editTitle' : 'adminMarketing.coupons.newTitle') | translate }}
        </h2>

        <div class="grid gap-4 sm:grid-cols-2">
          <div>
            <label class="adm-label" for="cp-code">{{ 'adminMarketing.coupons.code' | translate }}<span class="text-danger"> *</span></label>
            <input id="cp-code" class="adm-field font-mono uppercase" maxlength="30" autocomplete="off" spellcheck="false"
                   [value]="f.code" (input)="setCode($any($event.target))"
                   [attr.aria-invalid]="!!errors().code" aria-describedby="cp-code-hint" />
            <p id="cp-code-hint" class="adm-hint">{{ 'adminMarketing.coupons.codeHint' | translate }}</p>
            @if (errors().code) { <p class="adm-error">{{ 'adminMarketing.coupons.errors.' + errors().code | translate }}</p> }
          </div>

          <fieldset>
            <legend class="adm-label">{{ 'adminMarketing.coupons.discountType' | translate }}</legend>
            <div class="flex flex-wrap gap-4">
              <label class="adm-check">
                <input type="radio" name="cp-type" value="percent" [checked]="f.discountType === 'percent'" (change)="patch('discountType', 'percent')" />
                {{ 'adminMarketing.coupons.typePercent' | translate }}
              </label>
              <label class="adm-check">
                <input type="radio" name="cp-type" value="flat" [checked]="f.discountType === 'flat'" (change)="patch('discountType', 'flat')" />
                {{ 'adminMarketing.coupons.typeFlat' | translate }}
              </label>
            </div>
          </fieldset>

          <div>
            <label class="adm-label" for="cp-value">
              {{ (f.discountType === 'percent' ? 'adminMarketing.coupons.valuePercent' : 'adminMarketing.coupons.valueFlat') | translate }}<span class="text-danger"> *</span>
            </label>
            <input id="cp-value" class="adm-field" inputmode="decimal" autocomplete="off" [value]="f.value" (input)="patch('value', $any($event.target).value)"
                   [attr.aria-invalid]="!!errors().value" />
            @if (errors().value) { <p class="adm-error">{{ 'adminMarketing.coupons.errors.' + errors().value | translate }}</p> }
          </div>

          @if (f.discountType === 'percent') {
            <div>
              <label class="adm-label" for="cp-max">{{ 'adminMarketing.coupons.maxDiscount' | translate }}</label>
              <input id="cp-max" class="adm-field" inputmode="decimal" autocomplete="off" [value]="f.maxDiscount" (input)="patch('maxDiscount', $any($event.target).value)"
                     [attr.aria-invalid]="!!errors().maxDiscount" aria-describedby="cp-max-hint" />
              <p id="cp-max-hint" class="adm-hint">{{ 'adminMarketing.coupons.maxDiscountHint' | translate }}</p>
              @if (errors().maxDiscount) { <p class="adm-error">{{ 'adminMarketing.coupons.errors.' + errors().maxDiscount | translate }}</p> }
            </div>
          }

          <div>
            <label class="adm-label" for="cp-min">{{ 'adminMarketing.coupons.minOrder' | translate }}</label>
            <input id="cp-min" class="adm-field" inputmode="decimal" autocomplete="off" [value]="f.minOrder" (input)="patch('minOrder', $any($event.target).value)"
                   [attr.aria-invalid]="!!errors().minOrder" aria-describedby="cp-min-hint" />
            <p id="cp-min-hint" class="adm-hint">{{ 'adminMarketing.coupons.minOrderHint' | translate }}</p>
            @if (errors().minOrder) { <p class="adm-error">{{ 'adminMarketing.coupons.errors.' + errors().minOrder | translate }}</p> }
          </div>

          <div>
            <label class="adm-label" for="cp-limit">{{ 'adminMarketing.coupons.usageLimit' | translate }}</label>
            <input id="cp-limit" class="adm-field" inputmode="numeric" autocomplete="off" [value]="f.usageLimit" (input)="patch('usageLimit', $any($event.target).value)"
                   [attr.aria-invalid]="!!errors().usageLimit" aria-describedby="cp-limit-hint" />
            <p id="cp-limit-hint" class="adm-hint">
              {{ 'adminMarketing.coupons.usageLimitHint' | translate }}
              @if (editingUsed() !== null) { {{ 'adminMarketing.coupons.usedSoFar' | translate: { count: editingUsed() } }} }
            </p>
            @if (errors().usageLimit) { <p class="adm-error">{{ 'adminMarketing.coupons.errors.' + errors().usageLimit | translate }}</p> }
          </div>

          <div>
            <label class="adm-label" for="cp-start">{{ 'adminMarketing.common.startDate' | translate }}</label>
            <input id="cp-start" type="date" class="adm-field" [value]="f.startDate" (input)="patch('startDate', $any($event.target).value)" aria-describedby="cp-dates-hint" />
          </div>
          <div>
            <label class="adm-label" for="cp-end">{{ 'adminMarketing.common.endDate' | translate }}</label>
            <input id="cp-end" type="date" class="adm-field" [value]="f.endDate" (input)="patch('endDate', $any($event.target).value)"
                   [attr.aria-invalid]="!!errors().endDate" aria-describedby="cp-dates-hint" />
            @if (errors().endDate) { <p class="adm-error">{{ 'adminMarketing.common.errors.' + errors().endDate | translate }}</p> }
          </div>
          <p id="cp-dates-hint" class="adm-hint sm:col-span-2 -mt-2">{{ 'adminMarketing.common.datesHint' | translate }}</p>
        </div>

        <adm-localized [label]="'adminMarketing.coupons.description' | translate" [value]="f.description" (valueChange)="patch('description', $event)" [maxLength]="200" />
        <p class="adm-hint -mt-2">{{ 'adminMarketing.coupons.descriptionHint' | translate }}</p>

        <div class="grid gap-1">
          <label class="adm-check">
            <input type="checkbox" [checked]="f.isPublic" (change)="patch('isPublic', $any($event.target).checked)" aria-describedby="cp-public-hint" />
            {{ 'adminMarketing.coupons.isPublic' | translate }}
          </label>
          <p id="cp-public-hint" class="adm-hint -mt-1 ml-7">{{ 'adminMarketing.coupons.isPublicHint' | translate }}</p>
          <label class="adm-check">
            <input type="checkbox" [checked]="f.isActive" (change)="patch('isActive', $any($event.target).checked)" />
            {{ 'adminMarketing.coupons.isActive' | translate }}
          </label>
        </div>

        @if (formError(); as e) {
          <p class="adm-alert adm-alert-danger" role="alert">{{ errorKey(e) | translate }}</p>
        }

        <div class="flex flex-wrap gap-2">
          <button type="submit" class="adm-btn adm-btn-primary" [disabled]="saving()">
            @if (saving()) { <svg lucideLoaderCircle [size]="16" class="animate-spin"></svg>{{ 'admin.common.saving' | translate }} } @else { {{ 'admin.common.save' | translate }} }
          </button>
          <button type="button" class="adm-btn" (click)="closeForm()" [disabled]="saving()">{{ 'admin.common.cancel' | translate }}</button>
        </div>
      </form>
    }

    @switch (state()) {
      @case ('loading') {
        <div class="grid gap-2" role="status" [attr.aria-label]="'admin.common.loading' | translate">
          @for (i of [0, 1, 2]; track i) { <div class="adm-skeleton h-12"></div> }
        </div>
      }
      @case ('error') {
        <div class="adm-alert adm-alert-danger" role="alert">
          <p class="flex-1">{{ errorKey(loadError()) | translate }}</p>
          <button type="button" class="adm-btn adm-btn-sm" (click)="load()">{{ 'admin.common.retry' | translate }}</button>
        </div>
      }
      @default {
        @if (!coupons().length) {
          <div class="adm-card text-center text-sm text-muted">
            <svg lucideTicketPercent [size]="28" class="mx-auto mb-2 text-muted"></svg>
            {{ 'adminMarketing.coupons.empty' | translate }}
          </div>
        } @else {
          <div class="adm-card overflow-x-auto p-0 sm:p-0">
            <table class="adm-table">
              <thead>
                <tr>
                  <th scope="col">{{ 'adminMarketing.coupons.code' | translate }}</th>
                  <th scope="col">{{ 'adminMarketing.coupons.discount' | translate }}</th>
                  <th scope="col">{{ 'adminMarketing.coupons.minOrderShort' | translate }}</th>
                  <th scope="col">{{ 'adminMarketing.common.validity' | translate }}</th>
                  <th scope="col">{{ 'adminMarketing.coupons.used' | translate }}</th>
                  <th scope="col">{{ 'adminMarketing.coupons.visibility' | translate }}</th>
                  <th scope="col">{{ 'adminMarketing.common.status' | translate }}</th>
                  @if (ctx.isOwner()) { <th scope="col"><span class="sr-only">{{ 'admin.common.actions' | translate }}</span></th> }
                </tr>
              </thead>
              <tbody>
                @for (c of coupons(); track c.id) {
                  <tr>
                    <td>
                      <span class="font-mono font-semibold">{{ c.code }}</span>
                      @if (c.description) { <span class="block max-w-56 truncate text-xs text-muted">{{ lang.text(c.description) }}</span> }
                    </td>
                    <td class="whitespace-nowrap">
                      @if (c.discountType === 'percent') {
                        @if (c.maxDiscount) {
                          {{ 'adminMarketing.coupons.summaryPercentMax' | translate: { value: c.discountValue, max: (c.maxDiscount | money) } }}
                        } @else {
                          {{ 'adminMarketing.coupons.summaryPercent' | translate: { value: c.discountValue } }}
                        }
                      } @else {
                        {{ 'adminMarketing.coupons.summaryFlat' | translate: { amount: (c.discountValue | money) } }}
                      }
                    </td>
                    <td class="whitespace-nowrap tabular-nums">{{ c.minOrder ? (c.minOrder | money) : ('adminMarketing.coupons.anyOrder' | translate) }}</td>
                    <td class="whitespace-nowrap text-xs">
                      @if (c.startsAt && c.endsAt) {
                        {{ 'adminMarketing.common.fromTo' | translate: { from: (c.startsAt | date: 'mediumDate'), to: (lastDay(c.endsAt) | date: 'mediumDate') } }}
                      } @else if (c.startsAt) {
                        {{ 'adminMarketing.common.from' | translate: { from: (c.startsAt | date: 'mediumDate') } }}
                      } @else if (c.endsAt) {
                        {{ 'adminMarketing.common.until' | translate: { to: (lastDay(c.endsAt) | date: 'mediumDate') } }}
                      } @else {
                        <span class="text-muted">{{ 'adminMarketing.common.always' | translate }}</span>
                      }
                    </td>
                    <td class="whitespace-nowrap tabular-nums">
                      {{ c.usageLimit ? c.usedCount + ' / ' + c.usageLimit : ('adminMarketing.coupons.usedUnlimited' | translate: { count: c.usedCount }) }}
                    </td>
                    <td>
                      <span class="adm-badge" [class.adm-badge-primary]="c.isPublic">
                        {{ (c.isPublic ? 'adminMarketing.coupons.public' : 'adminMarketing.coupons.private') | translate }}
                      </span>
                    </td>
                    <td><span [class]="statusClass(status(c))">{{ 'adminMarketing.coupons.status.' + status(c) | translate }}</span></td>
                    @if (ctx.isOwner()) {
                      <td>
                        @if (confirmingId() === c.id) {
                          <div class="flex flex-wrap items-center justify-end gap-2" role="group" [attr.aria-label]="'admin.common.confirmDelete' | translate">
                            <span class="text-xs text-danger">{{ 'admin.common.confirmDelete' | translate }}</span>
                            <button type="button" class="adm-btn adm-btn-sm adm-btn-danger" [disabled]="busyId() === c.id" (click)="remove(c)">{{ 'admin.common.delete' | translate }}</button>
                            <button type="button" class="adm-btn adm-btn-sm" (click)="confirmingId.set(null)">{{ 'admin.common.cancel' | translate }}</button>
                          </div>
                        } @else {
                          <div class="flex justify-end gap-1">
                            <button type="button" class="adm-btn adm-btn-sm" [disabled]="busyId() === c.id" (click)="toggleActive(c)"
                                    [attr.aria-label]="(c.isActive ? 'adminMarketing.coupons.deactivate' : 'adminMarketing.coupons.activate') | translate: { code: c.code }">
                              @if (c.isActive) { <svg lucideEyeOff [size]="14"></svg> } @else { <svg lucideEye [size]="14"></svg> }
                              <span class="hidden xl:inline">{{ (c.isActive ? 'adminMarketing.common.turnOff' : 'adminMarketing.common.turnOn') | translate }}</span>
                            </button>
                            <button type="button" class="adm-btn adm-btn-sm" (click)="openEdit(c)" [attr.aria-label]="'adminMarketing.coupons.editCode' | translate: { code: c.code }">
                              <svg lucidePencil [size]="14"></svg>
                            </button>
                            <button type="button" class="adm-btn adm-btn-sm adm-btn-danger" (click)="confirmingId.set(c.id)" [attr.aria-label]="'adminMarketing.coupons.deleteCode' | translate: { code: c.code }">
                              <svg lucideTrash2 [size]="14"></svg>
                            </button>
                          </div>
                        }
                      </td>
                    }
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      }
    }
  `,
})
export class AdminCouponsPage {
  protected readonly ctx = inject(AdminContext);
  protected readonly lang = inject(LanguageService);
  private readonly api = inject(AdminMarketing);
  private readonly injector = inject(Injector);
  private readonly formHeading = viewChild<ElementRef<HTMLElement>>('formHeading');

  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly loadError = signal('UNKNOWN');
  protected readonly coupons = signal<Coupon[]>([]);

  protected readonly form = signal<CouponForm | null>(null);
  protected readonly editingId = signal<string | null>(null);
  protected readonly editingUsed = signal<number | null>(null);
  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  protected readonly formError = signal<string | null>(null);
  /** Errors are shown only after the first save attempt, then live. */
  protected readonly errors = computed<CouponErrors>(() => {
    const f = this.form();
    return f && this.submitted() ? validateCoupon(f).errors : {};
  });

  protected readonly confirmingId = signal<string | null>(null);
  protected readonly busyId = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.state.set('loading');
    const r = await this.api.listCoupons();
    if (r.ok) {
      this.coupons.set(r.data);
      this.state.set('ready');
    } else {
      this.loadError.set(r.error);
      this.state.set('error');
    }
  }

  protected openNew(): void {
    this.openForm(null, emptyCouponForm(), null);
  }

  protected openEdit(c: Coupon): void {
    this.openForm(c.id, couponToForm(c), c.usedCount);
  }

  private openForm(id: string | null, f: CouponForm, used: number | null): void {
    this.editingId.set(id);
    this.editingUsed.set(used);
    this.form.set(f);
    this.submitted.set(false);
    this.formError.set(null);
    this.notice.set(null);
    this.actionError.set(null);
    afterNextRender(() => this.formHeading()?.nativeElement.focus(), { injector: this.injector });
  }

  protected closeForm(): void {
    this.form.set(null);
    this.editingId.set(null);
  }

  protected patch<K extends keyof CouponForm>(key: K, value: CouponForm[K]): void {
    this.form.update((f) => (f ? { ...f, [key]: value } : f));
  }

  protected setCode(el: HTMLInputElement): void {
    const code = normalizeCouponCode(el.value);
    if (el.value !== code) el.value = code;
    this.patch('code', code);
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    const f = this.form();
    if (!f || this.saving()) return;
    this.submitted.set(true);
    const { row } = validateCoupon(f);
    if (!row) {
      this.formError.set('INVALID_INPUT');
      return;
    }
    this.formError.set(null);
    this.saving.set(true);
    const r = await this.api.saveCoupon(this.editingId(), row);
    this.saving.set(false);
    if (!r.ok) {
      this.formError.set(r.error === 'DUPLICATE' ? 'CODE_TAKEN' : r.error);
      return;
    }
    this.closeForm();
    this.notice.set('adminMarketing.coupons.saved');
    await this.load();
  }

  protected async toggleActive(c: Coupon): Promise<void> {
    this.busyId.set(c.id);
    this.actionError.set(null);
    this.notice.set(null);
    const r = await this.api.setCouponActive(c.id, !c.isActive);
    this.busyId.set(null);
    if (!r.ok) {
      this.actionError.set(r.error);
      return;
    }
    this.coupons.update((list) => list.map((x) => (x.id === c.id ? { ...x, isActive: !c.isActive } : x)));
    this.notice.set(c.isActive ? 'adminMarketing.coupons.deactivated' : 'adminMarketing.coupons.activated');
  }

  protected async remove(c: Coupon): Promise<void> {
    this.busyId.set(c.id);
    this.actionError.set(null);
    this.notice.set(null);
    const r = await this.api.deleteCoupon(c.id);
    this.busyId.set(null);
    this.confirmingId.set(null);
    if (!r.ok) {
      this.actionError.set(r.error);
      return;
    }
    this.coupons.update((list) => list.filter((x) => x.id !== c.id));
    if (this.editingId() === c.id) this.closeForm();
    this.notice.set('adminMarketing.coupons.deleted');
  }

  protected status(c: Coupon): CouponStatus {
    if (!c.isActive) return 'inactive';
    const s = scheduleState(c.startsAt, c.endsAt);
    if (s === 'ended') return 'expired';
    if (s === 'scheduled') return 'scheduled';
    if (c.usageLimit !== null && c.usedCount >= c.usageLimit) return 'usedUp';
    return 'active';
  }

  protected statusClass(s: CouponStatus): string {
    return s === 'active' ? 'adm-badge adm-badge-success' : s === 'scheduled' ? 'adm-badge adm-badge-warning' : s === 'inactive' ? 'adm-badge' : 'adm-badge adm-badge-danger';
  }

  /** ends_at is the moment after the last valid day; show that last day. */
  protected lastDay(iso: string): Date {
    return new Date(new Date(iso).getTime() - 1);
  }

  protected errorKey(code: string | null): string {
    if (code === 'CODE_TAKEN') return 'adminMarketing.coupons.errors.codeTaken';
    return 'admin.errors.' + (code ?? 'UNKNOWN');
  }
}
