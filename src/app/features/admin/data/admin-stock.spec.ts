import { TestBed } from '@angular/core/testing';
import { RUNTIME_CONFIG, type RuntimeConfig } from '../../../core/config/runtime-config';
import {
  AdminStockService,
  BARCODE_RE,
  BILLING_CODE_RE,
  MAX_RESERVE,
  baseToKg,
  countedAtIso,
  formatQty,
  kgToBase,
  packsAvailable,
  parsePackSize,
  stockAmount,
  stockErrorKey,
  toLocalInput,
} from './admin-stock';
import { takenBarcode, takenSku } from './admin-catalog';
import { AdminContext } from './admin-context';

describe('loose stock helpers', () => {
  it('converts kg / litres to grams / ml exactly', () => {
    expect(kgToBase('12.5')).toBe(12500);
    expect(kgToBase('0.001')).toBe(1);
    expect(kgToBase('1,250.250')).toBe(1250250);
    expect(kgToBase('3')).toBe(3000);
    expect(kgToBase('.75')).toBe(750);
    expect(kgToBase('0')).toBe(0);
    expect(kgToBase('1.2345')).toBeNull();
    expect(kgToBase('-1')).toBeNull();
    expect(kgToBase('abc')).toBeNull();
    expect(kgToBase('')).toBeNull();
    expect(kgToBase('100001', MAX_RESERVE)).toBeNull();
    expect(kgToBase('100000', MAX_RESERVE)).toBe(MAX_RESERVE);
  });

  it('converts grams / ml back to kg / litre text', () => {
    expect(baseToKg(12500)).toBe('12.5');
    expect(baseToKg(1)).toBe('0.001');
    expect(baseToKg(3000)).toBe('3');
    expect(baseToKg(0)).toBe('0');
    expect(baseToKg(null)).toBe('');
    for (const n of [0, 1, 999, 1000, 12345, 987654321]) expect(kgToBase(baseToKg(n))).toBe(n);
  });

  it('checks pack sizes', () => {
    expect(parsePackSize('500')).toBe(500);
    expect(parsePackSize('1000000')).toBe(1000000);
    expect(parsePackSize('1000001')).toBeNull();
    expect(parsePackSize('0')).toBeNull();
    expect(parsePackSize('2.5')).toBeNull();
    expect(parsePackSize('')).toBeNull();
  });

  it('counts the packs the website may sell', () => {
    expect(packsAvailable(12500, 0, 500)).toBe(25);
    expect(packsAvailable(12500, 1000, 500)).toBe(23);
    expect(packsAvailable(12499, 0, 500)).toBe(24);
    expect(packsAvailable(500, 1000, 500)).toBe(0);
    expect(packsAvailable(12500, null, 1000)).toBe(12);
    expect(packsAvailable(null, 0, 500)).toBeNull();
    expect(packsAvailable(1000, 0, null)).toBeNull();
  });

  it('shows amounts in the right unit', () => {
    expect(stockAmount(12500, 'g')).toEqual({ key: 'kg', value: 12.5 });
    expect(stockAmount(750, 'g')).toEqual({ key: 'g', value: 750 });
    expect(stockAmount(3000, 'ml')).toEqual({ key: 'l', value: 3 });
    expect(stockAmount(250, 'ml')).toEqual({ key: 'ml', value: 250 });
    expect(stockAmount(7, 'piece')).toEqual({ key: 'pcs', value: 7 });
    expect(formatQty(1250.5, 'en')).toBe('1,250.5');
    expect(formatQty(125000.125, 'en')).toBe('1,25,000.125');
  });
});

describe('stock sync helpers', () => {
  it('accepts a counted-at time within the last 7 days only', () => {
    const now = new Date(2026, 11, 4, 12, 0);
    expect(toLocalInput(now)).toBe('2026-12-04T12:00');
    const ok = countedAtIso('2026-12-04T09:30', now);
    expect(ok.ok && new Date(ok.iso).getTime()).toBe(new Date(2026, 11, 4, 9, 30).getTime());
    expect(countedAtIso('2026-12-04T13:00', now)).toEqual({ ok: false, error: 'future' });
    expect(countedAtIso('2026-11-26T12:00', now)).toEqual({ ok: false, error: 'old' });
    expect(countedAtIso('', now)).toEqual({ ok: false, error: 'invalid' });
  });

  it('matches the database checks for codes', () => {
    expect(BARCODE_RE.test('8901234567890')).toBe(true);
    expect(BARCODE_RE.test('AB-12')).toBe(true);
    expect(BARCODE_RE.test('ABC')).toBe(false);
    expect(BARCODE_RE.test('has space')).toBe(false);
    expect(BILLING_CODE_RE.test('Rice / Ponni 25kg')).toBe(true);
    expect(BILLING_CODE_RE.test('x'.repeat(65))).toBe(false);
    expect(BILLING_CODE_RE.test('tab\there')).toBe(false);
  });

  it('reads the codes out of save errors', () => {
    expect(takenBarcode({ message: 'BARCODE_TAKEN:8901234567890' })).toBe('8901234567890');
    expect(takenBarcode({ message: 'BARCODE_TAKEN' })).toBeNull();
    expect(takenSku({ message: 'BARCODE_TAKEN:ABCD-1' })).toBeNull();
    expect(AdminContext.errorCode({ message: 'BARCODE_TAKEN:ABCD-1' })).toBe('BARCODE_TAKEN');
    expect(AdminContext.errorCode({ message: 'BILLING_CODE_TAKEN' })).toBe('BILLING_CODE_TAKEN');
    expect(AdminContext.errorCode({ message: 'PACK_SIZE_REQUIRED' })).toBe('PACK_SIZE_REQUIRED');
    expect(AdminContext.errorCode({ message: 'SKU_TAKEN:A1' })).toBe('SKU_TAKEN');
  });

  it('maps function errors to text keys', () => {
    expect(stockErrorKey('TOO_MANY_KEYS')).toBe('adminStock.errors.TOO_MANY_KEYS');
    expect(stockErrorKey('TOO_LARGE')).toBe('adminStock.errors.TOO_LARGE');
    expect(stockErrorKey('OWNER_ONLY')).toBe('admin.errors.OWNER_ONLY');
  });
});

describe('AdminStockService.syncEndpoint', () => {
  const make = (supabaseUrl: string) => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: RUNTIME_CONFIG, useValue: { supabaseUrl } as RuntimeConfig },
        { provide: AdminContext, useValue: {} },
      ],
    });
    return TestBed.inject(AdminStockService);
  };

  it('is the stock-sync function address of the configured Supabase project', () => {
    expect(make('https://abc.supabase.co').syncEndpoint()).toBe('https://abc.supabase.co/functions/v1/stock-sync');
    expect(make(' https://abc.supabase.co// ').syncEndpoint()).toBe('https://abc.supabase.co/functions/v1/stock-sync');
  });

  it('is empty when Supabase is not configured', () => {
    expect(make('').syncEndpoint()).toBe('');
  });
});
