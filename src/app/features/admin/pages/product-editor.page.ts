import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { LucideArrowDown, LucideArrowLeft, LucideArrowUp, LucideImagePlus, LucideLoaderCircle, LucidePlus, LucideTrash2, LucideX } from '@lucide/angular';
import type { LocalizedText } from '../../../core/config/shop-config.model';
import { LanguageService } from '../../../core/i18n/language.service';
import { LocalizePipe } from '../../../shared/pipes/localize.pipe';
import {
  AdminCatalogService,
  GST_RATES,
  HSN_RE,
  MAX_IMAGES_PER_PRODUCT,
  MAX_VARIANTS,
  PRODUCT_SLUG_RE,
  SKU_RE,
  type AdminCategory,
  type AdminProduct,
  type SaveProductPayload,
} from '../data/admin-catalog';
import { AdminContext } from '../data/admin-context';
import { BARCODE_RE, BILLING_CODE_RE, MAX_RESERVE, baseToKg, formatQty, kgToBase, packsAvailable, parsePackSize, type StockUnit } from '../data/admin-stock';
import { prepareImage, removeShopImages, uploadShopImage } from '../data/media';
import { AdminPageHeader, LocalizedFields, PlanLimitNotice, cleanLocalized, paiseToRupees, rupeesToPaise, slugify } from '../ui/admin-ui';

interface OptionDraft {
  key: number;
  name: string;
  value: string;
}

interface VariantDraft {
  key: number;
  id: string | null;
  sku: string;
  options: OptionDraft[];
  price: string;
  isActive: boolean;
  quantity: string;
  threshold: string;
  barcode: string;
  /** Loose products: grams / ml per pack. */
  packSize: string;
}

interface PhotoDraft {
  key: number;
  url: string | null;
  fileName: string;
  /** The saved alt (keeps its Tamil / Malayalam text); only English is edited here. */
  alt: LocalizedText | null;
  altEn: string;
}

interface UploadError {
  key: number;
  fileName: string;
  text: string;
}

interface VariantErrors {
  sku?: 'invalid' | 'duplicate';
  options?: boolean;
  price?: boolean;
  quantity?: boolean;
  threshold?: boolean;
  barcode?: 'invalid' | 'duplicate';
  packSize?: boolean;
}

interface EditorErrors {
  name?: boolean;
  slug?: boolean;
  price?: boolean;
  compareAt?: 'invalid' | 'notHigher';
  hsn?: boolean;
  billingCode?: boolean;
  looseQty?: boolean;
  looseReserve?: boolean;
  looseLow?: boolean;
  variantCount?: 'none' | 'tooMany';
  variants: Record<number, VariantErrors>;
  any: boolean;
}

const MAX_OPTIONS = 10;
let seq = 0;
const nextKey = () => ++seq;

/** Set just before navigating to a product that was just created, so the new page says "saved". */
let createdFlash: string | null = null;

const blankVariant = (): VariantDraft => ({
  key: nextKey(),
  id: null,
  sku: '',
  options: [],
  price: '',
  isActive: true,
  quantity: '0',
  threshold: '5',
  barcode: '',
  packSize: '',
});

/**
 * /admin/products/new and /admin/products/:id — the product editor. Names / descriptions in
 * three languages, slug, category, price (rupees in the inputs, paise in data), GST, flags,
 * how stock is counted (pieces per variant, or loose: one pool in kg / litres stored as g / ml, with
 * variants as pack sizes), billing code + barcodes for stock sync, variants with stock, and photos (checked + re-encoded in the browser, then uploaded).
 * Saving is one transaction (admin_save_product); photo files no longer used are deleted after it.
 */
@Component({
  selector: 'app-product-editor-page',
  imports: [
    RouterLink,
    TranslatePipe,
    LocalizePipe,
    AdminPageHeader,
    LocalizedFields,
    PlanLimitNotice,
    LucideArrowDown,
    LucideArrowLeft,
    LucideArrowUp,
    LucideImagePlus,
    LucideLoaderCircle,
    LucidePlus,
    LucideTrash2,
    LucideX,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a routerLink="/admin/products" class="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink">
      <svg lucideArrowLeft [size]="16"></svg>{{ 'adminCatalog.editor.backToList' | translate }}
    </a>
    <adm-page-header [title]="(isNew() ? 'adminCatalog.editor.newTitle' : 'adminCatalog.editor.editTitle') | translate" />

    @if (loadState() === 'loading') {
      <div class="grid gap-4" aria-hidden="true">
        <div class="adm-skeleton h-40"></div>
        <div class="adm-skeleton h-32"></div>
      </div>
      <p class="sr-only" role="status">{{ 'admin.common.loading' | translate }}</p>
    } @else if (loadState() === 'notFound') {
      <div class="adm-alert adm-alert-warning">
        <p>{{ 'adminCatalog.editor.notFound' | translate }}</p>
      </div>
    } @else if (loadState() === 'error') {
      <div class="adm-alert adm-alert-danger">
        <p class="flex-1">{{ 'admin.errors.' + loadError() | translate }}</p>
        <button type="button" class="adm-btn adm-btn-sm" (click)="reload()">{{ 'admin.common.retry' | translate }}</button>
      </div>
    } @else if (isNew() && ctx.productsLeft() === 0) {
      <adm-plan-notice kind="products" />
    } @else {
      <form class="grid gap-5" novalidate (submit)="$event.preventDefault(); save()">
        <!-- Details -->
        <section class="adm-card grid gap-4" aria-labelledby="adm-pe-details">
          <h2 id="adm-pe-details" class="font-heading text-lg font-semibold text-ink">{{ 'adminCatalog.editor.details' | translate }}</h2>
          <adm-localized [label]="'adminCatalog.editor.name' | translate" [value]="name()" (valueChange)="setName($event)" [required]="true" [maxLength]="200" [showErrors]="submitted()" />
          <adm-localized [label]="'adminCatalog.editor.description' | translate" [(value)]="description" [multiline]="true" [maxLength]="4000" />
          <div class="grid gap-4 sm:grid-cols-2">
            <div>
              <label class="adm-label" for="adm-pe-slug">{{ 'adminCatalog.editor.slug' | translate }} <span class="text-danger">*</span></label>
              <input id="adm-pe-slug" class="adm-field" maxlength="120" autocapitalize="off" spellcheck="false" [value]="slug()"
                     [attr.aria-invalid]="submitted() && !!errors().slug" aria-describedby="adm-pe-slug-hint" (input)="setSlug($any($event.target).value)" />
              <p id="adm-pe-slug-hint" class="adm-hint">{{ 'adminCatalog.common.slugHint' | translate }}</p>
              @if (submitted() && errors().slug) {
                <p class="adm-error">{{ 'adminCatalog.common.slugInvalid' | translate }}</p>
              }
            </div>
            <div>
              <label class="adm-label" for="adm-pe-cat">{{ 'adminCatalog.editor.category' | translate }}</label>
              <select id="adm-pe-cat" class="adm-field" (change)="categoryId.set($any($event.target).value || null)">
                <option value="" [selected]="!categoryId()">{{ 'adminCatalog.editor.noCategory' | translate }}</option>
                @for (c of categories(); track c.id) {
                  <option [value]="c.id" [selected]="categoryId() === c.id">{{ c.name | localize }}</option>
                }
              </select>
            </div>
          </div>
        </section>

        <!-- Price and tax -->
        <section class="adm-card grid gap-4" aria-labelledby="adm-pe-price">
          <div>
            <h2 id="adm-pe-price" class="font-heading text-lg font-semibold text-ink">{{ 'adminCatalog.editor.pricing' | translate }}</h2>
            <p class="adm-hint">{{ 'adminCatalog.editor.pricesIncludeGst' | translate }}</p>
          </div>
          <div class="grid gap-4 sm:grid-cols-2">
            <div>
              <label class="adm-label" for="adm-pe-pr">{{ 'adminCatalog.editor.price' | translate }} <span class="text-danger">*</span></label>
              <input id="adm-pe-pr" class="adm-field" inputmode="decimal" maxlength="12" [value]="price()" [attr.aria-invalid]="submitted() && !!errors().price"
                     aria-describedby="adm-pe-pr-hint" (input)="price.set($any($event.target).value)" />
              <p id="adm-pe-pr-hint" class="adm-hint">{{ 'adminCatalog.editor.priceHint' | translate }}</p>
              @if (submitted() && errors().price) {
                <p class="adm-error">{{ 'adminCatalog.editor.priceInvalid' | translate }}</p>
              }
            </div>
            <div>
              <label class="adm-label" for="adm-pe-cmp">{{ 'adminCatalog.editor.compareAt' | translate }}</label>
              <input id="adm-pe-cmp" class="adm-field" inputmode="decimal" maxlength="12" [value]="compareAt()" [attr.aria-invalid]="submitted() && !!errors().compareAt"
                     aria-describedby="adm-pe-cmp-hint" (input)="compareAt.set($any($event.target).value)" />
              <p id="adm-pe-cmp-hint" class="adm-hint">{{ 'adminCatalog.editor.compareAtHint' | translate }}</p>
              @if (submitted() && errors().compareAt === 'invalid') {
                <p class="adm-error">{{ 'adminCatalog.editor.priceInvalid' | translate }}</p>
              } @else if (submitted() && errors().compareAt === 'notHigher') {
                <p class="adm-error">{{ 'adminCatalog.editor.compareAtNotHigher' | translate }}</p>
              }
            </div>
            <div>
              <label class="adm-label" for="adm-pe-hsn">{{ 'adminCatalog.editor.hsn' | translate }}</label>
              <input id="adm-pe-hsn" class="adm-field" inputmode="numeric" maxlength="8" [value]="hsn()" [attr.aria-invalid]="submitted() && !!errors().hsn"
                     aria-describedby="adm-pe-hsn-hint" (input)="hsn.set($any($event.target).value)" />
              <p id="adm-pe-hsn-hint" class="adm-hint">{{ 'adminCatalog.editor.hsnHint' | translate }}</p>
              @if (submitted() && errors().hsn) {
                <p class="adm-error">{{ 'adminCatalog.editor.hsnInvalid' | translate }}</p>
              }
            </div>
            <div>
              <label class="adm-label" for="adm-pe-gst">{{ 'adminCatalog.editor.gstRate' | translate }}</label>
              <select id="adm-pe-gst" class="adm-field" aria-describedby="adm-pe-gst-hint" (change)="gstRate.set(+$any($event.target).value)">
                @for (r of gstRates; track r) {
                  <option [value]="r" [selected]="gstRate() === r">
                    {{ (r === 0 ? 'adminCatalog.editor.gstZero' : 'adminCatalog.editor.gstOption') | translate: { rate: r } }}
                  </option>
                }
              </select>
              <p id="adm-pe-gst-hint" class="adm-hint">{{ 'adminCatalog.editor.gstHint' | translate }}</p>
            </div>
          </div>
        </section>

        <!-- Photos -->
        <section class="adm-card grid gap-4" aria-labelledby="adm-pe-photos">
          <div class="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="adm-pe-photos" class="font-heading text-lg font-semibold text-ink">{{ 'adminCatalog.editor.photos' | translate }}</h2>
              <p class="adm-hint">{{ 'adminCatalog.editor.photosHint' | translate: { max: maxPerProduct } }}</p>
            </div>
            <div>
              <input #fileInput id="adm-pe-file" type="file" class="sr-only" multiple accept="image/jpeg,image/png,image/webp,image/avif"
                     [disabled]="photosFull()" (change)="onFiles($any($event.target))" />
              <button type="button" class="adm-btn" [disabled]="photosFull()" (click)="fileInput.click()" [attr.aria-describedby]="photosFull() ? 'adm-pe-photo-full' : null">
                <svg lucideImagePlus [size]="16"></svg>{{ 'adminCatalog.editor.addPhotos' | translate }}
              </button>
            </div>
          </div>

          <div id="adm-pe-photo-full">
            @if (photosFull()) {
              @if (planBlocksPhotos()) {
                <adm-plan-notice kind="photos" />
                <p class="adm-hint">{{ 'adminCatalog.editor.photoPlanFull' | translate }}</p>
              } @else {
                <p class="adm-hint">{{ 'adminCatalog.editor.photoProductFull' | translate: { max: maxPerProduct } }}</p>
              }
            } @else {
              <adm-plan-notice kind="photos" [onlyWhenFull]="true" />
            }
          </div>

          <div role="status" aria-live="polite" class="grid gap-2 empty:hidden">
            @if (uploading() > 0) {
              <p class="flex items-center gap-2 text-sm text-muted">
                <svg lucideLoaderCircle [size]="16" class="animate-spin"></svg>{{ 'adminCatalog.editor.uploading' | translate: { count: uploading() } }}
              </p>
            }
            @for (e of uploadErrors(); track e.key) {
              <div class="adm-alert adm-alert-danger">
                <p class="min-w-0 flex-1 break-words"><span class="font-semibold">{{ e.fileName }}</span> — {{ e.text }}</p>
                <button type="button" class="adm-btn adm-btn-sm" (click)="dismissUploadError(e.key)" [attr.aria-label]="'admin.common.close' | translate">
                  <svg lucideX [size]="14"></svg>
                </button>
              </div>
            }
          </div>

          @if (photos().length) {
            <ol class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              @for (ph of photos(); track ph.key; let i = $index, first = $first, last = $last) {
                <li class="flex gap-3 rounded-card border border-line bg-canvas p-3">
                  <div class="relative size-20 shrink-0 overflow-hidden rounded-btn border border-line bg-surface">
                    @if (ph.url) {
                      <img [src]="ph.url" alt="" width="80" height="80" class="size-full object-cover" />
                    } @else {
                      <span class="grid size-full place-items-center text-muted"><svg lucideLoaderCircle [size]="20" class="animate-spin"></svg></span>
                    }
                  </div>
                  <div class="min-w-0 flex-1">
                    <p class="truncate text-xs font-semibold text-ink">
                      {{ first ? ('adminCatalog.editor.mainPhoto' | translate) : ('adminCatalog.editor.photoN' | translate: { n: i + 1 }) }}
                    </p>
                    @if (ph.url) {
                      <label class="mt-1 block">
                        <span class="sr-only">{{ 'adminCatalog.editor.altLabelN' | translate: { n: i + 1 } }}</span>
                        <input class="adm-field" maxlength="200" [placeholder]="'adminCatalog.editor.altPlaceholder' | translate" [value]="ph.altEn"
                               (input)="setAlt(ph.key, $any($event.target).value)" />
                      </label>
                      <div class="mt-2 flex flex-wrap gap-1">
                        <button type="button" class="adm-btn adm-btn-sm" [disabled]="first" (click)="movePhoto(i, -1)" [attr.aria-label]="'adminCatalog.editor.moveUpN' | translate: { n: i + 1 }">
                          <svg lucideArrowUp [size]="14"></svg>
                        </button>
                        <button type="button" class="adm-btn adm-btn-sm" [disabled]="last" (click)="movePhoto(i, 1)" [attr.aria-label]="'adminCatalog.editor.moveDownN' | translate: { n: i + 1 }">
                          <svg lucideArrowDown [size]="14"></svg>
                        </button>
                        <button type="button" class="adm-btn adm-btn-sm adm-btn-danger" (click)="removePhoto(ph.key)" [attr.aria-label]="'adminCatalog.editor.removePhotoN' | translate: { n: i + 1 }">
                          <svg lucideTrash2 [size]="14"></svg>
                        </button>
                      </div>
                    } @else {
                      <p class="mt-1 truncate text-xs text-muted">{{ ph.fileName }}</p>
                    }
                  </div>
                </li>
              }
            </ol>
          } @else {
            <p class="rounded-card border border-dashed border-line px-4 py-6 text-center text-sm text-muted">{{ 'adminCatalog.editor.noPhotos' | translate }}</p>
          }
        </section>

        <!-- Variants and stock -->
        <section class="adm-card grid gap-4" aria-labelledby="adm-pe-variants">
          <div class="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="adm-pe-variants" class="font-heading text-lg font-semibold text-ink">{{ 'adminCatalog.editor.variants' | translate }}</h2>
              <p class="adm-hint">{{ 'adminCatalog.editor.variantsHint' | translate }}</p>
            </div>
            <button type="button" class="adm-btn" [disabled]="variants().length >= maxVariants" (click)="addVariant()"
                    [attr.aria-describedby]="variants().length >= maxVariants ? 'adm-pe-var-max' : null">
              <svg lucidePlus [size]="16"></svg>{{ 'adminCatalog.editor.addVariant' | translate }}
            </button>
          </div>
          @if (variants().length >= maxVariants) {
            <p id="adm-pe-var-max" class="adm-hint">{{ 'adminCatalog.editor.variantsMax' | translate: { max: maxVariants } }}</p>
          }

          <!-- How stock is counted -->
          <div class="grid gap-4 rounded-card border border-line bg-canvas p-3 sm:grid-cols-2 sm:p-4">
            <div>
              <label class="adm-label" for="adm-pe-unit">{{ 'adminCatalog.editor.stockUnit' | translate }}</label>
              <select id="adm-pe-unit" class="adm-field" aria-describedby="adm-pe-unit-hint" (change)="setStockUnit($any($event.target).value)">
                <option value="piece" [selected]="stockUnit() === 'piece'">{{ 'adminCatalog.editor.stockUnitPiece' | translate }}</option>
                <option value="g" [selected]="stockUnit() === 'g'">{{ 'adminCatalog.editor.stockUnitG' | translate }}</option>
                <option value="ml" [selected]="stockUnit() === 'ml'">{{ 'adminCatalog.editor.stockUnitMl' | translate }}</option>
              </select>
              <p id="adm-pe-unit-hint" class="adm-hint">
                {{ (isLoose() ? 'adminCatalog.editor.stockUnitLooseHint' : 'adminCatalog.editor.stockUnitPieceHint') | translate }}
              </p>
            </div>
            <div>
              <label class="adm-label" for="adm-pe-bcode">{{ 'adminCatalog.editor.billingCode' | translate }}</label>
              <input id="adm-pe-bcode" class="adm-field" maxlength="64" autocapitalize="off" spellcheck="false" [value]="billingCode()"
                     [attr.aria-invalid]="submitted() && !!errors().billingCode" aria-describedby="adm-pe-bcode-hint" (input)="billingCode.set($any($event.target).value)" />
              <p id="adm-pe-bcode-hint" class="adm-hint">{{ 'adminCatalog.editor.billingCodeHint' | translate }}</p>
              @if (submitted() && errors().billingCode) {
                <p class="adm-error">{{ 'adminCatalog.editor.billingCodeInvalid' | translate }}</p>
              }
            </div>
            @if (isLoose()) {
              <div class="grid gap-4 sm:col-span-2 sm:grid-cols-3">
                <div>
                  <label class="adm-label" for="adm-pe-lqty">{{ 'adminCatalog.editor.looseQty' | translate: { unit: (bigUnitKey() | translate) } }}</label>
                  <input id="adm-pe-lqty" class="adm-field" inputmode="decimal" maxlength="16" [value]="looseQty()" [attr.aria-invalid]="submitted() && !!errors().looseQty"
                         aria-describedby="adm-pe-lqty-hint" (input)="looseQty.set($any($event.target).value)" />
                  <p id="adm-pe-lqty-hint" class="adm-hint">{{ 'adminCatalog.editor.looseQtyHint' | translate }}</p>
                  @if (submitted() && errors().looseQty) {
                    <p class="adm-error">{{ 'adminCatalog.editor.looseInvalid' | translate }}</p>
                  }
                </div>
                <div>
                  <label class="adm-label" for="adm-pe-lres">{{ 'adminCatalog.editor.looseReserve' | translate: { unit: (bigUnitKey() | translate) } }}</label>
                  <input id="adm-pe-lres" class="adm-field" inputmode="decimal" maxlength="12" [value]="looseReserve()" [attr.aria-invalid]="submitted() && !!errors().looseReserve"
                         aria-describedby="adm-pe-lres-hint" (input)="looseReserve.set($any($event.target).value)" />
                  <p id="adm-pe-lres-hint" class="adm-hint">{{ 'adminCatalog.editor.looseReserveHint' | translate }}</p>
                  @if (submitted() && errors().looseReserve) {
                    <p class="adm-error">{{ 'adminCatalog.editor.looseInvalid' | translate }}</p>
                  }
                </div>
                <div>
                  <label class="adm-label" for="adm-pe-llow">{{ 'adminCatalog.editor.looseLow' | translate: { unit: (bigUnitKey() | translate) } }}</label>
                  <input id="adm-pe-llow" class="adm-field" inputmode="decimal" maxlength="12" [value]="looseLow()" [attr.aria-invalid]="submitted() && !!errors().looseLow"
                         aria-describedby="adm-pe-llow-hint" (input)="looseLow.set($any($event.target).value)" />
                  <p id="adm-pe-llow-hint" class="adm-hint">{{ 'adminCatalog.editor.looseLowHint' | translate }}</p>
                  @if (submitted() && errors().looseLow) {
                    <p class="adm-error">{{ 'adminCatalog.editor.looseInvalid' | translate }}</p>
                  }
                </div>
              </div>
            }
          </div>
          @if (submitted() && errors().variantCount === 'none') {
            <p class="adm-error">{{ 'adminCatalog.errors.NO_VARIANTS' | translate }}</p>
          }

          @for (v of variants(); track v.key; let i = $index) {
            <fieldset class="grid gap-3 rounded-card border border-line p-3 sm:p-4">
              <legend class="px-1 text-sm font-semibold text-ink">{{ 'adminCatalog.editor.variantN' | translate: { n: i + 1 } }}</legend>
              <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label class="adm-label" [for]="'adm-v' + v.key + '-sku'">{{ 'adminCatalog.editor.sku' | translate }} <span class="text-danger">*</span></label>
                  <input class="adm-field" [id]="'adm-v' + v.key + '-sku'" maxlength="64" autocapitalize="off" spellcheck="false" [value]="v.sku"
                         [attr.aria-invalid]="submitted() && !!vErr(v.key).sku" (input)="patchVariant(v.key, { sku: $any($event.target).value.trim() })" />
                  @if (submitted() && vErr(v.key).sku === 'invalid') {
                    <p class="adm-error">{{ 'adminCatalog.editor.skuInvalid' | translate }}</p>
                  } @else if (submitted() && vErr(v.key).sku === 'duplicate') {
                    <p class="adm-error">{{ 'adminCatalog.editor.skuDuplicate' | translate }}</p>
                  }
                </div>
                <div>
                  <label class="adm-label" [for]="'adm-v' + v.key + '-bar'">{{ 'adminCatalog.editor.barcode' | translate }}</label>
                  <input class="adm-field" [id]="'adm-v' + v.key + '-bar'" maxlength="64" autocapitalize="off" spellcheck="false" [value]="v.barcode"
                         [attr.aria-invalid]="submitted() && !!vErr(v.key).barcode" [attr.aria-describedby]="'adm-v' + v.key + '-bar-hint'"
                         (input)="patchVariant(v.key, { barcode: $any($event.target).value.trim() })" />
                  <p class="adm-hint" [id]="'adm-v' + v.key + '-bar-hint'">{{ 'adminCatalog.editor.barcodeHint' | translate }}</p>
                  @if (submitted() && vErr(v.key).barcode === 'invalid') {
                    <p class="adm-error">{{ 'adminCatalog.editor.barcodeInvalid' | translate }}</p>
                  } @else if (submitted() && vErr(v.key).barcode === 'duplicate') {
                    <p class="adm-error">{{ 'adminCatalog.editor.barcodeDuplicate' | translate }}</p>
                  }
                </div>
                <div>
                  <label class="adm-label" [for]="'adm-v' + v.key + '-price'">{{ 'adminCatalog.editor.variantPrice' | translate }}</label>
                  <input class="adm-field" [id]="'adm-v' + v.key + '-price'" inputmode="decimal" maxlength="12" [value]="v.price" [placeholder]="price()"
                         [attr.aria-invalid]="submitted() && !!vErr(v.key).price" [attr.aria-describedby]="'adm-v' + v.key + '-price-hint'"
                         (input)="patchVariant(v.key, { price: $any($event.target).value })" />
                  <p class="adm-hint" [id]="'adm-v' + v.key + '-price-hint'">{{ 'adminCatalog.editor.variantPriceHint' | translate }}</p>
                  @if (submitted() && vErr(v.key).price) {
                    <p class="adm-error">{{ 'adminCatalog.editor.priceInvalid' | translate }}</p>
                  }
                </div>
                @if (isLoose()) {
                  <div>
                    <label class="adm-label" [for]="'adm-v' + v.key + '-pack'">
                      {{ 'adminCatalog.editor.packSize' | translate: { unit: (smallUnitKey() | translate) } }} <span class="text-danger">*</span>
                    </label>
                    <input class="adm-field" type="number" min="1" max="1000000" step="1" inputmode="numeric" [id]="'adm-v' + v.key + '-pack'" [value]="v.packSize"
                           [attr.aria-invalid]="submitted() && !!vErr(v.key).packSize" [attr.aria-describedby]="'adm-v' + v.key + '-pack-hint'"
                           (input)="patchVariant(v.key, { packSize: $any($event.target).value })" />
                    <p class="adm-hint" [id]="'adm-v' + v.key + '-pack-hint'" aria-live="polite">
                      @if (packsFor(v); as n) {
                        {{ 'adminCatalog.editor.packsAvailable' | translate: { count: n.text } }}
                      } @else {
                        {{ 'adminCatalog.editor.packSizeHint' | translate }}
                      }
                    </p>
                    @if (submitted() && vErr(v.key).packSize) {
                      <p class="adm-error">{{ 'adminCatalog.editor.packSizeInvalid' | translate }}</p>
                    }
                  </div>
                } @else {
                  <div>
                    <label class="adm-label" [for]="'adm-v' + v.key + '-qty'">{{ 'adminCatalog.editor.quantity' | translate }}</label>
                    <input class="adm-field" type="number" min="0" step="1" inputmode="numeric" [id]="'adm-v' + v.key + '-qty'" [value]="v.quantity"
                           [attr.aria-invalid]="submitted() && !!vErr(v.key).quantity" (input)="patchVariant(v.key, { quantity: $any($event.target).value })" />
                    @if (submitted() && vErr(v.key).quantity) {
                      <p class="adm-error">{{ 'adminCatalog.editor.wholeNumber' | translate }}</p>
                    }
                  </div>
                  <div>
                    <label class="adm-label" [for]="'adm-v' + v.key + '-low'">{{ 'adminCatalog.editor.lowStock' | translate }}</label>
                    <input class="adm-field" type="number" min="0" step="1" inputmode="numeric" [id]="'adm-v' + v.key + '-low'" [value]="v.threshold"
                           [attr.aria-invalid]="submitted() && !!vErr(v.key).threshold" [attr.aria-describedby]="'adm-v' + v.key + '-low-hint'"
                           (input)="patchVariant(v.key, { threshold: $any($event.target).value })" />
                    <p class="adm-hint" [id]="'adm-v' + v.key + '-low-hint'">{{ 'adminCatalog.editor.lowStockHint' | translate }}</p>
                    @if (submitted() && vErr(v.key).threshold) {
                      <p class="adm-error">{{ 'adminCatalog.editor.wholeNumber' | translate }}</p>
                    }
                  </div>
                }
              </div>

              <div>
                <p class="adm-label">{{ 'adminCatalog.editor.options' | translate }}</p>
                <p class="adm-hint mb-2 mt-0">
                  {{ (stockUnit() === 'g' ? 'adminCatalog.editor.optionsHintG' : stockUnit() === 'ml' ? 'adminCatalog.editor.optionsHintMl' : 'adminCatalog.editor.optionsHint') | translate }}
                </p>
                <div class="grid gap-2">
                  @for (o of v.options; track o.key; let j = $index) {
                    <div class="flex flex-wrap items-center gap-2">
                      <label class="min-w-28 flex-1">
                        <span class="sr-only">{{ 'adminCatalog.editor.optionNameN' | translate: { n: j + 1 } }}</span>
                        <input class="adm-field" maxlength="40" [placeholder]="'adminCatalog.editor.optionNamePlaceholder' | translate" [value]="o.name"
                               [attr.aria-invalid]="submitted() && !!vErr(v.key).options" (input)="patchOption(v.key, o.key, { name: $any($event.target).value })" />
                      </label>
                      <label class="min-w-28 flex-1">
                        <span class="sr-only">{{ 'adminCatalog.editor.optionValueN' | translate: { n: j + 1 } }}</span>
                        <input class="adm-field" maxlength="40" [placeholder]="'adminCatalog.editor.optionValuePlaceholder' | translate" [value]="o.value"
                               [attr.aria-invalid]="submitted() && !!vErr(v.key).options" (input)="patchOption(v.key, o.key, { value: $any($event.target).value })" />
                      </label>
                      <button type="button" class="adm-btn adm-btn-sm" (click)="removeOption(v.key, o.key)" [attr.aria-label]="'adminCatalog.editor.removeOptionN' | translate: { n: j + 1 }">
                        <svg lucideX [size]="14"></svg>
                      </button>
                    </div>
                  }
                </div>
                @if (submitted() && vErr(v.key).options) {
                  <p class="adm-error">{{ 'adminCatalog.editor.optionsInvalid' | translate }}</p>
                }
                <button type="button" class="adm-btn adm-btn-sm mt-2" [disabled]="v.options.length >= maxOptions" (click)="addOption(v.key)">
                  <svg lucidePlus [size]="14"></svg>{{ 'adminCatalog.editor.addOption' | translate }}
                </button>
              </div>

              <div class="flex flex-wrap items-center justify-between gap-2">
                <label class="adm-check">
                  <input type="checkbox" [checked]="v.isActive" (change)="patchVariant(v.key, { isActive: $any($event.target).checked })" />
                  {{ 'adminCatalog.editor.variantActive' | translate }}
                </label>
                <button type="button" class="adm-btn adm-btn-sm adm-btn-danger" [disabled]="variants().length <= 1" (click)="removeVariant(v.key)"
                        [attr.aria-label]="'adminCatalog.editor.removeVariantN' | translate: { n: i + 1 }" [title]="variants().length <= 1 ? ('adminCatalog.editor.lastVariant' | translate) : ''">
                  <svg lucideTrash2 [size]="14"></svg>{{ 'adminCatalog.editor.removeVariant' | translate }}
                </button>
              </div>
              @if (variants().length <= 1) {
                <p class="adm-hint mt-0">{{ 'adminCatalog.editor.lastVariant' | translate }}</p>
              }
            </fieldset>
          }
        </section>

        <!-- Visibility -->
        <section class="adm-card grid gap-2" aria-labelledby="adm-pe-flags">
          <h2 id="adm-pe-flags" class="font-heading text-lg font-semibold text-ink">{{ 'adminCatalog.editor.visibility' | translate }}</h2>
          <div class="grid gap-1 sm:grid-cols-2">
            <label class="adm-check"><input type="checkbox" [checked]="isActive()" (change)="isActive.set($any($event.target).checked)" />{{ 'adminCatalog.editor.isActive' | translate }}</label>
            <label class="adm-check"><input type="checkbox" [checked]="isFeatured()" (change)="isFeatured.set($any($event.target).checked)" />{{ 'adminCatalog.editor.isFeatured' | translate }}</label>
            <label class="adm-check"><input type="checkbox" [checked]="isNewFlag()" (change)="isNewFlag.set($any($event.target).checked)" />{{ 'adminCatalog.editor.isNew' | translate }}</label>
            <label class="adm-check"><input type="checkbox" [checked]="isOnSale()" (change)="isOnSale.set($any($event.target).checked)" />{{ 'adminCatalog.editor.isOnSale' | translate }}</label>
          </div>
        </section>

        <div role="status" aria-live="polite" class="empty:hidden">
          @if (message(); as m) {
            <div class="adm-alert" [class.adm-alert-success]="m.ok" [class.adm-alert-danger]="!m.ok">{{ m.text }}</div>
          }
        </div>

        <div class="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center gap-2 border-t border-line bg-canvas px-1 py-3">
          <button type="submit" class="adm-btn adm-btn-primary" [disabled]="saving() || uploading() > 0" [attr.aria-describedby]="uploading() > 0 ? 'adm-pe-wait' : null">
            @if (saving()) {
              <svg lucideLoaderCircle [size]="16" class="animate-spin"></svg>{{ 'admin.common.saving' | translate }}
            } @else {
              {{ 'admin.common.save' | translate }}
            }
          </button>
          <button type="button" class="adm-btn" [disabled]="saving()" (click)="cancel()">{{ 'admin.common.cancel' | translate }}</button>
          @if (uploading() > 0) {
            <span id="adm-pe-wait" class="text-xs text-muted">{{ 'adminCatalog.editor.waitForUploads' | translate }}</span>
          }
        </div>
      </form>
    }
  `,
})
export class AdminProductEditorPage {
  /** Route param (absent on /admin/products/new). */
  readonly id = input<string>();

  protected readonly ctx = inject(AdminContext);
  private readonly catalog = inject(AdminCatalogService);
  private readonly translate = inject(TranslateService);
  private readonly router = inject(Router);
  private readonly lang = inject(LanguageService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly gstRates = GST_RATES;
  protected readonly maxPerProduct = MAX_IMAGES_PER_PRODUCT;
  protected readonly maxVariants = MAX_VARIANTS;
  protected readonly maxOptions = MAX_OPTIONS;

  protected readonly isNew = computed(() => !this.id() || this.id() === 'new');
  protected readonly loadState = signal<'loading' | 'ready' | 'notFound' | 'error'>('loading');
  protected readonly loadError = signal('UNKNOWN');
  protected readonly categories = signal<AdminCategory[]>([]);

  // form
  protected readonly name = signal<LocalizedText | null>(null);
  protected readonly description = signal<LocalizedText | null>(null);
  protected readonly slug = signal('');
  private slugTouched = false;
  protected readonly categoryId = signal<string | null>(null);
  protected readonly price = signal('');
  protected readonly compareAt = signal('');
  protected readonly hsn = signal('');
  protected readonly gstRate = signal(0);
  protected readonly isActive = signal(true);
  protected readonly isFeatured = signal(false);
  protected readonly isNewFlag = signal(false);
  protected readonly isOnSale = signal(false);
  protected readonly stockUnit = signal<StockUnit>('piece');
  protected readonly billingCode = signal('');
  /** Loose pool in kg / litres as typed (stored as g / ml). */
  protected readonly looseQty = signal('0');
  protected readonly looseReserve = signal('0');
  protected readonly looseLow = signal('1');
  protected readonly variants = signal<VariantDraft[]>([blankVariant()]);
  protected readonly photos = signal<PhotoDraft[]>([]);

  protected readonly uploading = signal(0);
  protected readonly uploadErrors = signal<UploadError[]>([]);
  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  protected readonly message = signal<{ ok: boolean; text: string } | null>(null);

  /** Photo URLs of the product as saved in the database. */
  private readonly savedUrls = signal<string[]>([]);
  /** Files uploaded in this visit that are not saved yet (deleted if the editor is left). */
  private readonly sessionUploads = new Set<string>();
  private destroyed = false;

  /** Photos this product may have: the plan's remaining photos plus its own saved ones (max 20). */
  private readonly photoAllowance = computed(() => {
    const p = this.ctx.plan();
    return p ? p.maxPhotos - (p.photos - this.savedUrls().length) : Number.POSITIVE_INFINITY;
  });
  protected readonly planBlocksPhotos = computed(() => this.photos().length >= this.photoAllowance());
  protected readonly photosFull = computed(() => this.photos().length >= Math.min(MAX_IMAGES_PER_PRODUCT, this.photoAllowance()));

  protected readonly isLoose = computed(() => this.stockUnit() !== 'piece');
  protected readonly bigUnitKey = computed(() => (this.stockUnit() === 'ml' ? 'adminCatalog.unitNames.l' : 'adminCatalog.unitNames.kg'));
  protected readonly smallUnitKey = computed(() => (this.stockUnit() === 'ml' ? 'adminCatalog.unitNames.ml' : 'adminCatalog.unitNames.g'));
  private readonly poolBase = computed(() => kgToBase(this.looseQty()));
  private readonly reserveBase = computed(() => kgToBase(this.looseReserve(), MAX_RESERVE));

  protected readonly errors = computed<EditorErrors>(() => {
    const e: EditorErrors = { variants: {}, any: false };
    if (!cleanLocalized(this.name())) e.name = true;
    if (!PRODUCT_SLUG_RE.test(this.slug())) e.slug = true;
    const price = rupeesToPaise(this.price());
    if (price === null) e.price = true;
    if (this.compareAt().trim()) {
      const cmp = rupeesToPaise(this.compareAt());
      if (cmp === null) e.compareAt = 'invalid';
      else if (price !== null && cmp <= price) e.compareAt = 'notHigher';
    }
    if (this.hsn().trim() && !HSN_RE.test(this.hsn().trim())) e.hsn = true;
    if (this.billingCode().trim() && !BILLING_CODE_RE.test(this.billingCode().trim())) e.billingCode = true;
    const loose = this.isLoose();
    if (loose) {
      if (this.poolBase() === null) e.looseQty = true;
      if (this.reserveBase() === null) e.looseReserve = true;
      if (kgToBase(this.looseLow(), MAX_RESERVE) === null) e.looseLow = true;
    }
    const vs = this.variants();
    if (!vs.length) e.variantCount = 'none';
    else if (vs.length > MAX_VARIANTS) e.variantCount = 'tooMany';
    const skuCount = new Map<string, number>();
    const barcodeCount = new Map<string, number>();
    for (const v of vs) {
      skuCount.set(v.sku.toLowerCase(), (skuCount.get(v.sku.toLowerCase()) ?? 0) + 1);
      const b = v.barcode.trim().toLowerCase();
      if (b) barcodeCount.set(b, (barcodeCount.get(b) ?? 0) + 1);
    }
    for (const v of vs) {
      const ve: VariantErrors = {};
      if (!SKU_RE.test(v.sku)) ve.sku = 'invalid';
      else if ((skuCount.get(v.sku.toLowerCase()) ?? 0) > 1) ve.sku = 'duplicate';
      if (v.price.trim() && rupeesToPaise(v.price) === null) ve.price = true;
      const barcode = v.barcode.trim();
      if (barcode && !BARCODE_RE.test(barcode)) ve.barcode = 'invalid';
      else if (barcode && (barcodeCount.get(barcode.toLowerCase()) ?? 0) > 1) ve.barcode = 'duplicate';
      if (loose) {
        if (parsePackSize(v.packSize) === null) ve.packSize = true;
      } else {
        if (!/^\d{1,7}$/.test(v.quantity.trim())) ve.quantity = true;
        if (!/^\d{1,6}$/.test(v.threshold.trim())) ve.threshold = true;
      }
      const names = new Set<string>();
      for (const o of v.options) {
        const n = o.name.trim().toLowerCase();
        const val = o.value.trim();
        if (!n && !val) continue; // an empty row is ignored
        if (!n || !val || names.has(n)) ve.options = true;
        names.add(n);
      }
      if (Object.keys(ve).length) e.variants[v.key] = ve;
    }
    e.any = !!(
      e.name ||
      e.slug ||
      e.price ||
      e.compareAt ||
      e.hsn ||
      e.billingCode ||
      e.looseQty ||
      e.looseReserve ||
      e.looseLow ||
      e.variantCount ||
      Object.keys(e.variants).length
    );
    return e;
  });

  constructor() {
    effect(() => {
      const id = this.id();
      if (this.isBrowser) untracked(() => void this.load(id && id !== 'new' ? id : null));
    });
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      void this.discardSessionUploads();
    });
  }

  protected reload(): void {
    const id = this.id();
    void this.load(id && id !== 'new' ? id : null);
  }

  private async load(id: string | null): Promise<void> {
    this.loadState.set('loading');
    this.submitted.set(false);
    const flash = createdFlash !== null && createdFlash === id;
    createdFlash = null;
    this.message.set(flash ? { ok: true, text: this.translate.instant('adminCatalog.editor.saved') } : null);
    const [cats, product] = await Promise.all([this.catalog.categories(), id ? this.catalog.product(id) : Promise.resolve(null)]);
    if (cats.ok) this.categories.set(cats.data);
    if (product) {
      if (!product.ok) {
        this.loadError.set(product.error);
        this.loadState.set('error');
        return;
      }
      if (!product.data) {
        this.loadState.set('notFound');
        return;
      }
      this.fill(product.data);
    } else {
      this.fill(null);
    }
    this.loadState.set('ready');
  }

  private fill(p: AdminProduct | null): void {
    this.name.set(p?.name ?? null);
    this.description.set(p?.description ?? null);
    this.slug.set(p?.slug ?? '');
    this.slugTouched = !!p;
    this.categoryId.set(p?.categoryId ?? null);
    this.price.set(p ? paiseToRupees(p.price) : '');
    this.compareAt.set(p ? paiseToRupees(p.compareAtPrice) : '');
    this.hsn.set(p?.hsnCode ?? '');
    this.gstRate.set(p?.gstRate ?? 0);
    this.isActive.set(p?.isActive ?? true);
    this.isFeatured.set(p?.isFeatured ?? false);
    this.isNewFlag.set(p?.isNew ?? false);
    this.isOnSale.set(p?.isOnSale ?? false);
    this.stockUnit.set(p?.stockUnit ?? 'piece');
    this.billingCode.set(p?.billingCode ?? '');
    this.looseQty.set(p?.loose ? baseToKg(p.loose.quantity) : '0');
    this.looseReserve.set(p?.loose ? baseToKg(p.loose.reserve) : '0');
    this.looseLow.set(p?.loose ? baseToKg(p.loose.lowStockThreshold) : '1');
    const vs = (p?.variants ?? []).map(
      (v): VariantDraft => ({
        key: nextKey(),
        id: v.id,
        sku: v.sku,
        options: Object.entries(v.options).map(([name, value]) => ({ key: nextKey(), name, value: String(value) })),
        price: paiseToRupees(v.price),
        isActive: v.isActive,
        quantity: String(v.quantity),
        threshold: String(v.lowStockThreshold),
        barcode: v.barcode ?? '',
        packSize: v.packSize ? String(v.packSize) : '',
      }),
    );
    this.variants.set(vs.length ? vs : [blankVariant()]);
    this.photos.set((p?.images ?? []).map((i) => ({ key: nextKey(), url: i.url, fileName: '', alt: i.alt, altEn: i.alt?.en ?? '' })));
    this.savedUrls.set((p?.images ?? []).map((i) => i.url));
  }

  // ── details ───────────────────────────────────────────────────────────────
  protected setName(v: LocalizedText | null): void {
    this.name.set(v);
    if (!this.slugTouched) this.slug.set(slugify(v?.en ?? '', 120));
  }

  protected setSlug(v: string): void {
    this.slugTouched = true;
    this.slug.set(v.trim().toLowerCase());
  }

  // ── stock ─────────────────────────────────────────────────────────────────
  protected setStockUnit(v: string): void {
    this.stockUnit.set(v === 'g' || v === 'ml' ? v : 'piece');
  }

  /** "N packs available online" for a loose pack, from the stock typed above. */
  protected packsFor(v: VariantDraft): { text: string } | null {
    const n = packsAvailable(this.poolBase(), this.reserveBase(), parsePackSize(v.packSize));
    return n === null ? null : { text: formatQty(n, this.lang.current()) };
  }

  // ── variants ──────────────────────────────────────────────────────────────
  protected vErr(key: number): VariantErrors {
    return this.errors().variants[key] ?? {};
  }

  protected addVariant(): void {
    if (this.variants().length >= MAX_VARIANTS) return;
    const last = this.variants().at(-1);
    // Copy the option names of the last variant so sizes/colours are quick to fill in.
    const v = blankVariant();
    v.options = (last?.options ?? []).filter((o) => o.name.trim()).map((o) => ({ key: nextKey(), name: o.name, value: '' }));
    if (last) v.threshold = last.threshold;
    this.variants.update((list) => [...list, v]);
  }

  protected removeVariant(key: number): void {
    if (this.variants().length <= 1) return;
    this.variants.update((list) => list.filter((v) => v.key !== key));
  }

  protected patchVariant(key: number, patch: Partial<VariantDraft>): void {
    this.variants.update((list) => list.map((v) => (v.key === key ? { ...v, ...patch } : v)));
  }

  protected addOption(vkey: number): void {
    this.variants.update((list) =>
      list.map((v) => (v.key === vkey && v.options.length < MAX_OPTIONS ? { ...v, options: [...v.options, { key: nextKey(), name: '', value: '' }] } : v)),
    );
  }

  protected patchOption(vkey: number, okey: number, patch: Partial<OptionDraft>): void {
    this.variants.update((list) =>
      list.map((v) => (v.key === vkey ? { ...v, options: v.options.map((o) => (o.key === okey ? { ...o, ...patch } : o)) } : v)),
    );
  }

  protected removeOption(vkey: number, okey: number): void {
    this.variants.update((list) => list.map((v) => (v.key === vkey ? { ...v, options: v.options.filter((o) => o.key !== okey) } : v)));
  }

  // ── photos ────────────────────────────────────────────────────────────────
  protected async onFiles(input: HTMLInputElement): Promise<void> {
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (!files.length) return;
    const shopId = this.ctx.shopId();
    if (!shopId) return;
    const queue: { file: File; key: number }[] = [];
    for (const file of files) {
      if (this.photosFull()) {
        const text = this.planBlocksPhotos()
          ? this.translate.instant('admin.errors.PLAN_LIMIT_PHOTOS')
          : this.translate.instant('adminCatalog.editor.photoProductFull', { max: MAX_IMAGES_PER_PRODUCT });
        this.addUploadError(file.name, text);
        continue;
      }
      const key = nextKey();
      this.photos.update((list) => [...list, { key, url: null, fileName: file.name, alt: null, altEn: '' }]);
      queue.push({ file, key });
    }
    if (!queue.length) return;
    this.uploading.update((n) => n + queue.length);
    const db = await this.ctx.db();
    for (const { file, key } of queue) {
      let error: string | null = null;
      const prepared = await prepareImage(file);
      if (!prepared.ok) error = prepared.error;
      else {
        const up = await uploadShopImage(db, shopId, 'products', prepared.data);
        if (!up.ok) error = up.error;
        else if (this.destroyed || !this.photos().some((p) => p.key === key)) {
          // The editor was left (or the photo removed) while uploading.
          await removeShopImages(db, shopId, [up.data]);
        } else {
          this.sessionUploads.add(up.data);
          this.photos.update((list) => list.map((p) => (p.key === key ? { ...p, url: up.data } : p)));
        }
      }
      if (error) {
        this.photos.update((list) => list.filter((p) => p.key !== key));
        this.addUploadError(file.name, this.translate.instant('admin.errors.' + error));
      }
      this.uploading.update((n) => n - 1);
    }
  }

  private addUploadError(fileName: string, text: string): void {
    this.uploadErrors.update((list) => [...list, { key: nextKey(), fileName, text }]);
  }

  protected dismissUploadError(key: number): void {
    this.uploadErrors.update((list) => list.filter((e) => e.key !== key));
  }

  protected setAlt(key: number, altEn: string): void {
    this.photos.update((list) => list.map((p) => (p.key === key ? { ...p, altEn } : p)));
  }

  protected movePhoto(index: number, delta: -1 | 1): void {
    this.photos.update((list) => {
      const to = index + delta;
      if (to < 0 || to >= list.length) return list;
      const next = list.slice();
      [next[index], next[to]] = [next[to], next[index]];
      return next;
    });
  }

  protected removePhoto(key: number): void {
    // The file itself is deleted only after a successful save (or when an unsaved upload is discarded).
    this.photos.update((list) => list.filter((p) => p.key !== key));
  }

  // ── save / cancel ─────────────────────────────────────────────────────────
  protected async save(): Promise<void> {
    if (this.saving() || this.uploading() > 0) return;
    this.submitted.set(true);
    this.message.set(null);
    const err = this.errors();
    if (err.any) {
      this.message.set({ ok: false, text: this.translate.instant('admin.errors.INVALID_INPUT') });
      setTimeout(() => (document.querySelector('app-product-editor-page [aria-invalid="true"]') as HTMLElement | null)?.focus());
      return;
    }
    const id = this.isNew() ? null : (this.id() ?? null);
    const photos = this.photos().filter((p): p is PhotoDraft & { url: string } => !!p.url);
    const loose = this.isLoose();
    const payload: Omit<SaveProductPayload, 'shop_id'> = {
      id,
      category_id: this.categoryId(),
      slug: this.slug(),
      name: cleanLocalized(this.name())!,
      description: cleanLocalized(this.description()),
      price: rupeesToPaise(this.price())!,
      compare_at_price: this.compareAt().trim() ? rupeesToPaise(this.compareAt()) : null,
      hsn_code: this.hsn().trim() || null,
      gst_rate: this.gstRate(),
      is_active: this.isActive(),
      is_featured: this.isFeatured(),
      is_new: this.isNewFlag(),
      is_on_sale: this.isOnSale(),
      stock_unit: this.stockUnit(),
      billing_code: this.billingCode().trim() || null,
      loose: loose
        ? { quantity: this.poolBase()!, reserve: this.reserveBase()!, low_stock_threshold: kgToBase(this.looseLow(), MAX_RESERVE)! }
        : null,
      variants: this.variants().map((v) => ({
        id: v.id,
        sku: v.sku,
        barcode: v.barcode.trim() || null,
        options: Object.fromEntries(v.options.filter((o) => o.name.trim() && o.value.trim()).map((o) => [o.name.trim(), o.value.trim()])),
        price: v.price.trim() ? rupeesToPaise(v.price) : null,
        is_active: v.isActive,
        // Loose packs: stock comes from the pool (the database ignores these two).
        quantity: loose ? 0 : Number(v.quantity.trim()),
        low_stock_threshold: loose ? 0 : Number(v.threshold.trim()),
        pack_size: loose ? parsePackSize(v.packSize) : null,
      })),
      images: photos.map((p) => ({ url: p.url, alt: p.altEn.trim() ? ({ ...(p.alt ?? {}), en: p.altEn.trim() } as LocalizedText) : null })),
    };

    this.saving.set(true);
    const r = await this.catalog.saveProduct(payload);
    if (!r.ok) {
      this.saving.set(false);
      this.message.set({ ok: false, text: this.saveErrorText(r.error, r.issues?.[0]) });
      return;
    }

    // Saved: delete files that are no longer used (old photos removed, uploads removed before saving).
    const used = new Set(photos.map((p) => p.url));
    const unused = [...this.savedUrls(), ...this.sessionUploads].filter((u) => !used.has(u));
    this.sessionUploads.clear();
    this.savedUrls.set([...used]);
    const shopId = this.ctx.shopId();
    if (unused.length && shopId) await removeShopImages(await this.ctx.db(), shopId, unused);
    await this.ctx.refreshPlan();
    this.saving.set(false);
    // Stock may have come back: tell customers who asked (fire-and-forget).
    this.catalog.sendStockAlerts();

    if (!id) {
      createdFlash = r.data;
      await this.router.navigate(['/admin/products', r.data], { replaceUrl: true });
      return;
    }
    // Reload so new variants get their ids (a second save then updates them instead of re-creating).
    await this.load(id);
    this.message.set({ ok: true, text: this.translate.instant('adminCatalog.editor.saved') });
  }

  protected async cancel(): Promise<void> {
    await this.discardSessionUploads();
    await this.router.navigate(['/admin/products']);
  }

  /** Best effort: deletes files uploaded in this visit that were never saved. */
  private async discardSessionUploads(): Promise<void> {
    const urls = [...this.sessionUploads];
    this.sessionUploads.clear();
    const shopId = this.ctx.shopId();
    if (!urls.length || !shopId) return;
    await removeShopImages(await this.ctx.db(), shopId, urls).catch(() => undefined);
  }

  private saveErrorText(code: string, taken?: string): string {
    if (code === 'SKU_TAKEN') {
      return taken ? this.translate.instant('adminCatalog.errors.SKU_TAKEN', { sku: taken }) : this.translate.instant('adminCatalog.errors.SKU_TAKEN_ANY');
    }
    if (code === 'BARCODE_TAKEN') {
      return taken
        ? this.translate.instant('adminCatalog.errors.BARCODE_TAKEN', { code: taken })
        : this.translate.instant('adminCatalog.errors.BARCODE_TAKEN_ANY');
    }
    if (['SLUG_TAKEN', 'NO_VARIANTS', 'BILLING_CODE_TAKEN', 'PACK_SIZE_REQUIRED'].includes(code)) return this.translate.instant('adminCatalog.errors.' + code);
    return this.translate.instant('admin.errors.' + code);
  }
}
