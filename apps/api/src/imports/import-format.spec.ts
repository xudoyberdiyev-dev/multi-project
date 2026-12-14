import ExcelJS from 'exceljs';
import { BusinessError } from '../common/errors/business-error';
import { buildTemplate, detectSection, parseCsvTable, parseImportFile } from './import-format';
import { parseDate, parseMoney, parsePhone } from './import-plan';

describe('import parsing (FR-TIZ-09)', () => {
  it('parses CSV with ; or , separators, quotes, BOM and CRLF', () => {
    expect(parseCsvTable('﻿Ism;Qarz\r\n"Ali; aka";"1 000"\r\nVali;2\n')).toEqual([
      ['Ism', 'Qarz'],
      ['Ali; aka', '1 000'],
      ['Vali', '2'],
    ]);
    expect(parseCsvTable('a,b\n"x ""q""",\n')).toEqual([
      ['a', 'b'],
      ['x "q"', ''],
    ]);
    expect(() => parseCsvTable('a,"b')).toThrow(BusinessError);
  });

  it('parses money, phones and dates', () => {
    expect(parseMoney('150 000,50')).toBe('150000.50');
    expect(parseMoney('')).toBe('0');
    expect(parseMoney('-5')).toBeNull();
    expect(parseMoney('abc')).toBeNull();
    expect(parsePhone('90 123 45 67')).toBe('+998901234567');
    expect(parsePhone('998901234567')).toBe('+998901234567');
    expect(parsePhone('')).toBeNull();
    expect(parsePhone('12')).toBe(false);
    expect(parseDate('31.12.2026')).toBe('2026-12-31');
    expect(parseDate('2026-02-30')).toBe(false);
    expect(parseDate('')).toBeNull();
  });

  it('detects sections by sheet name or headers (any order, aliases)', () => {
    expect(detectSection(['Qarz', 'Ism'])?.name).toBe('customers');
    expect(detectSection(['x'], 'Qoldiq')?.name).toBe('stock');
    expect(detectSection(['Nomi', 'Qarz'])?.name).toBe('suppliers');
    expect(detectSection(['foo'])).toBeUndefined();
  });

  it('templates round-trip: xlsx has 3 sections + instructions, CSV has a header', async () => {
    const xlsx = await buildTemplate('xlsx', 'stock');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsx as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      'Qoldiq',
      'Mijozlar',
      'Yetkazib beruvchilar',
      "Yo'riqnoma",
    ]);
    const csv = (await buildTemplate('csv', 'customers')).toString('utf8');
    expect(csv.startsWith('﻿Ism')).toBe(true);
    // Bo'sh shablon — ma'lumot qatori yo'q.
    await expect(parseImportFile(xlsx)).rejects.toThrow(BusinessError);
    const parsed = await parseImportFile(Buffer.from(`${csv}Ali,901234567,,,1000,,\n`));
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]).toMatchObject({ section: 'customers', row: 2 });
  });

  it('rejects files that are not CSV/xlsx templates', async () => {
    await expect(parseImportFile(Buffer.alloc(0))).rejects.toThrow(BusinessError);
    await expect(parseImportFile(Buffer.from('foo,bar\n1,2\n'))).rejects.toThrow(BusinessError);
    await expect(parseImportFile(Buffer.from([0x50, 0x4b, 3, 4, 0, 0]))).rejects.toThrow(
      BusinessError,
    );
  });
});
