import {
  applySavedMap,
  buildItems,
  columnIndex,
  decodeText,
  detectDelimiter,
  findHeaderRow,
  guessColumns,
  normalizeUnit,
  parseCsv,
  parseQuantity,
  parseSpreadsheetBytes,
  parseXlsx,
  toSavedMap,
} from './spreadsheet';

const enc = new TextEncoder();

/** Raw-deflates bytes with the platform's CompressionStream. */
async function deflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('deflate-raw');
  const writer = cs.writable.getWriter();
  void writer.write(data as Uint8Array<ArrayBuffer>);
  void writer.close();
  const reader = cs.readable.getReader();
  const parts: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
  }
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** A minimal zip (stored or deflated entries; CRC left 0 — the reader does not check it). */
async function buildZip(files: Record<string, string>, deflate: boolean): Promise<Uint8Array> {
  const local: number[] = [];
  const central: number[] = [];
  const le16 = (n: number) => [n & 0xff, (n >> 8) & 0xff];
  const le32 = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff];
  let count = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = enc.encode(text);
    const data = deflate ? await deflateRaw(raw) : raw;
    const nameBytes = [...enc.encode(name)];
    const method = deflate ? 8 : 0;
    const offset = local.length;
    local.push(...le32(0x04034b50), ...le16(20), ...le16(0), ...le16(method), ...le16(0), ...le16(0), ...le32(0), ...le32(data.length), ...le32(raw.length), ...le16(nameBytes.length), ...le16(0), ...nameBytes, ...data);
    central.push(
      ...le32(0x02014b50), ...le16(20), ...le16(20), ...le16(0), ...le16(method), ...le16(0), ...le16(0), ...le32(0),
      ...le32(data.length), ...le32(raw.length), ...le16(nameBytes.length), ...le16(0), ...le16(0), ...le16(0), ...le16(0), ...le32(0), ...le32(offset), ...nameBytes,
    );
    count++;
  }
  const eocd = [...le32(0x06054b50), ...le16(0), ...le16(0), ...le16(count), ...le16(count), ...le32(central.length), ...le32(local.length), ...le16(0)];
  return new Uint8Array([...local, ...central, ...eocd]);
}

const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const RNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

function xlsxFiles(): Record<string, string> {
  return {
    '[Content_Types].xml': '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    'xl/workbook.xml': `<?xml version="1.0"?><workbook xmlns="${NS}" xmlns:r="${RNS}"><sheets><sheet name="Stock" sheetId="1" r:id="rId7"/><sheet name="Other" sheetId="2" r:id="rId8"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId8" Type="x" Target="worksheets/sheet1.xml"/><Relationship Id="rId7" Type="x" Target="worksheets/sheet2.xml"/></Relationships>`,
    'xl/sharedStrings.xml': `<?xml version="1.0"?><sst xmlns="${NS}" count="5" uniqueCount="5"><si><t>Item Code</t></si><si><t>Item Name</t></si><si><r><t>Closing </t></r><r><t>Stock</t></r></si><si><t>RICE-01</t></si><si><t>Ponni Rice</t><rPh><t>x</t></rPh></si></sst>`,
    // The first sheet in the workbook is sheet2.xml (rId7).
    'xl/worksheets/sheet2.xml': `<?xml version="1.0"?><worksheet xmlns="${NS}"><sheetData>
      <row r="1"><c r="A1" t="inlineStr"><is><t>Stock report</t></is></c></row>
      <row r="3"><c r="A3" t="s"><v>0</v></c><c r="B3" t="s"><v>1</v></c><c r="D3" t="s"><v>2</v></c></row>
      <row r="4"><c r="A4" t="s"><v>3</v></c><c r="B4" t="s"><v>4</v></c><c r="D4"><v>12.5</v></c></row>
      <row r="5"><c r="A5" t="inlineStr"><is><t>8901234567890</t></is></c><c r="D5" t="str"><v>(3)</v></c></row>
      <row r="6"><c r="A6" t="b"><v>1</v></c><c r="D6" t="e"><v>#N/A</v></c></row>
    </sheetData></worksheet>`,
    'xl/worksheets/sheet1.xml': `<?xml version="1.0"?><worksheet xmlns="${NS}"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>wrong sheet</t></is></c></row></sheetData></worksheet>`,
  };
}

describe('CSV parsing', () => {
  it('handles quotes, escaped quotes and line breaks inside quotes', () => {
    const rows = parseCsv('code,name,qty\r\n"A,1","Rice ""Ponni""\nraw",10\nB2,Dal,"1,250.5"\n');
    expect(rows).toEqual([
      ['code', 'name', 'qty'],
      ['A,1', 'Rice "Ponni"\nraw', '10'],
      ['B2', 'Dal', '1,250.5'],
    ]);
  });

  it('detects comma, semicolon and tab delimiters', () => {
    expect(detectDelimiter('a,b,c\n1,2,3')).toBe(',');
    expect(detectDelimiter('a;b;c\n1;"2,5";3')).toBe(';');
    expect(detectDelimiter('a\tb\tc\n1\t2,5\t3')).toBe('\t');
    expect(parseCsv('code;qty\nX;1,5')).toEqual([
      ['code', 'qty'],
      ['X', '1,5'],
    ]);
    expect(parseCsv('code\tqty\nX\t7')).toEqual([
      ['code', 'qty'],
      ['X', '7'],
    ]);
  });

  it('strips a byte order mark and decodes UTF-16', () => {
    const utf8 = new Uint8Array([0xef, 0xbb, 0xbf, ...enc.encode('code,qty\nஅ,1')]);
    expect(decodeText(utf8)).toBe('code,qty\nஅ,1');
    expect(parseCsv('﻿code,qty')[0]).toEqual(['code', 'qty']);
    const text = 'code\tqty';
    const utf16 = new Uint8Array(2 + text.length * 2);
    utf16[0] = 0xff;
    utf16[1] = 0xfe;
    for (let i = 0; i < text.length; i++) utf16[2 + i * 2] = text.charCodeAt(i);
    expect(decodeText(utf16)).toBe(text);
    expect(decodeText(new Uint8Array([0x41, 0x00, 0x42]))).toBeNull();
  });
});

describe('quantities and units', () => {
  it('parses billing-report numbers', () => {
    expect(parseQuantity('1,250.500')).toEqual({ value: 1250.5, unit: null });
    expect(parseQuantity('1,25,000')).toEqual({ value: 125000, unit: null });
    expect(parseQuantity('12.5 kg')).toEqual({ value: 12.5, unit: 'kg' });
    expect(parseQuantity('500gms')).toEqual({ value: 500, unit: 'g' });
    expect(parseQuantity('3 Ltr')).toEqual({ value: 3, unit: 'l' });
    expect(parseQuantity('10 Nos.')).toEqual({ value: 10, unit: 'pcs' });
    expect(parseQuantity('(3)')).toEqual({ value: -3, unit: null });
    expect(parseQuantity('-3')).toEqual({ value: -3, unit: null });
    expect(parseQuantity('.5')).toEqual({ value: 0.5, unit: null });
    expect(parseQuantity('12.499999999999998')).toEqual({ value: 12.5, unit: null });
    expect(parseQuantity('0')).toEqual({ value: 0, unit: null });
    expect(parseQuantity('')).toBeNull();
    expect(parseQuantity('abc')).toBeNull();
    expect(parseQuantity('12 boxes')).toBeNull();
    expect(parseQuantity('1.2.3')).toBeNull();
  });

  it('normalises unit words', () => {
    expect(normalizeUnit('KGS')).toBe('kg');
    expect(normalizeUnit('Litre')).toBe('l');
    expect(normalizeUnit('ml')).toBe('ml');
    expect(normalizeUnit('pcs')).toBe('pcs');
    expect(normalizeUnit('')).toBeNull();
    expect(normalizeUnit('dozen')).toBe('bad');
  });
});

describe('header and columns', () => {
  it('finds the first row with two or more cells', () => {
    expect(findHeaderRow([['Stock report'], [], ['', ''], ['Code', 'Qty'], ['A', '1']])).toBe(3);
    expect(findHeaderRow([['only one'], ['x']])).toBe(-1);
  });

  it('guesses columns from header names', () => {
    expect(guessColumns(['Sl No', 'Item Name', 'Item Code', 'UOM', 'Closing Stock'])).toEqual({ code: 2, quantity: 4, unit: 3, name: 1 });
    expect(guessColumns(['Barcode', 'Description', 'Qty'])).toEqual({ code: 0, quantity: 2, unit: null, name: 1 });
    expect(guessColumns(['Product', 'SKU', 'Balance', 'Stock Unit'])).toEqual({ code: 1, quantity: 2, unit: 3, name: 0 });
    expect(guessColumns(['A', 'B'])).toEqual({ code: null, quantity: null, unit: null, name: null });
  });

  it('remembers columns by header name', () => {
    const headers = ['Code', 'Name', 'Godown Qty', 'Shop Qty'];
    const saved = toSavedMap(headers, { code: 0, quantity: 3, unit: null, name: 1 });
    expect(saved).toEqual({ code: 'Code', quantity: 'Shop Qty', unit: null, name: 'Name' });
    expect(applySavedMap(['name', 'shop qty', 'code', 'Godown Qty'], saved)).toEqual({ code: 2, quantity: 1, unit: null, name: 0 });
  });

  it('builds sync items and local problems from rows', () => {
    const rows = [
      ['Code', 'Name', 'Qty', 'Unit'],
      ['RICE', 'Ponni rice', '12.5 kg', ''],
      ['OIL', 'Groundnut oil', '3', 'Ltr'],
      ['SOAP', 'Soap', '(2)', ''],
      ['', 'Total', '17.5', ''],
      ['BAD', 'Bad', 'n/a', ''],
      ['ODD', 'Odd', '4', 'dozen'],
      ['X'.repeat(65), '', '1', ''],
    ];
    const b = buildItems(rows, 0, { code: 0, quantity: 2, unit: 3, name: 1 });
    expect(b.items).toEqual([
      { code: 'RICE', quantity: 12.5, unit: 'kg' },
      { code: 'OIL', quantity: 3, unit: 'l' },
      { code: 'SOAP', quantity: -2 },
    ]);
    expect(b.problems.map((p) => [p.code.slice(0, 4), p.problem])).toEqual([
      ['BAD', 'BAD_QUANTITY'],
      ['ODD', 'BAD_UNIT'],
      ['XXXX', 'BAD_CODE'],
    ]);
    expect(b.dataRows).toBe(6);
    expect(b.names.get('rice')).toBe('Ponni rice');
  });
});

describe('XLSX', () => {
  it('reads column letters', () => {
    expect(columnIndex('A1')).toBe(0);
    expect(columnIndex('D12')).toBe(3);
    expect(columnIndex('AA3')).toBe(26);
    expect(columnIndex('BC12')).toBe(54);
  });

  for (const deflate of [true, false]) {
    it(`parses the first sheet (${deflate ? 'deflated' : 'stored'})`, async () => {
      const zip = await buildZip(xlsxFiles(), deflate);
      const rows = await parseXlsx(zip);
      expect(rows).toEqual([
        ['Stock report'],
        ['Item Code', 'Item Name', '', 'Closing Stock'],
        ['RICE-01', 'Ponni Rice', '', '12.5'],
        ['8901234567890', '', '', '(3)'],
        ['TRUE', '', '', ''],
      ]);
      const header = findHeaderRow(rows);
      expect(header).toBe(1);
      expect(guessColumns(rows[header])).toEqual({ code: 0, quantity: 3, unit: null, name: 1 });
    });
  }

  it('detects the file type from its bytes', async () => {
    const zip = await buildZip(xlsxFiles(), true);
    const r = await parseSpreadsheetBytes(zip, 'stock.xlsx');
    expect(r.ok && r.rows[2][0]).toBe('RICE-01');
    expect(await parseSpreadsheetBytes(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0]), 'old.xls')).toEqual({ ok: false, error: 'OLD_XLS' });
    expect(await parseSpreadsheetBytes(enc.encode('a,b'), 'x.pdf')).toEqual({ ok: false, error: 'UNSUPPORTED_FILE' });
    expect(await parseSpreadsheetBytes(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]), 'broken.xlsx')).toEqual({ ok: false, error: 'BAD_FILE' });
    expect(await parseSpreadsheetBytes(new Uint8Array(0), 'e.csv')).toEqual({ ok: false, error: 'EMPTY_FILE' });
    const csv = await parseSpreadsheetBytes(enc.encode('code,qty\nA,1\n'), 'stock.csv');
    expect(csv).toEqual({ ok: true, rows: [['code', 'qty'], ['A', '1']] });
  });
});
