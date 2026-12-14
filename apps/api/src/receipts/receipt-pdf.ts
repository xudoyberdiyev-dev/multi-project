import { Currency, Locale, PaymentMethod } from '@prisma/client';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import PDFDocument from 'pdfkit';
import { localize } from '../common/i18n/translit';
import { BUSINESS_TZ } from '../common/time/tashkent';
import { formatSmsAmount } from '../sms/sms-template';

/** Chek o'lchami: 58 mm va 80 mm lenta yoki A4 nakladnoy (FR-SAV-12, S-26). */
export const RECEIPT_FORMATS = ['58', '80', 'a4'] as const;
export type ReceiptFormat = (typeof RECEIPT_FORMATS)[number];

export type ReceiptKind = 'SALE' | 'SALE_RETURN' | 'EXCHANGE' | 'CUSTOMER_PAYMENT';

export interface ReceiptLine {
  name: string;
  size: string;
  quantity: number;
  /** Miqdor birligi: to'liq qadoq, juft (qadoqli tovar) yoki dona. */
  unit: 'qadoq' | 'juft' | 'dona';
  unitPrice: string;
  discount: string;
  amount: string;
  /** Almashtirishda qaytgan tovar. */
  incoming: boolean;
}

export interface ReceiptData {
  kind: ReceiptKind;
  number: string;
  documentDate: Date;
  cancelled: boolean;
  company: { name: string; phone: string | null; address: string | null; logo: Buffer | null };
  location: string | null;
  customer: { name: string; phone: string | null } | null;
  currency: Currency;
  lines: ReceiptLine[];
  subtotal: string;
  discountTotal: string;
  total: string;
  payments: { method: PaymentMethod; currency: Currency; amount: string }[];
  /** Shu hujjatdagi nasiya (savdo). */
  debt: string | null;
  /** Mijozning shu hujjatdan keyingi balansi (Sprint 3 qoidasi). */
  balances: { currency: Currency; debt: string; advance: string }[];
  note: string | null;
}

export interface RenderOptions {
  format: ReceiptFormat;
  locale: Locale;
  /** Testlar uchun: oqimlarni siqmaslik (matnni tekshirish oson). */
  compress?: boolean;
}

/** DejaVu Sans 2.37 (Bitstream Vera litsenziyasi, assets/fonts/LICENSE.txt) — lotin va kirill. */
export const FONT_DIR = join(__dirname, '..', '..', 'assets', 'fonts');
const FONT = join(FONT_DIR, 'DejaVuSans.ttf');
const FONT_BOLD = join(FONT_DIR, 'DejaVuSans-Bold.ttf');

const MM = 72 / 25.4;
const ROLL_WIDTH: Record<'58' | '80', number> = { '58': 58 * MM, '80': 80 * MM };

const TITLES: Record<ReceiptKind, { roll: string; a4: string }> = {
  SALE: { roll: 'Savdo cheki', a4: 'Nakladnoy' },
  SALE_RETURN: { roll: 'Qaytarish cheki', a4: 'Qaytarish nakladnoyi' },
  EXCHANGE: { roll: 'Almashtirish cheki', a4: 'Almashtirish nakladnoyi' },
  CUSTOMER_PAYMENT: { roll: "To'lov cheki", a4: "To'lov kvitansiyasi" },
};

const METHODS: Record<PaymentMethod, string> = {
  CASH: 'Naqd',
  CARD: 'Karta',
  CLICK_PAYME: 'Click/Payme',
};

const dateTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: BUSINESS_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/** Toshkent vaqti: `DD.MM.YYYY HH:MM`. */
export function printDateTime(at: Date): string {
  const parts = Object.fromEntries(dateTime.formatToParts(at).map((p) => [p.type, p.value]));
  return `${parts.day}.${parts.month}.${parts.year} ${parts.hour}:${parts.minute}`;
}

/** Chekdagi summa: minglar bo'sh joy bilan, valyuta bilan. */
function amount(value: string, currency: Currency, locale: Locale): string {
  const cur = currency === Currency.UZS ? localize("so'm", locale) : 'USD';
  return `${formatSmsAmount(value)} ${cur}`;
}

function isImage(buf: Buffer | null): buf is Buffer {
  if (!buf || buf.length < 4) return false;
  const png = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const jpeg = buf[0] === 0xff && buf[1] === 0xd8;
  return png || jpeg;
}

function fontsAvailable(): void {
  if (!existsSync(FONT) || !existsSync(FONT_BOLD)) {
    throw new Error(`receipt fonts not found in ${FONT_DIR}`);
  }
}

function collect(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
}

/** Chek yoki nakladnoy PDF (lotin yoki kirill yorliqlar; foydalanuvchi ma'lumotlari o'zgarmaydi). */
export async function renderReceiptPdf(data: ReceiptData, opts: RenderOptions): Promise<Buffer> {
  fontsAvailable();
  if (opts.format === 'a4') return renderA4(data, opts);
  const width = ROLL_WIDTH[opts.format];
  // 1-o'tish: balandlikni o'lchash (lenta uzunligi mazmunga teng bo'lishi uchun).
  const height = (await renderRoll(data, opts, width, 20_000, true)) as number;
  const final = await renderRoll(data, opts, width, Math.ceil(height), false);
  return final as Buffer;
}

function newDoc(
  size: [number, number] | 'A4',
  margin: number,
  opts: RenderOptions,
  data: ReceiptData,
): PDFKit.PDFDocument {
  const doc = new PDFDocument({
    size,
    margin,
    compress: opts.compress ?? true,
    autoFirstPage: true,
    info: { Title: `${data.number}`, Producer: 'Multishop', Creator: 'Multishop' },
  });
  doc.registerFont('Regular', FONT);
  doc.registerFont('Bold', FONT_BOLD);
  doc.font('Regular');
  return doc;
}

async function renderRoll(
  data: ReceiptData,
  opts: RenderOptions,
  width: number,
  height: number,
  measure: boolean,
): Promise<number | Buffer> {
  const narrow = opts.format === '58';
  const margin = narrow ? 6 : 9;
  const base = narrow ? 7 : 8.5;
  const doc = newDoc([width, height], margin, opts, data);
  const done = measure ? null : collect(doc);
  const L = (t: string) => localize(t, opts.locale);
  const inner = width - margin * 2;
  const money = (v: string, c: Currency = data.currency) => amount(v, c, opts.locale);

  const center = (text: string, size = base, bold = false) => {
    doc.font(bold ? 'Bold' : 'Regular').fontSize(size);
    doc.text(text, margin, doc.y, { width: inner, align: 'center' });
  };
  const left = (text: string, size = base, bold = false) => {
    doc.font(bold ? 'Bold' : 'Regular').fontSize(size);
    doc.text(text, margin, doc.y, { width: inner });
  };
  const row = (l: string, r: string, bold = false) => {
    doc.font(bold ? 'Bold' : 'Regular').fontSize(base);
    const rw = Math.min(doc.widthOfString(r) + 2, inner * 0.6);
    const y = doc.y;
    const lh = doc.heightOfString(l, { width: inner - rw - 4 });
    doc.text(l, margin, y, { width: inner - rw - 4 });
    doc.text(r, margin + inner - rw, y, { width: rw, align: 'right' });
    doc.y = y + Math.max(lh, doc.currentLineHeight(true));
  };
  const rule = () => {
    const y = doc.y + 2;
    doc
      .moveTo(margin, y)
      .lineTo(width - margin, y)
      .dash(1.5, { space: 1.5 })
      .lineWidth(0.5);
    doc.stroke().undash();
    doc.y = y + 3;
  };

  if (isImage(data.company.logo)) {
    try {
      const maxW = inner * 0.6;
      const maxH = narrow ? 36 : 48;
      doc.image(data.company.logo, margin + (inner - maxW) / 2, doc.y, {
        fit: [maxW, maxH],
        align: 'center',
      });
      doc.y += maxH + 3;
    } catch {
      // Buzilgan rasm — chek logosiz chiqadi.
    }
  }
  center(data.company.name, base + 2, true);
  if (data.company.address) center(data.company.address, base - 0.5);
  if (data.company.phone) center(data.company.phone, base - 0.5);
  rule();
  center(L(TITLES[data.kind].roll), base + 1, true);
  center(`№ ${data.number}`);
  center(printDateTime(data.documentDate));
  if (data.cancelled) center(L('BEKOR QILINGAN'), base + 2, true);
  if (data.location) left(`${L('Joy')}: ${data.location}`);
  if (data.customer) {
    left(`${L('Mijoz')}: ${data.customer.name}`);
    if (data.customer.phone) left(`${L('Telefon')}: ${data.customer.phone}`);
  }

  if (data.lines.length) {
    rule();
    for (const line of data.lines) {
      const size = line.size ? ` (${line.size})` : '';
      const mark = data.kind === 'EXCHANGE' ? `${L(line.incoming ? 'Qaytdi' : 'Berildi')}: ` : '';
      left(`${mark}${line.name}${size}`, base, true);
      const unit = L(line.unit);
      row(
        `${line.quantity} ${unit} × ${formatSmsAmount(line.unitPrice)}`,
        formatSmsAmount(line.amount),
      );
      if (Number(line.discount) > 0)
        row(`  ${L('Chegirma')}`, `-${formatSmsAmount(line.discount)}`);
    }
  }
  rule();
  if (data.kind === 'SALE' && Number(data.discountTotal) > 0) {
    row(L('Chegirmagacha'), money(data.subtotal));
    row(L('Chegirma'), `-${money(data.discountTotal)}`);
  }
  row(L('Jami'), money(data.total), true);
  for (const p of data.payments) row(L(METHODS[p.method]), money(p.amount, p.currency));
  if (data.debt && Number(data.debt) > 0) row(L('Nasiya'), money(data.debt));
  if (data.balances.length) {
    rule();
    for (const b of data.balances) {
      row(L('Mijoz qarzi'), money(b.debt, b.currency), true);
      if (Number(b.advance) > 0) row(L('Avans'), money(b.advance, b.currency));
    }
  }
  if (data.note) left(`${L('Izoh')}: ${data.note}`, base - 0.5);
  rule();
  center(L('Xaridingiz uchun rahmat!'));

  const used = doc.y + margin;
  doc.end();
  if (measure) return used;
  return (await done) as Buffer;
}

async function renderA4(data: ReceiptData, opts: RenderOptions): Promise<Buffer> {
  const margin = 40;
  const doc = newDoc('A4', margin, opts, data);
  const done = collect(doc);
  const L = (t: string) => localize(t, opts.locale);
  const pageW = doc.page.width;
  const inner = pageW - margin * 2;
  const bottom = () => doc.page.height - margin;
  const money = (v: string, c: Currency = data.currency) => amount(v, c, opts.locale);

  // Sarlavha: logo chapda, kompaniya o'ngda.
  const top = doc.y;
  let headerBottom = top;
  if (isImage(data.company.logo)) {
    try {
      doc.image(data.company.logo, margin, top, { fit: [120, 60] });
      headerBottom = top + 60;
    } catch {
      // logosiz
    }
  }
  doc
    .font('Bold')
    .fontSize(14)
    .text(data.company.name, margin + 140, top, {
      width: inner - 140,
      align: 'right',
    });
  doc.font('Regular').fontSize(9);
  if (data.company.address) doc.text(data.company.address, { width: inner - 140, align: 'right' });
  if (data.company.phone) doc.text(data.company.phone, { width: inner - 140, align: 'right' });
  doc.y = Math.max(doc.y, headerBottom) + 14;

  doc.font('Bold').fontSize(13);
  doc.text(`${L(TITLES[data.kind].a4)} № ${data.number}`, margin, doc.y, { width: inner });
  doc.font('Regular').fontSize(10);
  doc.text(`${L('Sana')}: ${printDateTime(data.documentDate)}`);
  if (data.cancelled) doc.font('Bold').text(L('BEKOR QILINGAN')).font('Regular');
  if (data.location) doc.text(`${L('Joy')}: ${data.location}`);
  if (data.customer) {
    doc.text(
      `${L('Mijoz')}: ${data.customer.name}${data.customer.phone ? `, ${data.customer.phone}` : ''}`,
    );
  }
  doc.moveDown(0.8);

  // Jadval.
  const cols = [
    { key: 'n', title: '№', w: 24, align: 'left' as const },
    { key: 'name', title: 'Tovar', w: 0, align: 'left' as const },
    { key: 'size', title: "O'lcham", w: 50, align: 'left' as const },
    { key: 'qty', title: 'Miqdor', w: 62, align: 'right' as const },
    { key: 'price', title: 'Narx', w: 72, align: 'right' as const },
    { key: 'disc', title: 'Chegirma', w: 62, align: 'right' as const },
    { key: 'sum', title: 'Summa', w: 78, align: 'right' as const },
  ];
  const fixed = cols.reduce((s, c) => s + c.w, 0);
  cols[1].w = inner - fixed;
  const pad = 3;

  const drawRow = (cells: string[], bold: boolean) => {
    doc.font(bold ? 'Bold' : 'Regular').fontSize(9);
    const h =
      Math.max(...cells.map((c, i) => doc.heightOfString(c, { width: cols[i].w - pad * 2 }))) +
      pad * 2;
    if (doc.y + h > bottom()) {
      doc.addPage();
      doc.y = margin;
    }
    const y = doc.y;
    let x = margin;
    cells.forEach((c, i) => {
      doc.text(c, x + pad, y + pad, { width: cols[i].w - pad * 2, align: cols[i].align });
      x += cols[i].w;
    });
    doc.lineWidth(0.5).rect(margin, y, inner, h).stroke();
    doc.y = y + h;
  };

  if (data.lines.length) {
    drawRow(
      cols.map((c) => L(c.title)),
      true,
    );
    data.lines.forEach((l, i) => {
      const mark = data.kind === 'EXCHANGE' ? `${L(l.incoming ? 'Qaytdi' : 'Berildi')}: ` : '';
      drawRow(
        [
          String(i + 1),
          `${mark}${l.name}`,
          l.size,
          `${l.quantity} ${L(l.unit)}`,
          formatSmsAmount(l.unitPrice),
          Number(l.discount) > 0 ? formatSmsAmount(l.discount) : '',
          formatSmsAmount(l.amount),
        ],
        false,
      );
    });
    doc.moveDown(0.6);
  }

  const total = (label: string, value: string, bold = false) => {
    doc.font(bold ? 'Bold' : 'Regular').fontSize(10);
    if (doc.y + 16 > bottom()) {
      doc.addPage();
      doc.y = margin;
    }
    const y = doc.y;
    doc.text(label, margin + inner - 330, y, { width: 180, align: 'right' });
    doc.text(value, margin + inner - 145, y, { width: 145, align: 'right' });
    doc.y = y + 15;
  };
  if (data.kind === 'SALE' && Number(data.discountTotal) > 0) {
    total(L('Chegirmagacha'), money(data.subtotal));
    total(L('Chegirma'), `-${money(data.discountTotal)}`);
  }
  total(L('Jami'), money(data.total), true);
  for (const p of data.payments) total(L(METHODS[p.method]), money(p.amount, p.currency));
  if (data.debt && Number(data.debt) > 0) total(L('Nasiya'), money(data.debt));
  for (const b of data.balances) {
    total(L('Mijoz qarzi'), money(b.debt, b.currency), true);
    if (Number(b.advance) > 0) total(L('Avans'), money(b.advance, b.currency));
  }
  if (data.note) {
    doc.moveDown(0.5).font('Regular').fontSize(9);
    doc.text(`${L('Izoh')}: ${data.note}`, margin, doc.y, { width: inner });
  }

  // Imzo joylari (qog'ozda qo'lda imzolanadi).
  if (doc.y + 60 > bottom()) doc.addPage();
  doc.y += 30;
  const y = doc.y;
  doc.font('Regular').fontSize(10);
  doc.text(`${L('Topshirdi')}: ____________________`, margin, y, { width: inner / 2 });
  doc.text(`${L('Qabul qildi')}: ____________________`, margin + inner / 2, y, {
    width: inner / 2,
    align: 'right',
  });

  doc.end();
  return done;
}
