import { ChangeDetectionStrategy, Component, Directive, computed, inject, input, model, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideCircleCheck, LucideLoaderCircle, LucideSave } from '@lucide/angular';
import { AdminSettingsStore, hasIssue, settingsErrorKey, type SettingsPatch } from '../../data/admin-settings';

export type SaveResult = { ok: true } | { ok: false; key: string } | null;

/**
 * One settings section: its own form state, client checks (same rules as the server schema),
 * and its own Save. Server issue paths (e.g. "contact.whatsapp") are merged with the client ones
 * so the matching fields light up either way.
 */
@Directive()
export abstract class SettingsSection {
  protected readonly store = inject(AdminSettingsStore);
  protected readonly saving = signal(false);
  protected readonly result = signal<SaveResult>(null);
  /** True after a Save attempt: shows client-side errors (and live-updates them while fixing). */
  protected readonly submitted = signal(false);
  private readonly serverIssues = signal<string[]>([]);
  private readonly clientIssues = computed(() => this.validate());
  protected readonly issues = computed(() => (this.submitted() ? [...this.clientIssues(), ...this.serverIssues()] : this.serverIssues()));

  /** Issue paths for the current form values, named like the config (e.g. "contact.phone"). */
  protected abstract validate(): string[];
  /** The whole section(s) to send. Called only when validate() is empty. */
  protected abstract patch(): SettingsPatch;

  protected issue(path: string): boolean {
    return hasIssue(this.issues(), path);
  }

  async submit(event: Event): Promise<void> {
    event.preventDefault();
    if (this.saving()) return;
    this.submitted.set(true);
    this.serverIssues.set([]);
    this.result.set(null);
    if (this.clientIssues().length) {
      this.result.set({ ok: false, key: 'adminSettings.common.fixErrors' });
      return;
    }
    this.saving.set(true);
    const res = await this.store.save(this.patch());
    this.saving.set(false);
    if (res.ok) {
      this.submitted.set(false);
      this.result.set({ ok: true });
    } else {
      this.serverIssues.set(res.issues);
      this.result.set({ ok: false, key: res.error === 'INVALID_SETTINGS' && res.issues.length ? 'adminSettings.common.fixErrors' : settingsErrorKey(res.error) });
    }
  }
}

/** Frame of a section: heading, description, projected fields, Save button and the result. */
@Component({
  selector: 'adm-settings-card',
  imports: [TranslatePipe, LucideSave, LucideLoaderCircle, LucideCircleCheck],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="adm-card">
      <h2 class="font-heading text-lg font-bold text-ink">{{ heading() }}</h2>
      @if (description()) {
        <p class="mt-1 text-sm text-muted">{{ description() }}</p>
      }
      <div class="mt-5 space-y-5"><ng-content /></div>
      <div class="mt-6 flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <button type="submit" class="adm-btn adm-btn-primary" [disabled]="saving()">
          @if (saving()) {
            <svg lucideLoaderCircle [size]="16" class="animate-spin"></svg>{{ 'admin.common.saving' | translate }}
          } @else {
            <svg lucideSave [size]="16"></svg>{{ 'admin.common.save' | translate }}
          }
        </button>
        @if (result(); as r) {
          @if (r.ok) {
            <p class="flex items-center gap-2 text-sm text-success" role="status">
              <svg lucideCircleCheck [size]="16" class="shrink-0"></svg>{{ 'adminSettings.common.saved' | translate }}
            </p>
          } @else {
            <p class="text-sm text-danger" role="alert">{{ r.key | translate }}</p>
          }
        }
      </div>
    </div>
  `,
})
export class SettingsCard {
  readonly heading = input.required<string>();
  readonly description = input('');
  readonly saving = input(false);
  readonly result = input<SaveResult>(null);
}

let seq = 0;

/** Labelled text input with optional hint and error (both already translated). */
@Component({
  selector: 'adm-input',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label class="adm-label" [for]="id">
      {{ label() }}
      @if (optional()) {
        <span class="font-normal text-muted">({{ 'admin.common.optional' | translate }})</span>
      }
    </label>
    <input
      class="adm-field"
      [id]="id"
      [type]="type()"
      [attr.inputmode]="inputmode() || null"
      [attr.placeholder]="placeholder() || null"
      [attr.maxlength]="maxlength()"
      [attr.autocomplete]="autocomplete()"
      [attr.dir]="ltr() ? 'ltr' : null"
      [value]="value()"
      (input)="value.set($any($event.target).value)"
      [attr.aria-invalid]="error() ? true : null"
      [attr.aria-describedby]="describedBy()"
    />
    @if (hint()) {
      <p [id]="id + '-hint'" class="adm-hint">{{ hint() }}</p>
    }
    @if (error()) {
      <p [id]="id + '-error'" class="adm-error">{{ error() }}</p>
    }
  `,
})
export class SettingsInput {
  readonly label = input.required<string>();
  readonly value = model('');
  readonly hint = input('');
  readonly error = input('');
  readonly type = input('text');
  readonly inputmode = input('');
  readonly placeholder = input('');
  readonly maxlength = input(500);
  readonly autocomplete = input('off');
  readonly optional = input(false);
  /** Numbers, e-mails and links read left-to-right in every language. */
  readonly ltr = input(false);
  protected readonly id = `adm-set-${++seq}`;
  protected readonly describedBy = computed(
    () => [this.hint() ? this.id + '-hint' : '', this.error() ? this.id + '-error' : ''].filter(Boolean).join(' ') || null,
  );
}
