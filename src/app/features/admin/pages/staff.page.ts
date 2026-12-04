import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { DatePipe, isPlatformBrowser } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { LucideCircleCheck, LucideInfo, LucideLoaderCircle, LucideTrash2, LucideUserPlus } from '@lucide/angular';
import { AuthService } from '../../../core/auth/auth.service';
import { AdminStaffApi, EMAIL_PATTERN, MAX_STAFF, settingsErrorKey, type TeamMember } from '../data/admin-settings';
import { AdminPageHeader } from '../ui/admin-ui';

/**
 * Route "/admin/staff" (OWNER only — ownerGuard; admin-staff enforces it again).
 * Lists the team, adds staff by e-mail (new e-mails get an invite to set a password) and removes
 * staff. Owners are set up by the platform and cannot be removed here; nor can you remove yourself.
 */
@Component({
  selector: 'app-staff-page',
  imports: [DatePipe, TranslatePipe, AdminPageHeader, LucideCircleCheck, LucideInfo, LucideLoaderCircle, LucideTrash2, LucideUserPlus],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <adm-page-header [title]="'adminSettings.staff.title' | translate" [subtitle]="'adminSettings.staff.subtitle' | translate" />

    <div class="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section class="adm-card min-w-0" aria-labelledby="staff-team-title">
        <div class="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="staff-team-title" class="font-heading text-base font-bold text-ink">{{ 'adminSettings.staff.team' | translate }}</h2>
          @if (state() === 'ready') {
            <p class="text-xs text-muted">{{ 'adminSettings.staff.count' | translate: { count: staffCount(), max: maxStaff } }}</p>
          }
        </div>

        @if (state() === 'loading') {
          <div class="space-y-2" aria-hidden="true">
            @for (i of [0, 1, 2]; track i) {
              <div class="adm-skeleton h-10"></div>
            }
          </div>
          <p class="sr-only" role="status">{{ 'admin.common.loading' | translate }}</p>
        } @else if (state() === 'error') {
          <div class="adm-alert adm-alert-danger" role="alert">
            <p class="flex-1">{{ loadError() | translate }}</p>
            <button type="button" class="adm-btn adm-btn-sm" (click)="load()">{{ 'admin.common.retry' | translate }}</button>
          </div>
        } @else {
          <div class="overflow-x-auto">
            <table class="adm-table">
              <thead>
                <tr>
                  <th scope="col">{{ 'adminSettings.staff.email' | translate }}</th>
                  <th scope="col">{{ 'adminSettings.staff.role' | translate }}</th>
                  <th scope="col">{{ 'adminSettings.staff.since' | translate }}</th>
                  <th scope="col"><span class="sr-only">{{ 'admin.common.actions' | translate }}</span></th>
                </tr>
              </thead>
              <tbody>
                @for (m of team(); track m.userId) {
                  <tr>
                    <td class="max-w-[16rem] break-all">
                      {{ m.email || ('adminSettings.staff.noEmail' | translate) }}
                      @if (m.userId === myId()) {
                        <span class="ml-1 text-xs text-muted">{{ 'adminSettings.staff.you' | translate }}</span>
                      }
                    </td>
                    <td>
                      <span [class]="m.role === 'owner' ? 'adm-badge adm-badge-primary' : 'adm-badge'">{{ 'admin.roles.' + (m.role === 'owner' ? 'owner' : 'staff') | translate }}</span>
                    </td>
                    <td class="whitespace-nowrap text-muted">{{ m.createdAt | date: 'mediumDate' }}</td>
                    <td class="text-right">
                      @if (canRemove(m)) {
                        @if (confirming() === m.userId) {
                          <div class="flex flex-wrap items-center justify-end gap-2" role="group" [attr.aria-label]="'adminSettings.staff.confirmRemove' | translate: { email: m.email || '' }">
                            <span class="text-xs text-muted">{{ 'adminSettings.staff.confirmRemove' | translate: { email: m.email || '' } }}</span>
                            <button type="button" class="adm-btn adm-btn-sm adm-btn-danger" [disabled]="removing()" (click)="remove(m)">
                              @if (removing()) {
                                <svg lucideLoaderCircle [size]="14" class="animate-spin"></svg>
                              }
                              {{ 'adminSettings.staff.remove' | translate }}
                            </button>
                            <button type="button" class="adm-btn adm-btn-sm" [disabled]="removing()" (click)="confirming.set(null)">{{ 'admin.common.cancel' | translate }}</button>
                          </div>
                        } @else {
                          <button type="button" class="adm-btn adm-btn-sm adm-btn-danger" (click)="askRemove(m)" [attr.aria-label]="'adminSettings.staff.removeLabel' | translate: { email: m.email || '' }">
                            <svg lucideTrash2 [size]="14"></svg>{{ 'adminSettings.staff.remove' | translate }}
                          </button>
                        }
                      }
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="4" class="text-center text-muted">{{ 'admin.common.empty' | translate }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
        @if (listMessage(); as msg) {
          <div class="mt-3" [class]="msg.ok ? 'adm-alert adm-alert-success' : 'adm-alert adm-alert-danger'" [attr.role]="msg.ok ? 'status' : 'alert'">
            {{ msg.key | translate: msg.params }}
          </div>
        }
      </section>

      <div class="space-y-5">
        <section class="adm-card" aria-labelledby="staff-add-title">
          <h2 id="staff-add-title" class="mb-3 font-heading text-base font-bold text-ink">{{ 'adminSettings.staff.addTitle' | translate }}</h2>
          <form novalidate (submit)="add($event)">
            <label class="adm-label" for="staff-email">{{ 'adminSettings.staff.email' | translate }}</label>
            <input
              id="staff-email"
              class="adm-field"
              type="email"
              autocomplete="off"
              inputmode="email"
              maxlength="254"
              [value]="email()"
              (input)="email.set($any($event.target).value)"
              [attr.aria-invalid]="emailInvalid()"
              [attr.aria-describedby]="emailInvalid() ? 'staff-email-hint staff-email-error' : 'staff-email-hint'"
            />
            <p id="staff-email-hint" class="adm-hint">{{ 'adminSettings.staff.addHint' | translate }}</p>
            @if (emailInvalid()) {
              <p id="staff-email-error" class="adm-error">{{ 'adminSettings.staff.emailInvalid' | translate }}</p>
            }
            <button type="submit" class="adm-btn adm-btn-primary mt-3 w-full" [disabled]="adding() || teamFull()">
              @if (adding()) {
                <svg lucideLoaderCircle [size]="16" class="animate-spin"></svg>
              } @else {
                <svg lucideUserPlus [size]="16"></svg>
              }
              {{ 'adminSettings.staff.add' | translate }}
            </button>
            @if (teamFull()) {
              <p class="adm-hint">{{ 'adminSettings.errors.TEAM_FULL' | translate }}</p>
            }
          </form>
          @if (addMessage(); as msg) {
            <div class="mt-3" [class]="msg.ok ? 'adm-alert adm-alert-success' : 'adm-alert adm-alert-danger'" [attr.role]="msg.ok ? 'status' : 'alert'">
              @if (msg.ok) {
                <svg lucideCircleCheck [size]="18" class="mt-0.5 shrink-0 text-success"></svg>
              }
              <p>{{ msg.key | translate: msg.params }}</p>
            </div>
          }
        </section>

        <section class="adm-card" aria-labelledby="staff-can-title">
          <h2 id="staff-can-title" class="mb-2 flex items-center gap-2 font-heading text-base font-bold text-ink">
            <svg lucideInfo [size]="16" class="text-primary"></svg>{{ 'adminSettings.staff.canTitle' | translate }}
          </h2>
          <p class="text-sm text-ink">{{ 'adminSettings.staff.can' | translate }}</p>
          <p class="mt-2 text-sm text-muted">{{ 'adminSettings.staff.cannot' | translate }}</p>
          <p class="mt-2 text-sm text-muted">{{ 'adminSettings.staff.ownersNote' | translate }}</p>
        </section>
      </div>
    </div>
  `,
})
export class AdminStaffPage {
  private readonly api = inject(AdminStaffApi);
  private readonly auth = inject(AuthService);

  protected readonly maxStaff = MAX_STAFF;
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly loadError = signal('admin.errors.UNKNOWN');
  protected readonly team = signal<TeamMember[]>([]);
  protected readonly myId = computed(() => this.auth.user()?.id ?? null);
  protected readonly staffCount = computed(() => this.team().filter((m) => m.role === 'staff').length);
  protected readonly teamFull = computed(() => this.state() === 'ready' && this.staffCount() >= MAX_STAFF);

  protected readonly email = signal('');
  protected readonly submitted = signal(false);
  protected readonly emailInvalid = computed(() => this.submitted() && !EMAIL_PATTERN.test(this.email().trim()));
  protected readonly adding = signal(false);
  protected readonly addMessage = signal<{ ok: boolean; key: string; params?: Record<string, string> } | null>(null);

  protected readonly confirming = signal<string | null>(null);
  protected readonly removing = signal(false);
  protected readonly listMessage = signal<{ ok: boolean; key: string; params?: Record<string, string> } | null>(null);

  constructor() {
    // The session exists only in the browser; the server renders the skeleton.
    if (isPlatformBrowser(inject(PLATFORM_ID))) void this.auth.ready.then(() => this.load());
  }

  async load(): Promise<void> {
    this.state.set('loading');
    const res = await this.api.list();
    if (res.ok) {
      this.team.set(
        [...res.team].sort((a, b) => (a.role === b.role ? a.createdAt.localeCompare(b.createdAt) : a.role === 'owner' ? -1 : 1)),
      );
      this.state.set('ready');
    } else {
      this.loadError.set(settingsErrorKey(res.error));
      this.state.set('error');
    }
  }

  protected canRemove(m: TeamMember): boolean {
    return m.role === 'staff' && m.userId !== this.myId();
  }

  protected askRemove(m: TeamMember): void {
    this.listMessage.set(null);
    this.confirming.set(m.userId);
  }

  protected async add(event: Event): Promise<void> {
    event.preventDefault();
    this.submitted.set(true);
    this.addMessage.set(null);
    const email = this.email().trim().toLowerCase();
    if (!EMAIL_PATTERN.test(email) || this.adding()) return;
    this.adding.set(true);
    const res = await this.api.add(email);
    this.adding.set(false);
    if (res.ok) {
      this.addMessage.set({ ok: true, key: res.data.invited ? 'adminSettings.staff.invited' : 'adminSettings.staff.added', params: { email } });
      this.email.set('');
      this.submitted.set(false);
      void this.load();
    } else {
      this.addMessage.set({ ok: false, key: settingsErrorKey(res.error) });
    }
  }

  protected async remove(m: TeamMember): Promise<void> {
    if (this.removing()) return;
    this.removing.set(true);
    const res = await this.api.remove(m.userId);
    this.removing.set(false);
    this.confirming.set(null);
    if (res.ok) {
      this.team.update((t) => t.filter((x) => x.userId !== m.userId));
      this.listMessage.set({ ok: true, key: 'adminSettings.staff.removed', params: { email: m.email ?? '' } });
    } else {
      this.listMessage.set({ ok: false, key: settingsErrorKey(res.error) });
    }
  }
}
