/**
 * Reads a stock report exported from the shop's billing software, entirely in the browser
 * (no upload of the file itself, no third-party library):
 *   • CSV / TSV / "Unicode text" — RFC 4180 quotes, comma / semicolon / tab detection, UTF-8 or UTF-16 BOM;
 *   • XLSX — the zip's central directory is read, entries are inflated with DecompressionStream,
 *     and the first worksheet is parsed with DOMParser (shared strings, inline strings, numbers,
 *     cell references with gaps).
 * Old binary .xls files are refused with a clear message (save as .xlsx or CSV).
 * Then: header-row detection, column guessing, quantity parsing ("1,250.500", "12.5 kg", "(3)").
 */

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_DATA_ROWS = 5000;
/** Limit for one inflated zip entry (a 5 MB xlsx never needs more; stops zip bombs). */
const MAX_ENTRY_BYTES = 60 * 1024 * 1024;
const MAX_COLUMNS = 200;
const MAX_SCAN_ROWS = 20;

export type SyncUnit = 'pcs' | 'kg' | 'g' | 'l' | 'ml';

export type SheetError = 'FILE_TOO_LARGE' | 'OLD_XLS' | 'UNSUPPORTED_FILE' | 'BAD_FILE' | 'EMPTY_FILE';
export type SheetResult = { ok: true; rows: string[][] } | { ok: false; error: SheetError };

// ── reading a file ─────────────────────────────────────────────────────────────

/** Reads a .csv / .tsv / .txt / .xlsx file into rows of cell text. */
export async function readSpreadsheet(file: { name: string; size: number; arrayBuffer(): Promise<ArrayBuffer> }): Promise<SheetResult> {
  if (file.size > MAX_FILE_BYTES) return { ok: false, error: 'FILE_TOO_LARGE' };
  if (file.size === 0) return { ok: false, error: 'EMPTY_FILE' };
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return { ok: false, error: 'BAD_FILE' };
  }
  return parseSpreadsheetBytes(bytes, file.name);
}

export async function parseSpreadsheetBytes(bytes: Uint8Array, fileName = ''): Promise<SheetResult> {
  if (bytes.length > MAX_FILE_BYTES) return { ok: false, error: 'FILE_TOO_LARGE' };
  if (!bytes.length) return { ok: false, error: 'EMPTY_FILE' };
  const ext = (/\.([a-z0-9]+)$/i.exec(fileName)?.[1] ?? '').toLowerCase();
  // Old Excel (OLE2 compound file) — not supported.
  if (bytes.length >= 4 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) return { ok: false, error: 'OLD_XLS' };
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
    try {
      const rows = await parseXlsx(bytes);
      return rows.some((r) => r.some((c) => c.trim())) ? { ok: true, rows } : { ok: false, error: 'EMPTY_FILE' };
    } catch {
      return { ok: false, error: 'BAD_FILE' };
    }
  }
  if (ext === 'xls') return { ok: false, error: 'OLD_XLS' };
  if (ext && !['csv', 'tsv', 'txt'].includes(ext)) return { ok: false, error: 'UNSUPPORTED_FILE' };
  const text = decodeText(bytes);
  if (text === null) return { ok: false, error: 'BAD_FILE' };
  const rows = parseCsv(text);
  return rows.some((r) => r.some((c) => c.trim())) ? { ok: true, rows } : { ok: false, error: 'EMPTY_FILE' };
}

/** UTF-8 (with or without BOM), UTF-16 LE/BE with BOM, else Windows-1252. Null for binary data. */
export function decodeText(bytes: Uint8Array): string | null {
  let text: string;
  if (bytes[0] === 0xff && bytes[1] === 0xfe) text = new TextDecoder('utf-16le').decode(bytes.subarray(2));
  else if (bytes[0] === 0xfe && bytes[1] === 0xff) text = new TextDecoder('utf-16be').decode(bytes.subarray(2));
  else {
    const body = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? bytes.subarray(3) : bytes;
    try {
      text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(body);
    } catch {
      text = new TextDecoder('windows-1252').decode(body);
    }
  }
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  // NUL bytes mean this is not a text file.
  if (text.includes('\u0000')) return null;
  return text;
}

// ── CSV ────────────────────────────────────────────────────────────────────────

/** The delimiter used most often (outside quotes) in the first lines: comma, semicolon or tab. */
export function detectDelimiter(text: string): ',' | ';' | '\t' {
  const counts = { ',': 0, ';': 0, '\t': 0 };
  let inQuotes = false;
  let lines = 0;
  for (let i = 0; i < text.length && lines < 30; i++) {
    const ch = text[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes) {
      if (ch === '\n') lines++;
      else if (ch === ',' || ch === ';' || ch === '\t') counts[ch]++;
    }
  }
  if (counts['\t'] >= counts[','] && counts['\t'] >= counts[';'] && counts['\t'] > 0) return '\t';
  return counts[';'] > counts[','] ? ';' : ',';
}

/** RFC 4180 CSV: quoted fields may hold the delimiter, line breaks and "" (an escaped quote). */
export function parseCsv(text: string, delimiter: ',' | ';' | '\t' = detectDelimiter(text)): string[][] {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  const endField = () => {
    if (row.length < MAX_COLUMNS) row.push(field);
    field = '';
  };
  const endRow = () => {
    endField();
    rows.push(row);
    row = [];
  };
  while (i < text.length) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
      } else field += ch;
      i++;
      continue;
    }
    if (ch === '"' && field.trim() === '') {
      field = '';
      inQuotes = true;
    } else if (ch === delimiter) endField();
    else if (ch === '\r') {
      endRow();
      if (text[i + 1] === '\n') i++;
    } else if (ch === '\n') endRow();
    else field += ch;
    i++;
  }
  if (field !== '' || row.length) endRow();
  return rows;
}

// ── XLSX ───────────────────────────────────────────────────────────────────────

interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  size: number;
  offset: number;
}

const u16 = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

/** The entries listed in a zip's central directory. */
export function readZipDirectory(bytes: Uint8Array): Map<string, ZipEntry> {
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
    if (u32(bytes, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('zip: no end of central directory');
  const count = u16(bytes, eocd + 10);
  let p = u32(bytes, eocd + 16);
  const entries = new Map<string, ZipEntry>();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (p + 46 > bytes.length || u32(bytes, p) !== 0x02014b50) throw new Error('zip: bad central directory');
    const nameLen = u16(bytes, p + 28);
    const extraLen = u16(bytes, p + 30);
    const commentLen = u16(bytes, p + 32);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    entries.set(name, {
      name,
      method: u16(bytes, p + 10),
      compressedSize: u32(bytes, p + 20),
      size: u32(bytes, p + 24),
      offset: u32(bytes, p + 42),
    });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function inflateRaw(data: Uint8Array, max: number): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  // Not awaited: the reader below pulls the output while the input is written.
  writer.write(data as Uint8Array<ArrayBuffer>).catch(() => undefined);
  writer.close().catch(() => undefined);
  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) {
      await reader.cancel().catch(() => undefined);
      throw new Error('zip: entry too large');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

/** One file from the zip as text (stored or deflated). */
export async function readZipText(bytes: Uint8Array, entry: ZipEntry): Promise<string> {
  if (entry.size > MAX_ENTRY_BYTES) throw new Error('zip: entry too large');
  const p = entry.offset;
  if (u32(bytes, p) !== 0x04034b50) throw new Error('zip: bad local header');
  const start = p + 30 + u16(bytes, p + 26) + u16(bytes, p + 28);
  const data = bytes.subarray(start, start + entry.compressedSize);
  let raw: Uint8Array;
  if (entry.method === 0) raw = data;
  else if (entry.method === 8) raw = await inflateRaw(data, MAX_ENTRY_BYTES);
  else throw new Error('zip: unsupported compression');
  return new TextDecoder().decode(raw);
}

const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

function xml(text: string): Document {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('xlsx: bad xml');
  return doc;
}

const byTag = (node: Document | Element, tag: string) => Array.from(node.getElementsByTagNameNS('*', tag));
const childByTag = (node: Element, tag: string) => Array.from(node.children).find((c) => c.localName === tag) ?? null;

/** All the <t> text of a shared / inline string (rich-text runs joined, phonetic runs skipped). */
function stringText(el: Element): string {
  let s = '';
  for (const t of byTag(el, 't')) {
    if (t.parentElement?.localName === 'rPh' || t.parentElement?.parentElement?.localName === 'rPh') continue;
    s += t.textContent ?? '';
  }
  return s;
}

/** "BC12" → 54 (0-based column). */
export function columnIndex(ref: string): number {
  const m = /^([A-Z]+)/i.exec(ref);
  if (!m) return -1;
  let n = 0;
  for (const ch of m[1].toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function resolveTarget(target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = ['xl'];
  for (const seg of target.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg && seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}

/** The first worksheet of an .xlsx file as rows of cell text. */
export async function parseXlsx(bytes: Uint8Array): Promise<string[][]> {
  const entries = readZipDirectory(bytes);
  const text = async (name: string) => {
    const e = entries.get(name);
    return e ? readZipText(bytes, e) : null;
  };

  // Which file is the first sheet: workbook.xml → its r:id → workbook.xml.rels.
  let sheetPath: string | null = null;
  const wbText = await text('xl/workbook.xml');
  const relsText = await text('xl/_rels/workbook.xml.rels');
  if (wbText && relsText) {
    const first = byTag(xml(wbText), 'sheet')[0];
    const rid = first ? first.getAttributeNS(REL_NS, 'id') || first.getAttribute('r:id') : null;
    const rel = rid ? byTag(xml(relsText), 'Relationship').find((r) => r.getAttribute('Id') === rid) : undefined;
    const target = rel?.getAttribute('Target');
    if (target) sheetPath = resolveTarget(target);
  }
  if (!sheetPath || !entries.has(sheetPath)) {
    sheetPath = [...entries.keys()].filter((n) => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort()[0] ?? null;
  }
  if (!sheetPath) throw new Error('xlsx: no worksheet');

  const sstText = await text('xl/sharedStrings.xml');
  const shared = sstText ? byTag(xml(sstText), 'si').map(stringText) : [];

  const sheet = xml((await text(sheetPath))!);
  const rows: string[][] = [];
  for (const rowEl of byTag(sheet, 'row')) {
    if (rows.length > MAX_DATA_ROWS + MAX_SCAN_ROWS + 50) break;
    const row: string[] = [];
    for (const c of Array.from(rowEl.children)) {
      if (c.localName !== 'c') continue;
      const ref = c.getAttribute('r');
      let col = ref ? columnIndex(ref) : row.length;
      if (col < 0) col = row.length;
      if (col >= MAX_COLUMNS) continue;
      const type = c.getAttribute('t') ?? 'n';
      const v = childByTag(c, 'v')?.textContent ?? '';
      let value: string;
      if (type === 's') value = shared[Number(v)] ?? '';
      else if (type === 'inlineStr') {
        const is = childByTag(c, 'is');
        value = is ? stringText(is) : '';
      } else if (type === 'b') value = v === '1' ? 'TRUE' : v === '0' ? 'FALSE' : '';
      else if (type === 'e') value = '';
      else value = v;
      while (row.length < col) row.push('');
      row[col] = value;
    }
    rows.push(row);
  }
  return rows;
}

// ── header, columns, quantities ────────────────────────────────────────────────

/** The first row (of the first 20) with at least two non-empty cells; -1 if none. */
export function findHeaderRow(rows: string[][]): number {
  for (let i = 0; i < Math.min(rows.length, MAX_SCAN_ROWS); i++) {
    if (rows[i].filter((c) => c.trim()).length >= 2) return i;
  }
  return -1;
}

export interface ColumnMap {
  code: number | null;
  quantity: number | null;
  unit: number | null;
  name: number | null;
}

const GUESS: Record<keyof ColumnMap, RegExp> = {
  code: /item ?code|code|sku|barcode|item ?no|product ?code/i,
  quantity: /closing|stock|qty|quantity|balance|in ?hand/i,
  unit: /unit|uom/i,
  name: /item ?name|name|description|product/i,
};

/** Guesses which columns hold the code, quantity, unit and name from the header texts. */
export function guessColumns(headers: string[]): ColumnMap {
  const used = new Set<number>();
  const pick = (re: RegExp, prefer?: RegExp): number | null => {
    const candidates = headers.map((h, i) => ({ h: h.trim(), i })).filter((x) => x.h && !used.has(x.i) && re.test(x.h));
    const best = (prefer && candidates.find((x) => prefer.test(x.h))) || candidates[0];
    if (!best) return null;
    used.add(best.i);
    return best.i;
  };
  // Order matters: "Item code" must not be taken as the name, nor "Stock unit" as the quantity.
  const code = pick(GUESS.code, /item ?code|product ?code|sku|barcode/i);
  const unit = pick(GUESS.unit, /^(unit|uom)$/i);
  const quantity = pick(GUESS.quantity, /closing|in ?hand|balance/i);
  const name = pick(GUESS.name, /item ?name|product ?name/i);
  return { code, quantity, unit, name };
}

/** Column map remembered by header names (stock_sync_settings.column_map). */
export interface SavedColumnMap {
  code?: string | null;
  quantity?: string | null;
  unit?: string | null;
  name?: string | null;
}

/** The saved header names → column indexes; falls back to guessing for names not found. */
export function applySavedMap(headers: string[], saved: SavedColumnMap | null | undefined): ColumnMap {
  const guess = guessColumns(headers);
  if (!saved) return guess;
  const find = (h: string | null | undefined) => {
    if (!h) return null;
    const i = headers.findIndex((x) => x.trim().toLowerCase() === h.trim().toLowerCase());
    return i >= 0 ? i : null;
  };
  const out: ColumnMap = { ...guess };
  for (const k of ['code', 'quantity', 'unit', 'name'] as const) {
    const i = find(saved[k]);
    if (i !== null) out[k] = i;
  }
  return out;
}

export function toSavedMap(headers: string[], map: ColumnMap): SavedColumnMap {
  const h = (i: number | null) => (i === null ? null : (headers[i] ?? '').trim().slice(0, 100) || null);
  return { code: h(map.code), quantity: h(map.quantity), unit: h(map.unit), name: h(map.name) };
}

const UNIT_WORDS: Record<string, SyncUnit> = {
  pcs: 'pcs', pc: 'pcs', pce: 'pcs', piece: 'pcs', pieces: 'pcs', nos: 'pcs', no: 'pcs', num: 'pcs', units: 'pcs', unit: 'pcs', each: 'pcs', ea: 'pcs', pkt: 'pcs', pkts: 'pcs', pack: 'pcs', packs: 'pcs', box: 'pcs', bottle: 'pcs', btl: 'pcs',
  kg: 'kg', kgs: 'kg', kilo: 'kg', kilos: 'kg', kilogram: 'kg', kilograms: 'kg',
  g: 'g', gm: 'g', gms: 'g', gr: 'g', grm: 'g', grms: 'g', gram: 'g', grams: 'g',
  l: 'l', lt: 'l', lts: 'l', ltr: 'l', ltrs: 'l', litre: 'l', litres: 'l', liter: 'l', liters: 'l',
  ml: 'ml', mls: 'ml', millilitre: 'ml', millilitres: 'ml', milliliter: 'ml', milliliters: 'ml',
};

/** A unit word from a billing report → the sync unit; null when empty; 'bad' when unknown. */
export function normalizeUnit(text: string | null | undefined): SyncUnit | null | 'bad' {
  const w = (text ?? '').trim().toLowerCase().replace(/\./g, '');
  if (!w) return null;
  return UNIT_WORDS[w] ?? 'bad';
}

export interface ParsedQuantity {
  value: number;
  /** A unit written after the number ("12.5 kg"); null when none. */
  unit: SyncUnit | null;
}

/**
 * "1,250.500" → 1250.5 · "12.5 kg" → 12.5 kg · "(3)" and "-3" → −3 · "1,25,000" → 125000.
 * Commas are always thousands separators. Null when not a number or the unit is unknown.
 */
export function parseQuantity(input: string | number | null | undefined): ParsedQuantity | null {
  if (typeof input === 'number') return Number.isFinite(input) ? { value: round6(input), unit: null } : null;
  let s = (input ?? '').trim().replace(/[  \s]+/g, ' ');
  if (!s) return null;
  let negative = false;
  const paren = /^\((.*)\)$/.exec(s);
  if (paren) {
    negative = true;
    s = paren[1].trim();
  }
  if (/^[-−]/.test(s)) {
    negative = !negative;
    s = s.slice(1).trim();
  } else if (s.startsWith('+')) s = s.slice(1).trim();
  const m = /^(\d[\d,]*(?:\.\d+)?|\.\d+)(?:[eE]([-+]?\d+))?\s*([A-Za-z][A-Za-z.]*)?$/.exec(s);
  if (!m) return null;
  const digits = m[1].replace(/,/g, '');
  let value = Number(m[2] ? `${digits}e${m[2]}` : digits);
  if (!Number.isFinite(value)) return null;
  let unit: SyncUnit | null = null;
  if (m[3]) {
    const u = normalizeUnit(m[3]);
    if (u === 'bad') return null;
    unit = u;
  }
  if (negative) value = -value;
  return { value: round6(value) || 0, unit };
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

// ── rows → items for the stock-sync function ───────────────────────────────────

export interface SyncItem {
  code: string;
  quantity: number;
  unit?: SyncUnit;
}

export type LocalProblem = 'BAD_QUANTITY' | 'BAD_UNIT' | 'BAD_CODE';

export interface BuiltItems {
  items: SyncItem[];
  /** Rows the browser could not read (not sent). */
  problems: { row: number; code: string; name: string; problem: LocalProblem }[];
  /** Lower-cased code → item name from the file (for showing unmatched rows). */
  names: Map<string, string>;
  /** Non-empty data rows after the header. */
  dataRows: number;
}

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;

/**
 * Turns the data rows (below the header) into sync items. Rows with no code and no quantity are
 * skipped (blank or total lines); a row with a code but an unreadable quantity or unit is a problem.
 */
export function buildItems(rows: string[][], headerRow: number, map: ColumnMap): BuiltItems {
  const out: BuiltItems = { items: [], problems: [], names: new Map(), dataRows: 0 };
  if (map.code === null || map.quantity === null) return out;
  const cell = (r: string[], i: number | null) => (i === null ? '' : (r[i] ?? '').trim());
  for (let i = headerRow + 1; i < rows.length; i++) {
    const r = rows[i];
    const code = cell(r, map.code);
    const qtyText = cell(r, map.quantity);
    if (!code) continue;
    out.dataRows++;
    const name = cell(r, map.name).slice(0, 200);
    if (name) out.names.set(code.toLowerCase(), name);
    const rowNo = i + 1;
    if (code.length > 64 || CONTROL.test(code)) {
      out.problems.push({ row: rowNo, code: code.slice(0, 64), name, problem: 'BAD_CODE' });
      continue;
    }
    const q = parseQuantity(qtyText);
    if (!q || Math.abs(q.value) >= 1e9) {
      const unitOnly = /^[-−(]?\s*[\d.,]+\s*[A-Za-z.]+\)?$/.test(qtyText);
      out.problems.push({ row: rowNo, code, name, problem: unitOnly ? 'BAD_UNIT' : 'BAD_QUANTITY' });
      continue;
    }
    let unit: SyncUnit | null = q.unit;
    if (!unit && map.unit !== null) {
      const u = normalizeUnit(cell(r, map.unit));
      if (u === 'bad') {
        out.problems.push({ row: rowNo, code, name, problem: 'BAD_UNIT' });
        continue;
      }
      unit = u;
    }
    out.items.push(unit ? { code, quantity: q.value, unit } : { code, quantity: q.value });
  }
  return out;
}

/** Up to 20 header texts, labelled "Column 3" style by the caller when empty. */
export function headerCells(rows: string[][], headerRow: number): string[] {
  if (headerRow < 0) return [];
  const width = Math.max(...rows.slice(headerRow, headerRow + 50).map((r) => r.length), 0);
  const h = rows[headerRow];
  return Array.from({ length: Math.min(width, MAX_COLUMNS) }, (_, i) => (h[i] ?? '').trim());
}
