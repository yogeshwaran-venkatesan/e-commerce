import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { DatePipe, NgTemplateOutlet, isPlatformBrowser } from '@angular/common';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  LucideCheck,
  LucideCircleAlert,
  LucideCircleCheck,
  LucideCopy,
  LucideDownload,
  LucideFileSpreadsheet,
  LucideKeyRound,
  LucideLoaderCircle,
  LucideMonitorCog,
  LucideTrash2,
  LucideTriangleAlert,
} from '@lucide/angular';
import { AuthService } from '../../../core/auth/auth.service';
import type { LocalizedText } from '../../../core/config/shop-config.model';
import { LanguageService } from '../../../core/i18n/language.service';
import { LocalizePipe } from '../../../shared/pipes/localize.pipe';
import { AdminContext } from '../data/admin-context';
import {
  AdminStockService,
  MAX_KEY_NAME,
  countedAtIso,
  formatQty,
  stockAmount,
  stockErrorKey,
  toLocalInput,
  type StockUnit,
  type SyncKey,
  type SyncRequest,
  type SyncResult,
  type SyncRun,
  type SyncSettings,
} from '../data/admin-stock';
import {
  MAX_DATA_ROWS,
  applySavedMap,
  buildItems,
  findHeaderRow,
  headerCells,
  readSpreadsheet,
  toSavedMap,
  type ColumnMap,
} from '../data/spreadsheet';
import { AdminPageHeader } from '../ui/admin-ui';

interface PreviewRow {
  key: string;
  name: LocalizedText;
  sku: string | null;
  codes: string;
  current: string;
  counted: string;
  online: string | null;
  next: string;
  changed: boolean;
}

interface ProblemRow {
  key: string;
  code: string;
  name: string;
  problem: string;
}

type Msg = { ok: boolean; key: string; params?: Record<string, string | number> };

const SHOWN_ROWS = 500;
const SHOWN_PROBLEMS = 200;

/**
 * /admin/stock — "Stock sync" (owner and staff).
 *  a) Update from a billing-software report: the .xlsx / .csv file is read in the browser
 *     (data/spreadsheet.ts), the admin checks the column mapping (remembered per shop), previews
 *     the changes (stock-sync Edge Function, dry run), then applies them.
 *  b) Recent updates (stock_sync_runs).
 *  c) Owner only: device keys for sync agents / billing integrations (created and revoked by the
 *     Edge Function; the full key is shown once), and the Windows sync agent (public/sync-agent,
 *     docs/SYNC_AGENT.md): the stock sync address to paste into install.ps1, and the script downloads.
 */
@Component({
  selector: 'app-stock-sync-page',
  imports: [
    DatePipe,
    NgTemplateOutlet,
    TranslatePipe,
    LocalizePipe,
    AdminPageHeader,
    LucideCheck,
    LucideCircleAlert,
    LucideCircleCheck,
    LucideCopy,
    LucideDownload,
    LucideFileSpreadsheet,
    LucideKeyRound,
    LucideLoaderCircle,
    LucideMonitorCog,
    LucideTrash2,
    LucideTriangleAlert,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <adm-page-header [title]="'adminStock.title' | translate" [subtitle]="'adminStock.subtitle' | translate" />

    <div class="grid gap-5">
      <!-- a) Upload -->
      <section class="adm-card grid gap-4" aria-labelledby="stk-up-title">
        <div>
          <h2 id="stk-up-title" class="font-heading text-lg font-semibold text-ink">{{ 'adminStock.upload.title' | translate }}</h2>
          <p class="mt-1 text-sm text-muted">{{ 'adminStock.upload.intro' | translate }}</p>
        </div>

        @if (applied(); as a) {
          <div class="adm-alert adm-alert-success" role="status">
            <svg lucideCircleCheck [size]="18" class="mt-0.5 shrink-0 text-success"></svg>
            <div class="min-w-0 flex-1">
              <p class="font-semibold">{{ 'adminStock.applied.title' | translate }}</p>
              <p class="mt-1">
                {{ 'adminStock.applied.summary' | translate: { changed: a.summary.changed, matched: a.summary.matched, rows: a.summary.rows, problems: a.summary.problems } }}
              </p>
            </div>
          </div>
          @if (problemRows().length) {
            <ng-container *ngTemplateOutlet="problemsTpl" />
          }
          <div>
            <button type="button" class="adm-btn" (click)="startOver()"><svg lucideFileSpreadsheet [size]="16"></svg>{{ 'adminStock.applied.again' | translate }}</button>
          </div>
        } @else {
          <!-- file -->
          <div class="flex flex-wrap items-center gap-3">
            <input #fileInput id="stk-file" type="file" class="sr-only" aria-describedby="stk-file-hint"
                   accept=".csv,.tsv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                   [disabled]="!!busy()" (change)="onFile($any($event.target))" />
            <button type="button" class="adm-btn" [class.adm-btn-primary]="!rows()" [disabled]="!!busy()" (click)="fileInput.click()">
              @if (busy() === 'reading') {
                <svg lucideLoaderCircle [size]="16" class="animate-spin"></svg>{{ 'adminStock.upload.reading' | translate }}
              } @else {
                <svg lucideFileSpreadsheet [size]="16"></svg>{{ 'adminStock.upload.choose' | translate }}
              }
            </button>
            @if (fileName() && rows()) {
              <p class="min-w-0 break-words text-sm text-ink">{{ 'adminStock.upload.fileInfo' | translate: { name: fileName(), count: built().dataRows } }}</p>
            }
          </div>
          <p id="stk-file-hint" class="adm-hint mt-0">{{ 'adminStock.upload.fileHint' | translate }}</p>

          <div role="alert" class="empty:hidden">
            @if (fileError(); as e) {
              <div class="adm-alert adm-alert-danger">
                <svg lucideCircleAlert [size]="18" class="mt-0.5 shrink-0 text-danger"></svg>
                <p>{{ e.key | translate: e.params }}</p>
              </div>
            }
          </div>

          @if (rows()) {
            <!-- columns -->
            <fieldset class="grid gap-3 rounded-card border border-line p-3 sm:p-4">
              <legend class="px-1 text-sm font-semibold text-ink">{{ 'adminStock.upload.columnsTitle' | translate }}</legend>
              <p class="adm-hint mt-0">{{ 'adminStock.upload.columnsHint' | translate }}</p>
              <div class="grid gap-4 sm:grid-cols-2">
                <div>
                  <label class="adm-label" for="stk-col-code">{{ 'adminStock.upload.codeCol' | translate }} <span class="text-danger">*</span></label>
                  <select id="stk-col-code" class="adm-field" aria-describedby="stk-col-code-hint" [attr.aria-invalid]="submitted() && mapError() === 'code'"
                          (change)="setColumn('code', $any($event.target).value)">
                    <option value="" [selected]="map().code === null">{{ 'adminStock.upload.chooseColumn' | translate }}</option>
                    @for (h of headers(); track $index) {
                      <option [value]="$index" [selected]="map().code === $index">{{ columnLabel($index, h) }}</option>
                    }
                  </select>
                  <p id="stk-col-code-hint" class="adm-hint">{{ 'adminStock.upload.codeColHint' | translate }}</p>
                  @if (submitted() && mapError() === 'code') {
                    <p class="adm-error">{{ 'adminStock.upload.chooseColumn' | translate }}</p>
                  }
                </div>
                <div>
                  <label class="adm-label" for="stk-col-qty">{{ 'adminStock.upload.qtyCol' | translate }} <span class="text-danger">*</span></label>
                  <select id="stk-col-qty" class="adm-field" aria-describedby="stk-col-qty-hint"
                          [attr.aria-invalid]="submitted() && (mapError() === 'quantity' || mapError() === 'same')" (change)="setColumn('quantity', $any($event.target).value)">
                    <option value="" [selected]="map().quantity === null">{{ 'adminStock.upload.chooseColumn' | translate }}</option>
                    @for (h of headers(); track $index) {
                      <option [value]="$index" [selected]="map().quantity === $index">{{ columnLabel($index, h) }}</option>
                    }
                  </select>
                  <p id="stk-col-qty-hint" class="adm-hint">{{ 'adminStock.upload.qtyColHint' | translate }}</p>
                  @if (submitted() && mapError() === 'quantity') {
                    <p class="adm-error">{{ 'adminStock.upload.chooseColumn' | translate }}</p>
                  } @else if (submitted() && mapError() === 'same') {
                    <p class="adm-error">{{ 'adminStock.upload.sameColumn' | translate }}</p>
                  }
                </div>
                <div>
                  <label class="adm-label" for="stk-col-unit">{{ 'adminStock.upload.unitCol' | translate }}</label>
                  <select id="stk-col-unit" class="adm-field" aria-describedby="stk-col-unit-hint" (change)="setColumn('unit', $any($event.target).value)">
                    <option value="" [selected]="map().unit === null">{{ 'adminStock.upload.noColumn' | translate }}</option>
                    @for (h of headers(); track $index) {
                      <option [value]="$index" [selected]="map().unit === $index">{{ columnLabel($index, h) }}</option>
                    }
                  </select>
                  <p id="stk-col-unit-hint" class="adm-hint">{{ 'adminStock.upload.unitColHint' | translate }}</p>
                </div>
                <div>
                  <label class="adm-label" for="stk-col-name">{{ 'adminStock.upload.nameCol' | translate }}</label>
                  <select id="stk-col-name" class="adm-field" aria-describedby="stk-col-name-hint" (change)="setColumn('name', $any($event.target).value)">
                    <option value="" [selected]="map().name === null">{{ 'adminStock.upload.noColumn' | translate }}</option>
                    @for (h of headers(); track $index) {
                      <option [value]="$index" [selected]="map().name === $index">{{ columnLabel($index, h) }}</option>
                    }
                  </select>
                  <p id="stk-col-name-hint" class="adm-hint">{{ 'adminStock.upload.nameColHint' | translate }}</p>
                </div>
              </div>
            </fieldset>

            <!-- options -->
            <fieldset class="grid gap-3 rounded-card border border-line p-3 sm:p-4">
              <legend class="px-1 text-sm font-semibold text-ink">{{ 'adminStock.upload.optionsTitle' | translate }}</legend>
              <div class="grid gap-4 sm:grid-cols-2">
                <div>
                  <label class="adm-label" for="stk-counted">{{ 'adminStock.upload.countedAt' | translate }} <span class="text-danger">*</span></label>
                  <input id="stk-counted" type="datetime-local" class="adm-field" [value]="countedAt()" [attr.max]="maxCountedAt"
                         [attr.aria-invalid]="submitted() && !!countedError()" aria-describedby="stk-counted-hint" (input)="setCountedAt($any($event.target).value)" />
                  <p id="stk-counted-hint" class="adm-hint">{{ 'adminStock.upload.countedAtHint' | translate }}</p>
                  @if (submitted() && countedError(); as ce) {
                    <p class="adm-error">{{ 'adminStock.upload.' + ce | translate }}</p>
                  }
                </div>
                <div>
                  <label class="adm-label" for="stk-loose">{{ 'adminStock.upload.looseUnit' | translate }}</label>
                  <select id="stk-loose" class="adm-field" aria-describedby="stk-loose-hint" (change)="setLooseUnit($any($event.target).value)">
                    <option value="kg" [selected]="looseUnit() === 'kg'">{{ 'adminStock.upload.looseUnitKg' | translate }}</option>
                    <option value="g" [selected]="looseUnit() === 'g'">{{ 'adminStock.upload.looseUnitG' | translate }}</option>
                  </select>
                  <p id="stk-loose-hint" class="adm-hint">{{ 'adminStock.upload.looseUnitHint' | translate }}</p>
                </div>
              </div>
              <div>
                <label class="adm-check">
                  <input type="checkbox" [checked]="subtractOnline()" aria-describedby="stk-sub-hint" (change)="setSubtract($any($event.target).checked)" />
                  {{ 'adminStock.upload.subtract' | translate }}
                </label>
                <p id="stk-sub-hint" class="adm-hint mt-0">{{ 'adminStock.upload.subtractHint' | translate }}</p>
              </div>
            </fieldset>

            <div role="alert" class="empty:hidden">
              @if (submitted() && itemsError(); as ie) {
                <div class="adm-alert adm-alert-danger"><p>{{ ie.key | translate: ie.params }}</p></div>
              }
              @if (actionError(); as ae) {
                <div class="adm-alert adm-alert-danger"><p>{{ ae | translate }}</p></div>
              }
            </div>

            @if (!preview()) {
              <div class="flex flex-wrap gap-2">
                <button type="button" class="adm-btn adm-btn-primary" [disabled]="!!busy()" (click)="runPreview()">
                  @if (busy() === 'preview') {
                    <svg lucideLoaderCircle [size]="16" class="animate-spin"></svg>{{ 'adminStock.upload.previewing' | translate }}
                  } @else {
                    {{ 'adminStock.upload.preview' | translate }}
                  }
                </button>
              </div>
            }

            <!-- preview -->
            @if (preview(); as pv) {
              <div class="grid gap-3" aria-labelledby="stk-pv-title" role="region">
                <div class="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h3 id="stk-pv-title" class="font-heading text-base font-semibold text-ink">{{ 'adminStock.preview.title' | translate }}</h3>
                    <p class="mt-1 text-sm text-muted" role="status">
                      {{ 'adminStock.preview.summary' | translate: { rows: pv.summary.rows, matched: pv.summary.matched, changed: pv.summary.changed, problems: pv.summary.problems + localProblemCount() } }}
                    </p>
                  </div>
                  @if (pv.items.length) {
                    <label class="adm-check">
                      <input type="checkbox" [checked]="onlyChanges()" (change)="onlyChanges.set($any($event.target).checked)" />
                      {{ 'adminStock.preview.onlyChanges' | translate }}
                    </label>
                  }
                </div>

                @if (!pv.items.length) {
                  <div class="adm-alert adm-alert-warning"><svg lucideTriangleAlert [size]="18" class="mt-0.5 shrink-0"></svg><p>{{ 'adminStock.preview.noMatches' | translate }}</p></div>
                } @else if (!pv.summary.changed) {
                  <div class="adm-alert adm-alert-success"><svg lucideCheck [size]="18" class="mt-0.5 shrink-0 text-success"></svg><p>{{ 'adminStock.preview.noChanges' | translate }}</p></div>
                }

                @if (visibleRows().length) {
                  <div class="overflow-x-auto rounded-card border border-line bg-surface">
                    <table class="adm-table" [attr.aria-label]="'adminStock.preview.tableLabel' | translate">
                      <thead>
                        <tr>
                          <th scope="col">{{ 'adminStock.preview.item' | translate }}</th>
                          <th scope="col">{{ 'adminStock.preview.codes' | translate }}</th>
                          <th scope="col" class="text-right">{{ 'adminStock.preview.current' | translate }}</th>
                          <th scope="col" class="text-right">{{ 'adminStock.preview.counted' | translate }}</th>
                          <th scope="col" class="text-right">{{ 'adminStock.preview.online' | translate }}</th>
                          <th scope="col" class="text-right">{{ 'adminStock.preview.next' | translate }}</th>
                        </tr>
                      </thead>
                      <tbody>
                        @for (r of visibleRows(); track r.key) {
                          <tr [class.text-muted]="!r.changed">
                            <td class="min-w-40">
                              <span class="font-semibold" [class.text-ink]="r.changed">{{ r.name | localize }}</span>
                              @if (r.sku) {
                                <span class="block text-xs text-muted">{{ r.sku }}</span>
                              }
                            </td>
                            <td class="max-w-48 break-words text-xs">{{ r.codes }}</td>
                            <td class="whitespace-nowrap text-right tabular-nums">{{ r.current }}</td>
                            <td class="whitespace-nowrap text-right tabular-nums">{{ r.counted }}</td>
                            <td class="whitespace-nowrap text-right tabular-nums">{{ r.online === null ? '' : '− ' + r.online }}</td>
                            <td class="whitespace-nowrap text-right tabular-nums">
                              <span [class.font-semibold]="r.changed" [class.text-ink]="r.changed">{{ r.next }}</span>
                              <span class="block">
                                @if (r.changed) {
                                  <span class="adm-badge adm-badge-primary">{{ 'adminStock.preview.changes' | translate }}</span>
                                } @else {
                                  <span class="text-xs">{{ 'adminStock.preview.noChange' | translate }}</span>
                                }
                              </span>
                            </td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                }
                @if (shownRowsTotal() > visibleRows().length) {
                  <p class="adm-hint mt-0">{{ 'adminStock.preview.problemsMore' | translate: { shown: visibleRows().length, count: shownRowsTotal() } }}</p>
                }
                @if (onlyChanges() && hiddenUnchanged() > 0) {
                  <p class="adm-hint mt-0">{{ 'adminStock.preview.hiddenUnchanged' | translate: { count: hiddenUnchanged() } }}</p>
                }

                @if (problemRows().length) {
                  <ng-container *ngTemplateOutlet="problemsTpl" />
                }

                <div class="flex flex-wrap gap-2">
                  <button type="button" class="adm-btn adm-btn-primary" [disabled]="!!busy() || !pv.summary.changed" (click)="apply()">
                    @if (busy() === 'apply') {
                      <svg lucideLoaderCircle [size]="16" class="animate-spin"></svg>{{ 'adminStock.preview.applying' | translate }}
                    } @else {
                      {{ 'adminStock.preview.apply' | translate: { count: pv.summary.changed } }}
                    }
                  </button>
                  <button type="button" class="adm-btn" [disabled]="!!busy()" (click)="startOver()">{{ 'adminStock.preview.cancel' | translate }}</button>
                </div>
              </div>
            }
          }
        }

        <ng-template #problemsTpl>
          <div class="grid gap-2">
            <h3 class="font-heading text-base font-semibold text-ink">{{ 'adminStock.preview.problemsTitle' | translate: { count: problemTotal() } }}</h3>
            <div class="overflow-x-auto rounded-card border border-line bg-surface">
              <table class="adm-table">
                <thead>
                  <tr>
                    <th scope="col">{{ 'adminStock.preview.problemCode' | translate }}</th>
                    <th scope="col">{{ 'adminStock.preview.problemName' | translate }}</th>
                    <th scope="col">{{ 'adminStock.preview.problemReason' | translate }}</th>
                  </tr>
                </thead>
                <tbody>
                  @for (p of problemRows(); track p.key) {
                    <tr>
                      <td class="max-w-40 break-all font-semibold">{{ p.code }}</td>
                      <td class="min-w-32">{{ p.name }}</td>
                      <td class="min-w-56 text-sm">{{ 'adminStock.problems.' + p.problem | translate }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            @if (problemTotal() > problemRows().length) {
              <p class="adm-hint mt-0">{{ 'adminStock.preview.problemsMore' | translate: { shown: problemRows().length, count: problemTotal() } }}</p>
            }
          </div>
        </ng-template>
      </section>

      <!-- b) Recent updates -->
      <section class="adm-card grid gap-3" aria-labelledby="stk-runs-title">
        <h2 id="stk-runs-title" class="font-heading text-lg font-semibold text-ink">{{ 'adminStock.runs.title' | translate }}</h2>
        @if (runsState() === 'loading') {
          <div class="space-y-2" aria-hidden="true">
            @for (i of [0, 1, 2]; track i) {
              <div class="adm-skeleton h-10"></div>
            }
          </div>
          <p class="sr-only" role="status">{{ 'admin.common.loading' | translate }}</p>
        } @else if (runsState() === 'error') {
          <div class="adm-alert adm-alert-danger">
            <p class="flex-1">{{ 'admin.errors.' + runsError() | translate }}</p>
            <button type="button" class="adm-btn adm-btn-sm" (click)="loadRuns()">{{ 'admin.common.retry' | translate }}</button>
          </div>
        } @else if (!runs().length) {
          <p class="text-sm text-muted">{{ 'adminStock.runs.empty' | translate }}</p>
        } @else {
          <div class="overflow-x-auto">
            <table class="adm-table">
              <thead>
                <tr>
                  <th scope="col">{{ 'adminStock.runs.when' | translate }}</th>
                  <th scope="col">{{ 'adminStock.runs.source' | translate }}</th>
                  <th scope="col" class="text-right">{{ 'adminStock.runs.rows' | translate }}</th>
                  <th scope="col" class="text-right">{{ 'adminStock.runs.matched' | translate }}</th>
                  <th scope="col" class="text-right">{{ 'adminStock.runs.changed' | translate }}</th>
                  <th scope="col" class="text-right">{{ 'adminStock.runs.problems' | translate }}</th>
                </tr>
              </thead>
              <tbody>
                @for (r of runs(); track r.id) {
                  <tr>
                    <td class="whitespace-nowrap">
                      {{ r.createdAt | date: 'd MMM y, h:mm a' : undefined : locale() }}
                      @if (r.countedAt) {
                        <span class="block text-xs text-muted">{{ 'adminStock.runs.countedAt' | translate: { date: (r.countedAt | date: 'd MMM, h:mm a' : undefined : locale()) } }}</span>
                      }
                    </td>
                    <td>{{ 'adminStock.runs.' + r.source | translate }}</td>
                    <td class="text-right tabular-nums">{{ r.rows }}</td>
                    <td class="text-right tabular-nums">{{ r.matched }}</td>
                    <td class="text-right tabular-nums">{{ r.changed }}</td>
                    <td class="text-right tabular-nums" [class.text-danger]="r.problems > 0">{{ r.problems }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </section>

      <!-- c) Sync agents (owner) -->
      @if (ctx.isOwner()) {
        <section class="adm-card grid gap-4" aria-labelledby="stk-keys-title">
          <div>
            <h2 id="stk-keys-title" class="flex items-center gap-2 font-heading text-lg font-semibold text-ink">
              <svg lucideKeyRound [size]="18" class="text-primary"></svg>{{ 'adminStock.keys.title' | translate }}
            </h2>
            <p class="mt-1 text-sm text-muted">{{ 'adminStock.keys.intro' | translate }}</p>
          </div>

          @if (newKey(); as k) {
            <div class="adm-alert adm-alert-warning" role="status">
              <svg lucideTriangleAlert [size]="18" class="mt-0.5 shrink-0"></svg>
              <div class="grid min-w-0 flex-1 gap-2">
                <label class="adm-label mb-0" for="stk-newkey">{{ 'adminStock.keys.newKey' | translate }}</label>
                <div class="flex flex-wrap gap-2">
                  <input #keyField id="stk-newkey" class="adm-field min-w-0 flex-1 font-mono" readonly [value]="k" aria-describedby="stk-newkey-warn" (focus)="keyField.select()" />
                  <button type="button" class="adm-btn" (click)="copyKey(keyField)">
                    @if (copyState() === 'copied') {
                      <svg lucideCheck [size]="16"></svg>{{ 'adminStock.keys.copied' | translate }}
                    } @else {
                      <svg lucideCopy [size]="16"></svg>{{ 'adminStock.keys.copy' | translate }}
                    }
                  </button>
                </div>
                <p id="stk-newkey-warn" class="font-semibold">{{ 'adminStock.keys.warning' | translate }}</p>
                @if (copyState() === 'failed') {
                  <p class="text-danger">{{ 'adminStock.keys.copyFailed' | translate }}</p>
                }
                <div>
                  <button type="button" class="adm-btn adm-btn-sm" (click)="closeNewKey()">{{ 'adminStock.keys.done' | translate }}</button>
                </div>
              </div>
            </div>
          }

          <form class="grid gap-2 sm:grid-cols-[minmax(0,20rem)_auto] sm:items-start" novalidate (submit)="$event.preventDefault(); createKey()">
            <div>
              <label class="adm-label" for="stk-keyname">{{ 'adminStock.keys.name' | translate }}</label>
              <input id="stk-keyname" class="adm-field" [attr.maxlength]="maxKeyName" autocomplete="off" [value]="keyName()"
                     [attr.aria-invalid]="keySubmitted() && keyNameInvalid()" aria-describedby="stk-keyname-hint" (input)="keyName.set($any($event.target).value)" />
              <p id="stk-keyname-hint" class="adm-hint">{{ 'adminStock.keys.nameHint' | translate }} {{ 'adminStock.keys.limit' | translate }}</p>
              @if (keySubmitted() && keyNameInvalid()) {
                <p class="adm-error">{{ 'adminStock.keys.nameInvalid' | translate }}</p>
              }
            </div>
            <button type="submit" class="adm-btn adm-btn-primary sm:mt-6" [disabled]="creating()">
              @if (creating()) {
                <svg lucideLoaderCircle [size]="16" class="animate-spin"></svg>{{ 'adminStock.keys.creating' | translate }}
              } @else {
                <svg lucideKeyRound [size]="16"></svg>{{ 'adminStock.keys.create' | translate }}
              }
            </button>
          </form>

          <div role="status" aria-live="polite" class="empty:hidden">
            @if (keysMessage(); as m) {
              <div class="adm-alert" [class.adm-alert-success]="m.ok" [class.adm-alert-danger]="!m.ok">{{ m.key | translate: m.params }}</div>
            }
          </div>

          @if (keysState() === 'loading') {
            <div class="adm-skeleton h-10" aria-hidden="true"></div>
          } @else if (keysState() === 'error') {
            <div class="adm-alert adm-alert-danger">
              <p class="flex-1">{{ 'admin.errors.' + keysError() | translate }}</p>
              <button type="button" class="adm-btn adm-btn-sm" (click)="loadKeys()">{{ 'admin.common.retry' | translate }}</button>
            </div>
          } @else if (!keys().length) {
            <p class="text-sm text-muted">{{ 'adminStock.keys.empty' | translate }}</p>
          } @else {
            <div class="overflow-x-auto">
              <table class="adm-table">
                <thead>
                  <tr>
                    <th scope="col">{{ 'adminStock.keys.colName' | translate }}</th>
                    <th scope="col">{{ 'adminStock.keys.colKey' | translate }}</th>
                    <th scope="col">{{ 'adminStock.keys.colCreated' | translate }}</th>
                    <th scope="col">{{ 'adminStock.keys.colLastUsed' | translate }}</th>
                    <th scope="col">{{ 'adminStock.keys.colStatus' | translate }}</th>
                    <th scope="col"><span class="sr-only">{{ 'admin.common.actions' | translate }}</span></th>
                  </tr>
                </thead>
                <tbody>
                  @for (k of keys(); track k.id) {
                    <tr [class.text-muted]="!!k.revokedAt">
                      <td class="max-w-48 break-words font-semibold">{{ k.name }}</td>
                      <td class="whitespace-nowrap font-mono text-xs">{{ k.keyPrefix }}…</td>
                      <td class="whitespace-nowrap">{{ k.createdAt | date: 'd MMM y' : undefined : locale() }}</td>
                      <td class="whitespace-nowrap">
                        {{ k.lastUsedAt ? (k.lastUsedAt | date: 'd MMM y, h:mm a' : undefined : locale()) : ('adminStock.keys.never' | translate) }}
                      </td>
                      <td>
                        @if (k.revokedAt) {
                          <span class="adm-badge">{{ 'adminStock.keys.revoked' | translate }}</span>
                        } @else {
                          <span class="adm-badge adm-badge-success">{{ 'adminStock.keys.active' | translate }}</span>
                        }
                      </td>
                      <td class="text-right">
                        @if (!k.revokedAt) {
                          @if (confirmingRevoke() === k.id) {
                            <div class="flex flex-wrap items-center justify-end gap-2" role="group" [attr.aria-label]="'adminStock.keys.confirmRevoke' | translate: { name: k.name }">
                              <span class="text-xs text-muted">{{ 'adminStock.keys.confirmRevoke' | translate: { name: k.name } }}</span>
                              <button type="button" class="adm-btn adm-btn-sm adm-btn-danger" [disabled]="revoking()" (click)="revoke(k)">
                                @if (revoking()) {
                                  <svg lucideLoaderCircle [size]="14" class="animate-spin"></svg>
                                }
                                {{ 'adminStock.keys.revoke' | translate }}
                              </button>
                              <button type="button" class="adm-btn adm-btn-sm" [disabled]="revoking()" (click)="confirmingRevoke.set(null)">{{ 'admin.common.cancel' | translate }}</button>
                            </div>
                          } @else {
                            <button type="button" class="adm-btn adm-btn-sm adm-btn-danger" (click)="askRevoke(k)" [attr.aria-label]="'adminStock.keys.revokeLabel' | translate: { name: k.name }">
                              <svg lucideTrash2 [size]="14"></svg>{{ 'adminStock.keys.revoke' | translate }}
                            </button>
                          }
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
          <!-- Windows sync agent (public/sync-agent) -->
          <div class="grid gap-3 border-t border-line pt-4" aria-labelledby="stk-agent-title">
            <div>
              <h3 id="stk-agent-title" class="flex items-center gap-2 font-heading text-base font-semibold text-ink">
                <svg lucideMonitorCog [size]="18" class="text-primary"></svg>{{ 'adminStock.agent.title' | translate }}
              </h3>
              <p class="mt-1 text-sm text-muted">{{ 'adminStock.agent.intro' | translate }}</p>
            </div>

            @if (syncEndpoint) {
              <div class="grid gap-1">
                <label class="adm-label mb-0" for="stk-endpoint">{{ 'adminStock.agent.address' | translate }}</label>
                <div class="flex flex-wrap items-center gap-2">
                  <input #endpointField id="stk-endpoint" class="adm-field min-w-0 flex-1 font-mono text-sm" readonly [value]="syncEndpoint" (focus)="endpointField.select()" />
                  <button type="button" class="adm-btn" (click)="copyEndpoint(endpointField)">
                    @if (endpointCopy() === 'copied') {
                      <svg lucideCheck [size]="16"></svg>{{ 'adminStock.keys.copied' | translate }}
                    } @else {
                      <svg lucideCopy [size]="16"></svg>{{ 'adminStock.keys.copy' | translate }}
                    }
                  </button>
                </div>
                @if (endpointCopy() === 'failed') {
                  <p class="text-sm text-danger">{{ 'adminStock.keys.copyFailed' | translate }}</p>
                }
              </div>
            }

            <div class="flex flex-wrap gap-2">
              @for (f of agentFiles; track f.file) {
                <a class="adm-btn adm-btn-sm" [href]="'/sync-agent/' + f.file" [attr.download]="f.file">
                  <svg lucideDownload [size]="14"></svg>{{ f.label | translate }}
                </a>
              }
            </div>

            <ol class="grid list-decimal gap-1 pl-5 text-sm text-ink">
              <li>{{ 'adminStock.agent.step1' | translate }}</li>
              <li>{{ 'adminStock.agent.step2' | translate }}</li>
              <li>{{ 'adminStock.agent.step3' | translate }} <code class="rounded bg-canvas px-1 font-mono text-xs">powershell -ExecutionPolicy Bypass -File .\\install.ps1</code></li>
              <li>{{ 'adminStock.agent.step4' | translate }}</li>
            </ol>
            <p class="text-xs text-muted">{{ 'adminStock.agent.notes' | translate }}</p>
          </div>
        </section>
      }
    </div>
  `,
})
export class AdminStockSyncPage {
  protected readonly ctx = inject(AdminContext);
  private readonly api = inject(AdminStockService);
  private readonly auth = inject(AuthService);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);

  protected readonly maxKeyName = MAX_KEY_NAME;
  protected readonly locale = computed(() => `${this.language.current()}-IN`);
  /** The latest time the counted-at picker offers (now, local). */
  protected maxCountedAt = toLocalInput(new Date());

  // settings (remembered per shop)
  private settings: SyncSettings = { subtractOnline: true, looseUnit: 'kg', columnMap: null };

  // file + mapping
  protected readonly busy = signal<'reading' | 'preview' | 'apply' | null>(null);
  protected readonly fileName = signal('');
  protected readonly rows = signal<string[][] | null>(null);
  private readonly headerRow = signal(-1);
  protected readonly headers = computed(() => headerCells(this.rows() ?? [], this.headerRow()));
  protected readonly map = signal<ColumnMap>({ code: null, quantity: null, unit: null, name: null });
  protected readonly fileError = signal<Msg | null>(null);
  protected readonly built = computed(() => buildItems(this.rows() ?? [], this.headerRow(), this.map()));

  // options
  protected readonly countedAt = signal(toLocalInput(new Date()));
  protected readonly looseUnit = signal<'kg' | 'g'>('kg');
  protected readonly subtractOnline = signal(true);

  protected readonly submitted = signal(false);
  protected readonly mapError = computed<'code' | 'quantity' | 'same' | null>(() => {
    const m = this.map();
    if (m.code === null) return 'code';
    if (m.quantity === null) return 'quantity';
    return m.code === m.quantity ? 'same' : null;
  });
  protected readonly countedError = computed(() => {
    const r = countedAtIso(this.countedAt());
    return r.ok ? null : r.error === 'future' ? 'countedAtFuture' : r.error === 'old' ? 'countedAtOld' : 'countedAtInvalid';
  });
  protected readonly itemsError = computed<Msg | null>(() => {
    if (this.mapError()) return null;
    const b = this.built();
    if (b.dataRows > MAX_DATA_ROWS) return { ok: false, key: 'adminStock.errors.TOO_MANY_ROWS', params: { count: b.dataRows } };
    if (!b.items.length) return { ok: false, key: 'adminStock.errors.NO_ITEMS' };
    return null;
  });

  // preview / apply
  private lastRequest: SyncRequest | null = null;
  protected readonly preview = signal<SyncResult | null>(null);
  protected readonly applied = signal<SyncResult | null>(null);
  protected readonly actionError = signal<string | null>(null);
  protected readonly onlyChanges = signal(true);
  /** Problems found by the browser, captured with the request they belong to. */
  private readonly localProblems = signal<ProblemRow[]>([]);
  private readonly fileNames = signal<Map<string, string>>(new Map());
  protected readonly localProblemCount = computed(() => this.localProblems().length);

  private readonly allRows = computed<PreviewRow[]>(() => {
    const res = this.preview();
    if (!res) return [];
    const lang = this.language.current();
    return res.items.map((it, i) => ({
      key: `${it.productId}:${it.variantId ?? ''}:${i}`,
      name: it.name,
      sku: it.sku,
      codes: it.codes.join(', '),
      current: this.amount(it.current, it.unit, lang),
      counted: this.amount(it.counted, it.unit, lang),
      online: it.onlineSince ? this.amount(it.onlineSince, it.unit, lang) : null,
      next: this.amount(it.next, it.unit, lang),
      changed: it.current !== it.next,
    }));
  });
  private readonly filteredRows = computed(() => (this.onlyChanges() ? this.allRows().filter((r) => r.changed) : this.allRows()));
  protected readonly visibleRows = computed(() => this.filteredRows().slice(0, SHOWN_ROWS));
  protected readonly shownRowsTotal = computed(() => this.filteredRows().length);
  protected readonly hiddenUnchanged = computed(() => this.allRows().length - this.filteredRows().length);

  private readonly allProblems = computed<ProblemRow[]>(() => {
    const res = this.preview() ?? this.applied();
    const names = this.fileNames();
    const server = (res?.problems ?? []).map((p, i) => ({ key: `s${i}`, code: p.code, name: names.get(p.code.toLowerCase()) ?? '', problem: p.problem }));
    return [...this.localProblems(), ...server];
  });
  protected readonly problemRows = computed(() => this.allProblems().slice(0, SHOWN_PROBLEMS));
  protected readonly problemTotal = computed(() => {
    const res = this.preview() ?? this.applied();
    return this.localProblems().length + Math.max(res?.summary.problems ?? 0, res?.problems.length ?? 0);
  });

  // runs
  protected readonly runs = signal<SyncRun[]>([]);
  protected readonly runsState = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly runsError = signal('UNKNOWN');

  // keys (owner)
  protected readonly keys = signal<SyncKey[]>([]);
  protected readonly keysState = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly keysError = signal('UNKNOWN');
  protected readonly keyName = signal('');
  protected readonly keySubmitted = signal(false);
  protected readonly keyNameInvalid = computed(() => {
    const n = this.keyName().trim();
    // eslint-disable-next-line no-control-regex
    return !n || n.length > MAX_KEY_NAME || /[\u0000-\u001f\u007f]/.test(n);
  });
  protected readonly creating = signal(false);
  protected readonly newKey = signal<string | null>(null);
  protected readonly copyState = signal<'idle' | 'copied' | 'failed'>('idle');
  protected readonly confirmingRevoke = signal<string | null>(null);
  protected readonly revoking = signal(false);
  protected readonly keysMessage = signal<Msg | null>(null);

  // Windows sync agent (owner)
  protected readonly syncEndpoint = this.api.syncEndpoint();
  protected readonly endpointCopy = signal<'idle' | 'copied' | 'failed'>('idle');
  protected readonly agentFiles = [
    { file: 'angadi-sync.ps1', label: 'adminStock.agent.downloadAgent' },
    { file: 'install.ps1', label: 'adminStock.agent.downloadInstall' },
    { file: 'uninstall.ps1', label: 'adminStock.agent.downloadUninstall' },
  ] as const;

  constructor() {
    // The session exists only in the browser; the server renders the empty frame.
    if (isPlatformBrowser(inject(PLATFORM_ID))) {
      void this.auth.ready.then(() => {
        void this.loadSettings();
        void this.loadRuns();
        if (this.ctx.isOwner()) void this.loadKeys();
      });
    }
  }

  private amount(n: number, unit: StockUnit, lang: string): string {
    const a = stockAmount(n, unit);
    return this.translate.instant(`adminCatalog.units.${a.key}`, { n: formatQty(a.value, lang) });
  }

  protected columnLabel(i: number, header: string): string {
    return header
      ? this.translate.instant('adminStock.upload.columnNamed', { n: i + 1, name: header })
      : this.translate.instant('adminStock.upload.columnN', { n: i + 1 });
  }

  // ── settings ──────────────────────────────────────────────────────────────
  private async loadSettings(): Promise<void> {
    const r = await this.api.settings();
    if (!r.ok) return; // defaults are fine; saving later reports a problem if any
    this.settings = r.data;
    if (!this.rows()) {
      this.looseUnit.set(r.data.looseUnit);
      this.subtractOnline.set(r.data.subtractOnline);
    }
  }

  private async saveSettings(): Promise<void> {
    const next: SyncSettings = {
      subtractOnline: this.subtractOnline(),
      looseUnit: this.looseUnit(),
      columnMap: { ...toSavedMap(this.headers(), this.map()) },
    };
    this.settings = next;
    await this.api.saveSettings(next);
  }

  // ── file + mapping ────────────────────────────────────────────────────────
  protected async onFile(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.busy()) return;
    this.resetResults();
    this.fileError.set(null);
    this.submitted.set(false);
    this.busy.set('reading');
    const r = await readSpreadsheet(file);
    this.busy.set(null);
    if (!r.ok) {
      this.rows.set(null);
      this.fileName.set('');
      this.fileError.set({ ok: false, key: `adminStock.errors.${r.error}` });
      return;
    }
    const header = findHeaderRow(r.rows);
    if (header < 0) {
      this.rows.set(null);
      this.fileName.set('');
      this.fileError.set({ ok: false, key: 'adminStock.errors.NO_HEADER' });
      return;
    }
    this.fileName.set(file.name);
    this.headerRow.set(header);
    this.rows.set(r.rows);
    this.map.set(applySavedMap(this.headers(), this.settings.columnMap));
    this.looseUnit.set(this.settings.looseUnit);
    this.subtractOnline.set(this.settings.subtractOnline);
    this.countedAt.set(toLocalInput(new Date()));
    this.maxCountedAt = toLocalInput(new Date());
  }

  protected setColumn(which: keyof ColumnMap, value: string): void {
    const i = value === '' ? null : Number(value);
    this.map.update((m) => ({ ...m, [which]: i !== null && Number.isInteger(i) ? i : null }));
    this.resetResults();
  }

  protected setCountedAt(v: string): void {
    this.countedAt.set(v);
    this.resetResults();
  }

  protected setLooseUnit(v: string): void {
    this.looseUnit.set(v === 'g' ? 'g' : 'kg');
    this.resetResults();
  }

  protected setSubtract(v: boolean): void {
    this.subtractOnline.set(v);
    this.resetResults();
  }

  /** Any change after a preview makes it stale: preview again before applying. */
  private resetResults(): void {
    this.preview.set(null);
    this.applied.set(null);
    this.actionError.set(null);
    this.lastRequest = null;
  }

  protected startOver(): void {
    this.resetResults();
    this.rows.set(null);
    this.fileName.set('');
    this.headerRow.set(-1);
    this.fileError.set(null);
    this.submitted.set(false);
    this.localProblems.set([]);
  }

  // ── preview / apply ───────────────────────────────────────────────────────
  protected async runPreview(): Promise<void> {
    if (this.busy()) return;
    this.submitted.set(true);
    this.actionError.set(null);
    const when = countedAtIso(this.countedAt());
    if (this.mapError() || this.itemsError() || !when.ok) {
      setTimeout(() => (document.querySelector('app-stock-sync-page [aria-invalid="true"]') as HTMLElement | null)?.focus());
      return;
    }
    const b = this.built();
    const req: SyncRequest = { items: b.items, countedAt: when.iso, subtractOnline: this.subtractOnline(), looseUnit: this.looseUnit() };
    this.busy.set('preview');
    const r = await this.api.run('preview', req);
    this.busy.set(null);
    if (!r.ok) {
      this.actionError.set(stockErrorKey(r.error));
      return;
    }
    this.lastRequest = req;
    this.fileNames.set(b.names);
    this.localProblems.set(b.problems.map((p, i) => ({ key: `l${i}`, code: p.code, name: p.name, problem: p.problem })));
    this.onlyChanges.set(true);
    this.preview.set(r.data);
    void this.saveSettings();
  }

  protected async apply(): Promise<void> {
    const req = this.lastRequest;
    if (!req || this.busy() || !this.preview()) return;
    this.actionError.set(null);
    this.busy.set('apply');
    const r = await this.api.run('apply', req);
    this.busy.set(null);
    if (!r.ok) {
      this.actionError.set(stockErrorKey(r.error));
      return;
    }
    this.preview.set(null);
    this.lastRequest = null;
    this.applied.set(r.data);
    this.rows.set(null);
    this.fileName.set('');
    void this.loadRuns();
  }

  // ── runs ──────────────────────────────────────────────────────────────────
  async loadRuns(): Promise<void> {
    this.runsState.set('loading');
    const r = await this.api.runs();
    if (!r.ok) {
      this.runsError.set(r.error);
      this.runsState.set('error');
      return;
    }
    this.runs.set(r.data);
    this.runsState.set('ready');
  }

  // ── keys (owner) ──────────────────────────────────────────────────────────
  async loadKeys(): Promise<void> {
    this.keysState.set('loading');
    const r = await this.api.keys();
    if (!r.ok) {
      this.keysError.set(r.error);
      this.keysState.set('error');
      return;
    }
    this.keys.set(r.data);
    this.keysState.set('ready');
  }

  protected async createKey(): Promise<void> {
    this.keySubmitted.set(true);
    this.keysMessage.set(null);
    if (this.keyNameInvalid() || this.creating()) return;
    this.creating.set(true);
    const r = await this.api.createKey(this.keyName().trim());
    this.creating.set(false);
    if (!r.ok) {
      this.keysMessage.set({ ok: false, key: stockErrorKey(r.error) });
      return;
    }
    this.newKey.set(r.data.key);
    this.copyState.set('idle');
    this.keyName.set('');
    this.keySubmitted.set(false);
    void this.loadKeys();
  }

  protected async copyKey(field: HTMLInputElement): Promise<void> {
    const key = this.newKey();
    if (!key) return;
    try {
      await navigator.clipboard.writeText(key);
      this.copyState.set('copied');
    } catch {
      field.focus();
      field.select();
      this.copyState.set('failed');
    }
  }

  protected async copyEndpoint(field: HTMLInputElement): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.syncEndpoint);
      this.endpointCopy.set('copied');
    } catch {
      field.focus();
      field.select();
      this.endpointCopy.set('failed');
    }
  }

  /** Forgets the key (it cannot be shown again). */
  protected closeNewKey(): void {
    this.newKey.set(null);
    this.copyState.set('idle');
  }

  protected askRevoke(k: SyncKey): void {
    this.keysMessage.set(null);
    this.confirmingRevoke.set(k.id);
  }

  protected async revoke(k: SyncKey): Promise<void> {
    if (this.revoking()) return;
    this.revoking.set(true);
    const r = await this.api.revokeKey(k.id);
    this.revoking.set(false);
    this.confirmingRevoke.set(null);
    if (!r.ok) {
      this.keysMessage.set({ ok: false, key: stockErrorKey(r.error) });
      return;
    }
    this.keysMessage.set({ ok: true, key: 'adminStock.keys.revokedMsg', params: { name: k.name } });
    void this.loadKeys();
  }
}
