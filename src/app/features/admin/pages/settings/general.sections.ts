import { ChangeDetectionStrategy, Component, signal, type WritableSignal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import type { LocalizedText, ShopConfig } from '../../../../core/config/shop-config.model';
import { EMAIL_PATTERN, HTTPS_URL_PATTERN, MAP_EMBED_PATTERN, PHONE_PATTERN, WHATSAPP_PATTERN, type SettingsPatch } from '../../data/admin-settings';
import { LocalizedFields, cleanLocalized } from '../../ui/admin-ui';
import { SettingsCard, SettingsInput, SettingsSection } from './settings-ui';

/** Shop name and tagline (both required in English). */
@Component({
  selector: 'adm-settings-identity',
  imports: [TranslatePipe, SettingsCard, LocalizedFields],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form novalidate (submit)="submit($event)">
      <adm-settings-card
        [heading]="'adminSettings.identity.title' | translate"
        [description]="'adminSettings.identity.description' | translate"
        [saving]="saving()"
        [result]="result()"
      >
        <adm-localized [label]="'adminSettings.identity.name' | translate" [(value)]="name" [required]="true" [maxLength]="120" [showErrors]="issue('name')" />
        <adm-localized [label]="'adminSettings.identity.tagline' | translate" [(value)]="tagline" [required]="true" [maxLength]="200" [showErrors]="issue('tagline')" />
      </adm-settings-card>
    </form>
  `,
})
export class IdentitySection extends SettingsSection {
  private readonly cfg = this.store.config() as ShopConfig;
  protected readonly name = signal<LocalizedText | null>(this.cfg.name);
  protected readonly tagline = signal<LocalizedText | null>(this.cfg.tagline);

  protected validate(): string[] {
    const out: string[] = [];
    if (!cleanLocalized(this.name())) out.push('name');
    if (!cleanLocalized(this.tagline())) out.push('tagline');
    return out;
  }

  protected patch(): SettingsPatch {
    return { name: cleanLocalized(this.name()), tagline: cleanLocalized(this.tagline()) };
  }
}

/** Phone, e-mail, WhatsApp, address, hours, map. The map pin (geo) is kept as it is. */
@Component({
  selector: 'adm-settings-contact',
  imports: [TranslatePipe, SettingsCard, SettingsInput, LocalizedFields],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form novalidate (submit)="submit($event)">
      <adm-settings-card
        [heading]="'adminSettings.contact.title' | translate"
        [description]="'adminSettings.contact.description' | translate"
        [saving]="saving()"
        [result]="result()"
      >
        <div class="grid gap-5 sm:grid-cols-2">
          <adm-input
            [label]="'adminSettings.contact.phone' | translate"
            [(value)]="phone"
            type="tel"
            inputmode="tel"
            autocomplete="tel"
            [maxlength]="20"
            [ltr]="true"
            [hint]="'adminSettings.contact.phoneHint' | translate"
            [error]="issue('contact.phone') ? ('adminSettings.contact.phoneInvalid' | translate) : ''"
          />
          <adm-input
            [label]="'adminSettings.contact.email' | translate"
            [(value)]="email"
            type="email"
            inputmode="email"
            autocomplete="email"
            [maxlength]="254"
            [ltr]="true"
            [error]="issue('contact.email') ? ('adminSettings.contact.emailInvalid' | translate) : ''"
          />
          <adm-input
            [label]="'adminSettings.contact.whatsapp' | translate"
            [(value)]="whatsapp"
            inputmode="numeric"
            [maxlength]="15"
            [ltr]="true"
            placeholder="919876543210"
            [hint]="'adminSettings.contact.whatsappHint' | translate"
            [error]="issue('contact.whatsapp') ? ('adminSettings.contact.whatsappInvalid' | translate) : ''"
          />
        </div>
        <adm-localized [label]="'adminSettings.contact.address' | translate" [(value)]="address" [required]="true" [multiline]="true" [showErrors]="issue('contact.address')" />
        <adm-localized [label]="'adminSettings.contact.hours' | translate" [(value)]="hours" [maxLength]="200" />
        <adm-input
          [label]="'adminSettings.contact.map' | translate"
          [(value)]="mapEmbedUrl"
          type="url"
          inputmode="url"
          [maxlength]="1000"
          [optional]="true"
          [ltr]="true"
          placeholder="https://www.google.com/maps/embed?pb=…"
          [hint]="'adminSettings.contact.mapHint' | translate"
          [error]="issue('contact.mapEmbedUrl') ? ('adminSettings.contact.mapInvalid' | translate) : ''"
        />
      </adm-settings-card>
    </form>
  `,
})
export class ContactSection extends SettingsSection {
  private readonly cfg = this.store.config() as ShopConfig;
  protected readonly phone = signal(this.cfg.contact.phone ?? '');
  protected readonly email = signal(this.cfg.contact.email ?? '');
  protected readonly whatsapp = signal(this.cfg.contact.whatsapp ?? '');
  protected readonly address = signal<LocalizedText | null>(this.cfg.contact.address ?? null);
  protected readonly hours = signal<LocalizedText | null>(this.cfg.contact.hours ?? null);
  protected readonly mapEmbedUrl = signal(this.cfg.contact.mapEmbedUrl ?? '');

  protected validate(): string[] {
    const out: string[] = [];
    if (!PHONE_PATTERN.test(this.phone().trim())) out.push('contact.phone');
    if (!EMAIL_PATTERN.test(this.email().trim())) out.push('contact.email');
    if (!WHATSAPP_PATTERN.test(this.whatsapp().trim())) out.push('contact.whatsapp');
    if (!cleanLocalized(this.address())) out.push('contact.address');
    const map = this.mapEmbedUrl().trim();
    if (map && !MAP_EMBED_PATTERN.test(map)) out.push('contact.mapEmbedUrl');
    return out;
  }

  protected patch(): SettingsPatch {
    const contact: Record<string, unknown> = {
      phone: this.phone().trim(),
      email: this.email().trim(),
      whatsapp: this.whatsapp().trim(),
      address: cleanLocalized(this.address()),
    };
    const hours = cleanLocalized(this.hours());
    if (hours) contact['hours'] = hours;
    if (this.mapEmbedUrl().trim()) contact['mapEmbedUrl'] = this.mapEmbedUrl().trim();
    const geo = this.store.config()?.contact.geo;
    if (geo) contact['geo'] = geo;
    return { contact };
  }
}

const SOCIAL_KEYS = ['instagram', 'facebook', 'youtube', 'x'] as const;
type SocialKey = (typeof SOCIAL_KEYS)[number];

/** Social links (each optional, https only). */
@Component({
  selector: 'adm-settings-social',
  imports: [TranslatePipe, SettingsCard, SettingsInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form novalidate (submit)="submit($event)">
      <adm-settings-card
        [heading]="'adminSettings.social.title' | translate"
        [description]="'adminSettings.social.description' | translate"
        [saving]="saving()"
        [result]="result()"
      >
        <div class="grid gap-5 sm:grid-cols-2">
          @for (k of keys; track k) {
            <adm-input
              [label]="'adminSettings.social.' + k | translate"
              [(value)]="links[k]"
              type="url"
              inputmode="url"
              [maxlength]="1000"
              [optional]="true"
              [ltr]="true"
              placeholder="https://"
              [error]="issue('social.' + k) ? ('adminSettings.social.invalid' | translate) : ''"
            />
          }
        </div>
      </adm-settings-card>
    </form>
  `,
})
export class SocialSection extends SettingsSection {
  private readonly cfg = this.store.config() as ShopConfig;
  protected readonly keys = SOCIAL_KEYS;
  protected readonly links: Record<SocialKey, WritableSignal<string>> = {
    instagram: signal(this.cfg.social?.instagram ?? ''),
    facebook: signal(this.cfg.social?.facebook ?? ''),
    youtube: signal(this.cfg.social?.youtube ?? ''),
    x: signal(this.cfg.social?.x ?? ''),
  };

  protected validate(): string[] {
    return SOCIAL_KEYS.filter((k) => {
      const v = this.links[k]().trim();
      return v && !HTTPS_URL_PATTERN.test(v);
    }).map((k) => 'social.' + k);
  }

  protected patch(): SettingsPatch {
    const social: Record<string, string> = {};
    for (const k of SOCIAL_KEYS) if (this.links[k]().trim()) social[k] = this.links[k]().trim();
    return { social };
  }
}
