import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideLock, LucidePlus, LucideTrash2, LucideTriangleAlert } from '@lucide/angular';
import type { LocalizedText, ShopConfig } from '../../../../core/config/shop-config.model';
import { MAX_PAISE, MAX_PINCODES, parsePincodes, parseWhole, razorpayKeyValid, shippingOptionId, SHIPPING_ID_PATTERN, type SettingsPatch } from '../../data/admin-settings';
import { LocalizedFields, cleanLocalized, paiseToRupees, rupeesToPaise } from '../../ui/admin-ui';
import { SettingsCard, SettingsInput, SettingsSection } from './settings-ui';

/** Rupees typed by the owner → paise within the schema's range; null if invalid. */
function amount(v: string): number | null {
  const p = rupeesToPaise(v);
  return p !== null && p <= MAX_PAISE ? p : null;
}

/** Razorpay public key id + mode, Cash on Delivery. The key SECRET is never entered here. */
@Component({
  selector: 'adm-settings-payments',
  imports: [TranslatePipe, SettingsCard, SettingsInput, LucideLock, LucideTriangleAlert],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form novalidate (submit)="submit($event)">
      <adm-settings-card
        [heading]="'adminSettings.payments.title' | translate"
        [description]="'adminSettings.payments.description' | translate"
        [saving]="saving()"
        [result]="result()"
      >
        <fieldset class="space-y-4">
          <legend class="font-heading text-base font-semibold text-ink">{{ 'adminSettings.payments.razorpay' | translate }}</legend>
          <fieldset>
            <legend class="adm-label">{{ 'adminSettings.payments.mode' | translate }}</legend>
            <div class="flex flex-wrap gap-x-6">
              <label class="adm-check"><input type="radio" name="rzp-mode" value="test" [checked]="mode() === 'test'" (change)="mode.set('test')" />{{ 'adminSettings.payments.modeTest' | translate }}</label>
              <label class="adm-check"><input type="radio" name="rzp-mode" value="live" [checked]="mode() === 'live'" (change)="mode.set('live')" />{{ 'adminSettings.payments.modeLive' | translate }}</label>
            </div>
            <p class="adm-hint">{{ 'adminSettings.payments.modeHint' | translate }}</p>
          </fieldset>
          <adm-input
            [label]="'adminSettings.payments.keyId' | translate"
            [(value)]="keyId"
            [maxlength]="45"
            [ltr]="true"
            [placeholder]="'rzp_' + mode() + '_…'"
            [hint]="'adminSettings.payments.keyIdHint' | translate"
            [error]="issue('payments.razorpay.keyId') ? ('adminSettings.payments.keyIdInvalid' | translate: { mode: mode() }) : ''"
          />
          <div class="adm-alert">
            <svg lucideLock [size]="18" class="mt-0.5 shrink-0 text-primary"></svg>
            <p>{{ 'adminSettings.payments.secretNote' | translate }}</p>
          </div>
        </fieldset>

        <fieldset class="space-y-4 border-t border-line pt-5">
          <legend class="sr-only">{{ 'adminSettings.payments.cod' | translate }}</legend>
          <label class="adm-check font-semibold">
            <input type="checkbox" [checked]="codEnabled()" (change)="codEnabled.set($any($event.target).checked)" />{{ 'adminSettings.payments.cod' | translate }}
          </label>
          @if (codEnabled()) {
            <adm-input
              [label]="'adminSettings.payments.codMax' | translate"
              [(value)]="codMax"
              inputmode="decimal"
              [maxlength]="12"
              [optional]="true"
              [ltr]="true"
              [hint]="'adminSettings.payments.codMaxHint' | translate"
              [error]="issue('payments.cod') ? ('adminSettings.common.amountInvalid' | translate) : ''"
            />
          }
        </fieldset>

        @if (!keyId().trim() && !codEnabled()) {
          <div class="adm-alert adm-alert-warning">
            <svg lucideTriangleAlert [size]="18" class="mt-0.5 shrink-0"></svg>
            <p>{{ 'adminSettings.payments.noPaymentWarning' | translate }}</p>
          </div>
        }
      </adm-settings-card>
    </form>
  `,
})
export class PaymentsSection extends SettingsSection {
  private readonly cfg = this.store.config() as ShopConfig;
  protected readonly keyId = signal(this.cfg.payments.razorpay.keyId ?? '');
  protected readonly mode = signal<'test' | 'live'>(this.cfg.payments.razorpay.mode ?? 'test');
  protected readonly codEnabled = signal(this.cfg.payments.cod?.enabled ?? false);
  protected readonly codMax = signal(paiseToRupees(this.cfg.payments.cod?.maxOrderValue ?? null));

  protected validate(): string[] {
    const out: string[] = [];
    if (!razorpayKeyValid(this.keyId().trim(), this.mode())) out.push('payments.razorpay.keyId');
    if (this.codEnabled() && this.codMax().trim() && amount(this.codMax()) === null) out.push('payments.cod.maxOrderValue');
    return out;
  }

  protected patch(): SettingsPatch {
    const prevMax = this.cfg.payments.cod?.maxOrderValue ?? null;
    const max = this.codEnabled() ? (this.codMax().trim() ? amount(this.codMax()) : null) : prevMax;
    return {
      payments: {
        razorpay: { keyId: this.keyId().trim(), mode: this.mode() },
        cod: { enabled: this.codEnabled(), maxOrderValue: max },
      },
    };
  }
}

interface OptionForm {
  /** Stable row key for @for (ids can be blank while typing). */
  key: number;
  /** Existing option id (kept so past orders still match); '' for new options. */
  id: string;
  label: LocalizedText | null;
  description: LocalizedText | null;
  fee: string;
  freeAboveThreshold: boolean;
  etaMin: string;
  etaMax: string;
  slots: boolean;
}

let rowKey = 0;

type FieldMessage = { key: string; params?: Record<string, string> };

/** Free-delivery threshold, delivery options and the pincodes the shop delivers to. */
@Component({
  selector: 'adm-settings-shipping',
  imports: [TranslatePipe, SettingsCard, SettingsInput, LocalizedFields, LucidePlus, LucideTrash2],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form novalidate (submit)="submit($event)">
      <adm-settings-card
        [heading]="'adminSettings.shipping.title' | translate"
        [description]="'adminSettings.shipping.description' | translate"
        [saving]="saving()"
        [result]="result()"
      >
        <adm-input
          [label]="'adminSettings.shipping.freeThreshold' | translate"
          [(value)]="freeThreshold"
          inputmode="decimal"
          [maxlength]="12"
          [optional]="true"
          [ltr]="true"
          [hint]="'adminSettings.shipping.freeThresholdHint' | translate"
          [error]="issue('shipping.freeShippingThreshold') ? ('adminSettings.common.amountInvalid' | translate) : ''"
        />

        <fieldset>
          <legend class="font-heading text-base font-semibold text-ink">{{ 'adminSettings.shipping.options' | translate }}</legend>
          <p class="adm-hint">{{ 'adminSettings.shipping.optionsHint' | translate }}</p>
          <ol class="mt-3 space-y-4">
            @for (o of options(); track o.key; let i = $index) {
              <li class="rounded-card border border-line p-4" [attr.aria-label]="'adminSettings.shipping.optionN' | translate: { n: i + 1 }">
                <div class="mb-3 flex items-center justify-between gap-2">
                  <p class="text-sm font-semibold text-ink">{{ 'adminSettings.shipping.optionN' | translate: { n: i + 1 } }}</p>
                  <button
                    type="button"
                    class="adm-btn adm-btn-sm adm-btn-danger"
                    [disabled]="options().length <= 1"
                    [attr.aria-label]="'adminSettings.shipping.removeOption' | translate: { n: i + 1 }"
                    (click)="removeOption(i)"
                  >
                    <svg lucideTrash2 [size]="14"></svg>{{ 'admin.common.delete' | translate }}
                  </button>
                </div>
                <div class="space-y-4">
                  <adm-localized
                    [label]="'adminSettings.shipping.label' | translate"
                    [value]="o.label"
                    (valueChange)="setOption(i, { label: $event })"
                    [required]="true"
                    [maxLength]="80"
                    [showErrors]="issue('shipping.options.' + i + '.label')"
                  />
                  <adm-localized
                    [label]="'adminSettings.shipping.optionDescription' | translate"
                    [value]="o.description"
                    (valueChange)="setOption(i, { description: $event })"
                    [maxLength]="200"
                  />
                  <div class="grid gap-4 sm:grid-cols-3">
                    <adm-input
                      [label]="'adminSettings.shipping.fee' | translate"
                      [value]="o.fee"
                      (valueChange)="setOption(i, { fee: $event })"
                      inputmode="decimal"
                      [maxlength]="12"
                      [ltr]="true"
                      [hint]="'adminSettings.shipping.feeHint' | translate"
                      [error]="issue('shipping.options.' + i + '.fee') ? ('adminSettings.common.amountInvalid' | translate) : ''"
                    />
                    <adm-input
                      [label]="'adminSettings.shipping.etaMin' | translate"
                      [value]="o.etaMin"
                      (valueChange)="setOption(i, { etaMin: $event })"
                      inputmode="numeric"
                      [maxlength]="2"
                      [ltr]="true"
                      [error]="issue('shipping.options.' + i + '.etaDays') ? ('adminSettings.shipping.etaInvalid' | translate) : ''"
                    />
                    <adm-input
                      [label]="'adminSettings.shipping.etaMax' | translate"
                      [value]="o.etaMax"
                      (valueChange)="setOption(i, { etaMax: $event })"
                      inputmode="numeric"
                      [maxlength]="2"
                      [ltr]="true"
                      [hint]="'adminSettings.shipping.etaHint' | translate"
                    />
                  </div>
                  <div class="flex flex-col gap-1">
                    <label class="adm-check">
                      <input type="checkbox" [checked]="o.freeAboveThreshold" (change)="setOption(i, { freeAboveThreshold: $any($event.target).checked })" />
                      {{ 'adminSettings.shipping.freeAbove' | translate }}
                    </label>
                    <label class="adm-check">
                      <input type="checkbox" [checked]="o.slots" (change)="setOption(i, { slots: $any($event.target).checked })" />
                      {{ 'adminSettings.shipping.slots' | translate }}
                    </label>
                  </div>
                </div>
              </li>
            }
          </ol>
          @if (issue('shipping.options') && !optionRowIssue()) {
            <p class="adm-error">{{ 'adminSettings.shipping.optionsInvalid' | translate }}</p>
          }
          <button type="button" class="adm-btn adm-btn-sm mt-3" [disabled]="options().length >= 10" (click)="addOption()">
            <svg lucidePlus [size]="14"></svg>{{ 'adminSettings.shipping.addOption' | translate }}
          </button>
        </fieldset>

        <div>
          <label class="adm-label" for="set-pincodes">
            {{ 'adminSettings.shipping.pincodes' | translate }}
            <span class="font-normal text-muted">({{ 'admin.common.optional' | translate }})</span>
          </label>
          <textarea
            id="set-pincodes"
            class="adm-field"
            rows="4"
            dir="ltr"
            inputmode="numeric"
            [value]="pincodes()"
            (input)="pincodes.set($any($event.target).value)"
            [attr.aria-invalid]="pincodeError() ? true : null"
            [attr.aria-describedby]="pincodeError() ? 'set-pincodes-hint set-pincodes-error' : 'set-pincodes-hint'"
          ></textarea>
          <p id="set-pincodes-hint" class="adm-hint">{{ 'adminSettings.shipping.pincodesHint' | translate }}</p>
          @if (pincodeError(); as e) {
            <p id="set-pincodes-error" class="adm-error">{{ e.key | translate: e.params }}</p>
          }
        </div>
      </adm-settings-card>
    </form>
  `,
})
export class ShippingSection extends SettingsSection {
  private readonly cfg = this.store.config() as ShopConfig;
  protected readonly freeThreshold = signal(paiseToRupees(this.cfg.shipping.freeShippingThreshold));
  protected readonly options = signal<OptionForm[]>(
    this.cfg.shipping.options.map((o) => ({
      key: ++rowKey,
      id: o.id,
      label: o.label,
      description: o.description ?? null,
      fee: paiseToRupees(o.fee),
      freeAboveThreshold: o.freeAboveThreshold,
      etaMin: String(o.etaDays.min),
      etaMax: String(o.etaDays.max),
      slots: !!o.slots,
    })),
  );
  protected readonly pincodes = signal((this.cfg.shipping.serviceablePincodes ?? []).join(', '));
  private readonly parsedPincodes = computed(() => parsePincodes(this.pincodes()));
  /** The delivery-area check (Features) needs at least one pincode. */
  private readonly zoneCheckOn = computed(() => !!this.store.config()?.features.deliveryZoneCheck);

  protected readonly optionRowIssue = computed(() => this.issues().some((p) => /^shipping\.options\.\d/.test(p)));
  protected readonly pincodeError = computed((): FieldMessage | null => {
    if (!this.issue('shipping.serviceablePincodes') && !this.issue('features.deliveryZoneCheck')) return null;
    const p = this.parsedPincodes();
    if (p.invalid.length) return { key: 'adminSettings.shipping.pincodesInvalid', params: { list: p.invalid.slice(0, 5).join(', ') } };
    if (p.list.length > MAX_PINCODES) return { key: 'adminSettings.shipping.pincodesTooMany', params: { max: String(MAX_PINCODES) } };
    if (!p.list.length) return { key: 'adminSettings.shipping.pincodesNeeded' };
    return { key: 'adminSettings.shipping.pincodesCheck' };
  });

  protected setOption(i: number, change: Partial<OptionForm>): void {
    this.options.update((list) => list.map((o, j) => (j === i ? { ...o, ...change } : o)));
  }

  protected addOption(): void {
    this.options.update((list) => [
      ...list,
      { key: ++rowKey, id: '', label: null, description: null, fee: '0', freeAboveThreshold: true, etaMin: '1', etaMax: '3', slots: false },
    ]);
  }

  protected removeOption(i: number): void {
    this.options.update((list) => (list.length > 1 ? list.filter((_, j) => j !== i) : list));
  }

  protected validate(): string[] {
    const out: string[] = [];
    if (this.freeThreshold().trim() && amount(this.freeThreshold()) === null) out.push('shipping.freeShippingThreshold');
    this.options().forEach((o, i) => {
      if (!cleanLocalized(o.label)) out.push(`shipping.options.${i}.label`);
      if (amount(o.fee) === null) out.push(`shipping.options.${i}.fee`);
      const min = parseWhole(o.etaMin, 0, 60);
      const max = parseWhole(o.etaMax, 0, 60);
      if (min === null || max === null || min > max) out.push(`shipping.options.${i}.etaDays`);
    });
    if (!this.options().length) out.push('shipping.options');
    const p = this.parsedPincodes();
    if (p.invalid.length || p.list.length > MAX_PINCODES || (this.zoneCheckOn() && !p.list.length)) out.push('shipping.serviceablePincodes');
    return out;
  }

  protected patch(): SettingsPatch {
    const taken: string[] = this.options()
      .map((o) => o.id)
      .filter((id) => SHIPPING_ID_PATTERN.test(id));
    const options = this.options().map((o) => {
      let id = o.id;
      if (!SHIPPING_ID_PATTERN.test(id)) {
        id = shippingOptionId(o.label?.en ?? '', taken);
        taken.push(id);
      }
      const opt: Record<string, unknown> = {
        id,
        label: cleanLocalized(o.label),
        fee: amount(o.fee),
        freeAboveThreshold: o.freeAboveThreshold,
        etaDays: { min: parseWhole(o.etaMin, 0, 60), max: parseWhole(o.etaMax, 0, 60) },
      };
      const description = cleanLocalized(o.description);
      if (description) opt['description'] = description;
      if (o.slots) opt['slots'] = true;
      return opt;
    });
    const pins = this.parsedPincodes().list;
    return {
      shipping: {
        currency: 'INR',
        freeShippingThreshold: this.freeThreshold().trim() ? amount(this.freeThreshold()) : null,
        options,
        serviceablePincodes: pins.length ? pins : null,
      },
    };
  }

  /** New ids are generated on save; keep them so a second save doesn't create others. */
  override async submit(event: Event): Promise<void> {
    await super.submit(event);
    const saved = this.store.config()?.shipping.options;
    if (this.result()?.ok && saved && saved.length === this.options().length) {
      this.options.update((list) => list.map((o, i) => ({ ...o, id: saved[i].id })));
    }
  }
}

/** Return window: days after delivery a customer may ask for a return (0 = no returns). */
@Component({
  selector: 'adm-settings-returns',
  imports: [TranslatePipe, SettingsCard, SettingsInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form novalidate (submit)="submit($event)">
      <adm-settings-card
        [heading]="'adminPost.settings.title' | translate"
        [description]="'adminPost.settings.description' | translate"
        [saving]="saving()"
        [result]="result()"
      >
        <adm-input
          [label]="'adminPost.settings.days' | translate"
          [(value)]="days"
          inputmode="numeric"
          [maxlength]="2"
          [ltr]="true"
          [hint]="'adminPost.settings.hint' | translate"
          [error]="issue('returns') ? ('adminPost.settings.invalid' | translate) : ''"
        />
      </adm-settings-card>
    </form>
  `,
})
export class ReturnsSection extends SettingsSection {
  private readonly cfg = this.store.config() as ShopConfig;
  protected readonly days = signal(String(this.cfg.returns?.windowDays ?? 0));

  protected validate(): string[] {
    return parseWhole(this.days(), 0, 90) === null ? ['returns.windowDays'] : [];
  }

  protected patch(): SettingsPatch {
    return { returns: { windowDays: parseWhole(this.days(), 0, 90)! } };
  }
}
