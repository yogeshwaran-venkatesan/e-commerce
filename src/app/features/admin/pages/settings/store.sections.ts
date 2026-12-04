import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import type { Language, LocalizedText, ShopConfig } from '../../../../core/config/shop-config.model';
import { LANGUAGES } from '../../../../core/config/shop-config.model';
import { GSTIN_PATTERN, INDIAN_STATES, type SettingsPatch } from '../../data/admin-settings';
import { LocalizedFields, cleanLocalized } from '../../ui/admin-ui';
import { SettingsCard, SettingsInput, SettingsSection } from './settings-ui';

type FeatureKey = 'reviews' | 'wishlist' | 'bulkQuote' | 'deliveryZoneCheck';
const FEATURE_KEYS: readonly FeatureKey[] = ['reviews', 'wishlist', 'bulkQuote', 'deliveryZoneCheck'];

/** Optional storefront features. The delivery-area check needs serviceable pincodes (Shipping). */
@Component({
  selector: 'adm-settings-features',
  imports: [TranslatePipe, SettingsCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form novalidate (submit)="submit($event)">
      <adm-settings-card
        [heading]="'adminSettings.features.title' | translate"
        [description]="'adminSettings.features.description' | translate"
        [saving]="saving()"
        [result]="result()"
      >
        <ul class="space-y-3">
          @for (k of keys; track k) {
            <li>
              <label class="adm-check items-start">
                <input
                  type="checkbox"
                  class="mt-0.5"
                  [checked]="flags()[k]"
                  [disabled]="k === 'deliveryZoneCheck' && !hasPincodes() && !flags()[k]"
                  [attr.aria-describedby]="'feat-' + k + '-hint'"
                  (change)="toggle(k, $any($event.target).checked)"
                />
                <span>
                  <span class="block font-semibold">{{ 'adminSettings.features.' + k | translate }}</span>
                  <span [id]="'feat-' + k + '-hint'" class="block text-xs text-muted">{{ 'adminSettings.features.' + k + 'Hint' | translate }}</span>
                </span>
              </label>
              @if (k === 'deliveryZoneCheck' && (issue('features.deliveryZoneCheck') || (!hasPincodes() && !flags()[k]))) {
                <p class="adm-hint ps-7" [class.adm-error]="issue('features.deliveryZoneCheck')">{{ 'adminSettings.features.needsPincodes' | translate }}</p>
              }
            </li>
          }
        </ul>
      </adm-settings-card>
    </form>
  `,
})
export class FeaturesSection extends SettingsSection {
  private readonly cfg = this.store.config() as ShopConfig;
  protected readonly keys = FEATURE_KEYS;
  protected readonly flags = signal<Record<FeatureKey, boolean>>({ ...this.cfg.features });
  protected readonly hasPincodes = computed(() => !!this.store.config()?.shipping.serviceablePincodes?.length);

  protected toggle(k: FeatureKey, on: boolean): void {
    this.flags.update((f) => ({ ...f, [k]: on }));
  }

  protected validate(): string[] {
    return this.flags().deliveryZoneCheck && !this.hasPincodes() ? ['features.deliveryZoneCheck'] : [];
  }

  protected patch(): SettingsPatch {
    return { features: { ...this.flags() } };
  }
}

/** How customers sign in (at least one method) and guest checkout. */
@Component({
  selector: 'adm-settings-signin',
  imports: [TranslatePipe, SettingsCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form novalidate (submit)="submit($event)">
      <adm-settings-card
        [heading]="'adminSettings.signIn.title' | translate"
        [description]="'adminSettings.signIn.description' | translate"
        [saving]="saving()"
        [result]="result()"
      >
        <fieldset [attr.aria-describedby]="issue('auth.methods') ? 'signin-methods-error' : null">
          <legend class="adm-label">{{ 'adminSettings.signIn.methods' | translate }}</legend>
          <div class="flex flex-col gap-1">
            <label class="adm-check">
              <input type="checkbox" [checked]="emailPassword()" (change)="emailPassword.set($any($event.target).checked)" />{{ 'adminSettings.signIn.emailPassword' | translate }}
            </label>
            <label class="adm-check items-start">
              <input type="checkbox" class="mt-0.5" [checked]="whatsappOtp()" (change)="whatsappOtp.set($any($event.target).checked)" />
              <span>
                <span class="block">{{ 'adminSettings.signIn.whatsappOtp' | translate }}</span>
                <span class="block text-xs text-muted">{{ 'adminSettings.signIn.whatsappOtpHint' | translate }}</span>
              </span>
            </label>
          </div>
          @if (issue('auth.methods')) {
            <p id="signin-methods-error" class="adm-error">{{ 'adminSettings.signIn.methodsRequired' | translate }}</p>
          }
        </fieldset>
        <label class="adm-check items-start">
          <input type="checkbox" class="mt-0.5" [checked]="guestCheckout()" (change)="guestCheckout.set($any($event.target).checked)" />
          <span>
            <span class="block font-semibold">{{ 'adminSettings.signIn.guestCheckout' | translate }}</span>
            <span class="block text-xs text-muted">{{ 'adminSettings.signIn.guestCheckoutHint' | translate }}</span>
          </span>
        </label>
        <p class="adm-hint">{{ 'adminSettings.signIn.adminNote' | translate }}</p>
      </adm-settings-card>
    </form>
  `,
})
export class SignInSection extends SettingsSection {
  private readonly cfg = this.store.config() as ShopConfig;
  protected readonly emailPassword = signal(this.cfg.auth.methods.emailPassword);
  protected readonly whatsappOtp = signal(this.cfg.auth.methods.whatsappOtp);
  protected readonly guestCheckout = signal(this.cfg.auth.guestCheckout);

  protected validate(): string[] {
    return this.emailPassword() || this.whatsappOtp() ? [] : ['auth.methods'];
  }

  protected patch(): SettingsPatch {
    return {
      auth: {
        methods: { emailPassword: this.emailPassword(), whatsappOtp: this.whatsappOtp() },
        guestCheckout: this.guestCheckout(),
      },
    };
  }
}

/** Storefront languages and the default one (must be enabled). */
@Component({
  selector: 'adm-settings-languages',
  imports: [TranslatePipe, SettingsCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form novalidate (submit)="submit($event)">
      <adm-settings-card
        [heading]="'adminSettings.languages.title' | translate"
        [description]="'adminSettings.languages.description' | translate"
        [saving]="saving()"
        [result]="result()"
      >
        <fieldset>
          <legend class="adm-label">{{ 'adminSettings.languages.enabled' | translate }}</legend>
          <div class="flex flex-wrap gap-x-6">
            @for (l of langs; track l) {
              <label class="adm-check">
                <input type="checkbox" [checked]="enabled().includes(l)" (change)="toggle(l, $any($event.target).checked)" />{{ 'common.language.names.' + l | translate }}
              </label>
            }
          </div>
          @if (issue('i18n.enabledLanguages')) {
            <p class="adm-error">{{ 'adminSettings.languages.enabledRequired' | translate }}</p>
          }
        </fieldset>
        <div>
          <label class="adm-label" for="set-default-lang">{{ 'adminSettings.languages.default' | translate }}</label>
          <select
            id="set-default-lang"
            class="adm-field sm:max-w-xs"
            [value]="defaultLang()"
            [attr.aria-invalid]="issue('i18n.defaultLanguage') ? true : null"
            (change)="defaultLang.set($any($event.target).value)"
          >
            @for (l of langs; track l) {
              <option [value]="l" [selected]="l === defaultLang()">{{ 'common.language.names.' + l | translate }}</option>
            }
          </select>
          <p class="adm-hint">{{ 'adminSettings.languages.defaultHint' | translate }}</p>
          @if (issue('i18n.defaultLanguage')) {
            <p class="adm-error">{{ 'adminSettings.languages.defaultInvalid' | translate }}</p>
          }
        </div>
      </adm-settings-card>
    </form>
  `,
})
export class LanguagesSection extends SettingsSection {
  private readonly cfg = this.store.config() as ShopConfig;
  protected readonly langs = LANGUAGES;
  protected readonly enabled = signal<Language[]>([...this.cfg.i18n.enabledLanguages]);
  protected readonly defaultLang = signal<Language>(this.cfg.i18n.defaultLanguage);

  protected toggle(l: Language, on: boolean): void {
    this.enabled.update((list) => (on ? LANGUAGES.filter((x) => x === l || list.includes(x)) : list.filter((x) => x !== l)));
  }

  protected validate(): string[] {
    const out: string[] = [];
    if (!this.enabled().length) out.push('i18n.enabledLanguages');
    else if (!this.enabled().includes(this.defaultLang())) out.push('i18n.defaultLanguage');
    return out;
  }

  protected patch(): SettingsPatch {
    return { i18n: { defaultLanguage: this.defaultLang(), enabledLanguages: this.enabled() } };
  }
}

/** Search engine title and description. */
@Component({
  selector: 'adm-settings-seo',
  imports: [TranslatePipe, SettingsCard, LocalizedFields],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form novalidate (submit)="submit($event)">
      <adm-settings-card
        [heading]="'adminSettings.seo.title' | translate"
        [description]="'adminSettings.seo.description' | translate"
        [saving]="saving()"
        [result]="result()"
      >
        <div>
          <adm-localized [label]="'adminSettings.seo.pageTitle' | translate" [(value)]="title" [required]="true" [maxLength]="120" [showErrors]="issue('seo.title')" />
          <p class="adm-hint">{{ 'adminSettings.seo.pageTitleHint' | translate }}</p>
        </div>
        <div>
          <adm-localized
            [label]="'adminSettings.seo.pageDescription' | translate"
            [(value)]="desc"
            [required]="true"
            [multiline]="true"
            [maxLength]="300"
            [showErrors]="issue('seo.description')"
          />
          <p class="adm-hint">{{ 'adminSettings.seo.pageDescriptionHint' | translate }}</p>
        </div>
      </adm-settings-card>
    </form>
  `,
})
export class SeoSection extends SettingsSection {
  private readonly cfg = this.store.config() as ShopConfig;
  protected readonly title = signal<LocalizedText | null>(this.cfg.seo.title);
  protected readonly desc = signal<LocalizedText | null>(this.cfg.seo.description);

  protected validate(): string[] {
    const out: string[] = [];
    if (!cleanLocalized(this.title())) out.push('seo.title');
    if (!cleanLocalized(this.desc())) out.push('seo.description');
    return out;
  }

  protected patch(): SettingsPatch {
    return { seo: { title: cleanLocalized(this.title()), description: cleanLocalized(this.desc()) } };
  }
}

/** Seller details printed on GST invoices. No details / empty GSTIN = bill of supply. */
@Component({
  selector: 'adm-settings-business',
  imports: [TranslatePipe, SettingsCard, SettingsInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form novalidate (submit)="submit($event)">
      <adm-settings-card
        [heading]="'adminSettings.business.title' | translate"
        [description]="'adminSettings.business.description' | translate"
        [saving]="saving()"
        [result]="result()"
      >
        <div class="adm-alert">
          <p>{{ 'adminSettings.business.gstNote' | translate }}</p>
        </div>
        <label class="adm-check font-semibold">
          <input type="checkbox" [checked]="enabled()" (change)="enabled.set($any($event.target).checked)" />{{ 'adminSettings.business.enable' | translate }}
        </label>
        @if (enabled()) {
          <adm-input
            [label]="'adminSettings.business.legalName' | translate"
            [(value)]="legalName"
            [maxlength]="200"
            autocomplete="organization"
            [error]="issue('business.legalName') ? ('adminSettings.business.legalNameRequired' | translate) : ''"
          />
          <adm-input
            [label]="'adminSettings.business.gstin' | translate"
            [(value)]="gstin"
            [maxlength]="15"
            [optional]="true"
            [ltr]="true"
            placeholder="33ABCDE1234F1Z5"
            [hint]="'adminSettings.business.gstinHint' | translate"
            [error]="issue('business.gstin') ? ('adminSettings.business.gstinInvalid' | translate) : ''"
          />
          <div>
            <label class="adm-label" for="set-biz-address">{{ 'adminSettings.business.address' | translate }}</label>
            <textarea
              id="set-biz-address"
              class="adm-field"
              rows="3"
              maxlength="500"
              autocomplete="street-address"
              [value]="address()"
              (input)="address.set($any($event.target).value)"
              [attr.aria-invalid]="issue('business.address') ? true : null"
              [attr.aria-describedby]="issue('business.address') ? 'set-biz-address-error' : null"
            ></textarea>
            @if (issue('business.address')) {
              <p id="set-biz-address-error" class="adm-error">{{ 'adminSettings.business.addressRequired' | translate }}</p>
            }
          </div>
          <div>
            <label class="adm-label" for="set-biz-state">{{ 'adminSettings.business.state' | translate }}</label>
            <select
              id="set-biz-state"
              class="adm-field sm:max-w-sm"
              [attr.aria-invalid]="issue('business.state') ? true : null"
              [attr.aria-describedby]="'set-biz-state-hint' + (issue('business.state') ? ' set-biz-state-error' : '')"
              (change)="state.set($any($event.target).value)"
            >
              <option value="" [selected]="!state()">{{ 'adminSettings.business.chooseState' | translate }}</option>
              @if (unknownState(); as s) {
                <option [value]="s" [selected]="true">{{ s }}</option>
              }
              @for (s of states; track s.code) {
                <option [value]="s.name" [selected]="s.name === state()">{{ 'adminSettings.states.' + s.code | translate }}</option>
              }
            </select>
            <p id="set-biz-state-hint" class="adm-hint">{{ 'adminSettings.business.stateHint' | translate }}</p>
            @if (issue('business.state')) {
              <p id="set-biz-state-error" class="adm-error">{{ 'adminSettings.business.stateRequired' | translate }}</p>
            }
          </div>
        } @else {
          <p class="adm-hint">{{ 'adminSettings.business.disabledHint' | translate }}</p>
        }
      </adm-settings-card>
    </form>
  `,
})
export class BusinessSection extends SettingsSection {
  private readonly cfg = this.store.config() as ShopConfig;
  protected readonly states = INDIAN_STATES;
  protected readonly enabled = signal(!!this.cfg.business);
  protected readonly legalName = signal(this.cfg.business?.legalName ?? '');
  protected readonly gstin = signal(this.cfg.business?.gstin ?? '');
  protected readonly address = signal(this.cfg.business?.address ?? '');
  protected readonly state = signal(this.cfg.business?.state ?? '');
  /** A saved state that isn't in the list (set up before this page existed) stays selectable. */
  protected readonly unknownState = computed(() => {
    const s = this.cfg.business?.state ?? '';
    return s && !INDIAN_STATES.some((x) => x.name === s) ? s : null;
  });

  protected validate(): string[] {
    if (!this.enabled()) return [];
    const out: string[] = [];
    if (!this.legalName().trim()) out.push('business.legalName');
    const g = this.gstin().trim().toUpperCase();
    if (g && !GSTIN_PATTERN.test(g)) out.push('business.gstin');
    if (!this.address().trim()) out.push('business.address');
    if (this.state().trim().length < 2) out.push('business.state');
    return out;
  }

  protected patch(): SettingsPatch {
    if (!this.enabled()) return { business: null };
    return {
      business: {
        legalName: this.legalName().trim(),
        gstin: this.gstin().trim().toUpperCase(),
        address: this.address().trim(),
        state: this.state().trim(),
      },
    };
  }
}
