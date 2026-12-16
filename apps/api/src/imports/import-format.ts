import ExcelJS from 'exceljs';
import { BusinessError } from '../common/errors/business-error';

/**
 * Boshlang'ich qoldiq importi shabloni (FR-TIZ-09, eski dastur formati noma'lum — Excel/CSV yo'li).
 * Uch bo'lim: qoldiq, mijozlar qarzi, yetkazib beruvchilar qarzi. Ustunlar sarlavha bo'yicha
 * topiladi (tartib muhim emas); bo'lim varaq nomi yoki sarlavhalaridan aniqlanadi.
 */
export type SectionName = 'stock' | 'customers' | 'suppliers';

export interface ColumnDef {
  key: string;
  title: string;
  required: boolean;
  aliases: string[];
  hint: string;
}

export interface SectionDef {
  name: SectionName;
  sheet: string;
  columns: ColumnDef[];
}

const c = (
  key: string,
  title: string,
  required: boolean,
  hint: string,
  aliases: string[] = [],
) => ({
  key,
  title,
  required,
  hint,
  aliases,
});

export const SECTIONS: SectionDef[] = [
  {
    name: 'stock',
    sheet: 'Qoldiq',
    columns: [
      c('location', 'Joy', true, "Ombor yoki do'kon nomi (tizimdagi kabi)", [
        'location',
        'joylashuv',
      ]),
      c('article', 'Artikul', true, 'Tovar artikuli', ['article', 'model']),
      c('color', 'Rang', false, "Tovar rangi (tizimdagi kabi; bo'lmasa bo'sh)", ['color']),
      c('form', 'Shakl', true, "QADOQ — to'liq qadoq, OCHIQ — ochiq qadoqdagi juft, DONA — dona", [
        'form',
        'holat',
      ]),
      c('size', "O'lcham", false, "OCHIQ va DONA uchun majburiy; QADOQ uchun bo'sh", ['size']),
      c('quantity', 'Miqdor', true, 'QADOQ — qadoqlar soni, boshqalarida juft/dona', [
        'quantity',
        'soni',
      ]),
      c('cost', 'Tannarx', true, 'QADOQ — bitta qadoq tannarxi, boshqalarida bitta juft/dona', [
        'cost',
        'narx',
      ]),
      c('currency', 'Valyuta', false, "UZS yoki USD (bo'sh — UZS)", ['currency']),
    ],
  },
  {
    name: 'customers',
    sheet: 'Mijozlar',
    columns: [
      c('name', 'Ism', true, 'Mijoz ismi yoki nomi', ['name', 'mijoz', 'fio']),
      c('phone', 'Telefon', false, '+998901234567 yoki 901234567', ['phone']),
      c('type', 'Turi', false, "Ulgurji yoki Chakana (bo'sh — Chakana)", ['type']),
      c('currency', 'Valyuta', false, "UZS yoki USD (bo'sh — UZS)", ['currency']),
      c('debt', 'Qarz', false, 'Mijozning bizga qarzi', ['debt']),
      c('advance', 'Avans', false, "Mijoz oldindan to'lagan summa", ['advance']),
      c(
        'dueDate',
        'Muddat',
        false,
        "Qarz muddati: 2026-12-31 yoki 31.12.2026 (bo'sh — muddatsiz)",
        ['duedate', 'tolovmuddati'],
      ),
    ],
  },
  {
    name: 'suppliers',
    sheet: 'Yetkazib beruvchilar',
    columns: [
      c('name', 'Nomi', true, 'Yetkazib beruvchi nomi', ['name', 'yetkazibberuvchi']),
      c('phone', 'Telefon', false, '+998901234567 yoki 901234567', ['phone']),
      c('currency', 'Valyuta', false, "UZS yoki USD (bo'sh — UZS)", ['currency']),
      c('debt', 'Qarz', true, 'Bizning qarzimiz', ['debt', 'qarzimiz']),
    ],
  },
];

export const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 20_000;

/** Qator yoki sarlavha xatosi (`row` — fayldagi qator raqami). */
export interface ImportIssue {
  sheet: string;
  row: number;
  field: string | null;
  message: string;
}

export interface ParsedImport {
  rows: RawRow[];
  /** Sarlavhada yo'q majburiy ustunlar. */
  issues: ImportIssue[];
}

export interface RawRow {
  section: SectionName;
  sheet: string;
  /** Fayldagi qator raqami (sarlavha — 1-qator). */
  row: number;
  values: Record<string, string>;
}

/** Sarlavha/varaq nomini solishtirish uchun: kichik harf, tutuq belgilari va bo'shliqlarsiz. */
export function normalizeHeader(s: string): string {
  return s
    .toLowerCase()
    .replace(/[‘’ʻʼ'`"]/g, '')
    .replace(/[\s_\-.]+/g, '');
}

function columnFor(section: SectionDef, header: string): ColumnDef | undefined {
  const h = normalizeHeader(header);
  if (!h) return undefined;
  return section.columns.find(
    (col) =>
      normalizeHeader(col.title) === h ||
      normalizeHeader(col.key) === h ||
      col.aliases.some((a) => normalizeHeader(a) === h),
  );
}

/** Sarlavhalarga qarab bo'lim: majburiy ustunlarning hammasi bor bo'lgan birinchi bo'lim. */
export function detectSection(headers: string[], sheetName?: string): SectionDef | undefined {
  if (sheetName) {
    const byName = SECTIONS.find((s) => normalizeHeader(s.sheet) === normalizeHeader(sheetName));
    if (byName) return byName;
  }
  return SECTIONS.find((s) =>
    s.columns
      .filter((col) => col.required)
      .every((col) => headers.some((h) => columnFor(s, h) === col)),
  );
}

function invalid(detail: string): BusinessError {
  return new BusinessError('FILE_INVALID', detail);
}

/** Bitta jadval (varaq yoki CSV): sarlavha + qatorlar → `RawRow`. */
function tableRows(
  section: SectionDef,
  sheet: string,
  table: string[][],
  into: ParsedImport,
): void {
  const [header, ...rest] = table;
  const mapping = header.map((h) => columnFor(section, h)?.key ?? null);
  for (const col of section.columns) {
    if (col.required && !mapping.includes(col.key)) {
      into.issues.push({
        sheet,
        row: 1,
        field: col.key,
        message: `"${col.title}" ustuni topilmadi`,
      });
    }
  }
  const out = into.rows;
  rest.forEach((cells, i) => {
    if (cells.every((v) => !v.trim())) return;
    const values: Record<string, string> = {};
    mapping.forEach((key, j) => {
      if (key) values[key] = (cells[j] ?? '').trim();
    });
    out.push({ section: section.name, sheet, row: i + 2, values });
  });
}

/** Excel katakchasi → matn (formula natijasi, sana, boy matn). */
export function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'number') return Number.isInteger(value) ? String(value) : String(value);
  if (typeof value === 'string') return value;
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'object') {
    if ('result' in value) return cellText(value.result as ExcelJS.CellValue);
    if ('richText' in value) return value.richText.map((r) => r.text).join('');
    if ('text' in value && typeof value.text === 'string') return value.text;
  }
  return '';
}

async function parseXlsx(buf: Buffer, out: ParsedImport): Promise<void> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buf as unknown as ExcelJS.Buffer);
  } catch {
    throw invalid('The file is not a readable .xlsx workbook');
  }
  for (const ws of wb.worksheets) {
    const table: string[][] = [];
    const width = ws.columnCount;
    ws.eachRow({ includeEmpty: true }, (row, n) => {
      const cells: string[] = [];
      for (let j = 1; j <= width; j += 1) cells.push(cellText(row.getCell(j).value));
      table[n - 1] = cells;
    });
    for (let i = 0; i < table.length; i += 1) table[i] ??= [];
    if (!table.length || table[0].every((h) => !h.trim())) continue;
    const section = detectSection(table[0], ws.name);
    if (!section) continue;
    tableRows(section, ws.name, table, out);
  }
}

/** RFC 4180 CSV (vergul yoki nuqta-vergul; qo'shtirnoq ichida ajratgich va yangi qator). */
export function parseCsvTable(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const firstLine = src.split(/\r?\n/, 1)[0] ?? '';
  const sep =
    (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (quoted) throw invalid('Unterminated quoted field in CSV');
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function parseCsv(buf: Buffer, out: ParsedImport): void {
  const text = buf.toString('utf8');
  if (text.includes('\u0000')) throw invalid('The file is not a text CSV');
  const table = parseCsvTable(text);
  if (!table.length) throw invalid('The CSV file is empty');
  const section = detectSection(table[0]);
  if (!section) {
    throw invalid('CSV headers do not match any template section (stock, customers, suppliers)');
  }
  tableRows(section, section.sheet, table, out);
}

const isZip = (buf: Buffer) => buf.length > 4 && buf[0] === 0x50 && buf[1] === 0x4b;

/** Faylni o'qiydi: xlsx (ZIP imzosi) yoki CSV. O'qib bo'lmasa — 409 FILE_INVALID. */
export async function parseImportFile(buf: Buffer): Promise<ParsedImport> {
  if (!buf.length) throw invalid('The file is empty');
  const out: ParsedImport = { rows: [], issues: [] };
  if (isZip(buf)) await parseXlsx(buf, out);
  else parseCsv(buf, out);
  if (!out.rows.length && !out.issues.length) {
    throw invalid('No data rows found in template sections');
  }
  if (out.rows.length > MAX_IMPORT_ROWS) {
    throw invalid(`Too many rows: ${out.rows.length} (max ${MAX_IMPORT_ROWS})`);
  }
  return out;
}

function csvEscape(v: string): string {
  return /[",;\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** Shablon: xlsx (uch varaq + yo'riqnoma) yoki bitta bo'lim CSV (faqat sarlavha). */
export async function buildTemplate(format: 'xlsx' | 'csv', section: SectionName): Promise<Buffer> {
  if (format === 'csv') {
    const def = SECTIONS.find((s) => s.name === section) ?? SECTIONS[0];
    return Buffer.from(`\uFEFF${def.columns.map((col) => csvEscape(col.title)).join(',')}\r\n`);
  }
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Multishop';
  for (const def of SECTIONS) {
    const ws = wb.addWorksheet(def.sheet);
    ws.addRow(def.columns.map((col) => col.title));
    ws.getRow(1).font = { bold: true };
    def.columns.forEach((col, i) => {
      ws.getColumn(i + 1).width = Math.max(12, col.title.length + 4);
      ws.getCell(1, i + 1).note = col.hint;
    });
    ws.views = [{ state: 'frozen', ySplit: 1 }];
  }
  const help = wb.addWorksheet("Yo'riqnoma");
  help.getColumn(1).width = 24;
  help.getColumn(2).width = 22;
  help.getColumn(3).width = 80;
  help.addRow(['Varaq', 'Ustun', 'Izoh']).font = { bold: true };
  for (const def of SECTIONS) {
    for (const col of def.columns) {
      help.addRow([def.sheet, `${col.title}${col.required ? ' *' : ''}`, col.hint]);
    }
  }
  help.addRow([]);
  help.addRow(['', '', "* — majburiy ustun. Bo'sh qatorlar o'tkazib yuboriladi."]);
  help.addRow(['', '', 'Summalar: 150000 yoki 150 000,50. Sanalar: 2026-12-31 yoki 31.12.2026.']);
  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out as ArrayBuffer);
}
