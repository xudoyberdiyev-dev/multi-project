import { Locale } from '@prisma/client';
import { RECEIPT_FORMATS, ReceiptData, renderReceiptPdf } from './receipt-pdf';

const data: ReceiptData = {
  kind: 'SALE',
  number: 'SV-2026-000001',
  documentDate: new Date('2026-12-14T09:30:00.000Z'),
  cancelled: false,
  company: {
    name: 'Мульти шоп',
    phone: '+998 90 123 45 67',
    address: 'Тошкент, Чорсу',
    logo: null,
  },
  location: "Do'kon 1",
  customer: { name: 'Жасур Каримов', phone: '+998901112233' },
  currency: 'UZS',
  lines: [
    {
      name: 'Кроссовка KR-1 қора',
      size: '',
      quantity: 2,
      unit: 'qadoq',
      unitPrice: '150000.00',
      discount: '10000.00',
      amount: '290000.00',
      incoming: false,
    },
    {
      name: "Ko'rpa",
      size: '1.5',
      quantity: 1,
      unit: 'dona',
      unitPrice: '250000.00',
      discount: '0.00',
      amount: '250000.00',
      incoming: false,
    },
  ],
  subtotal: '550000.00',
  discountTotal: '15000.00',
  total: '535000.00',
  payments: [
    { method: 'CASH', currency: 'UZS', amount: '300000.00' },
    { method: 'CARD', currency: 'USD', amount: '10.00' },
  ],
  debt: '107000.00',
  balances: [{ currency: 'UZS', debt: '107000.00', advance: '0.00' }],
  note: 'Изоҳ',
};

/** PDF ichidagi ToUnicode xaritasidan matndagi belgilar kodlari. */
function unicodeHex(pdf: Buffer): string {
  return pdf.toString('latin1').toUpperCase();
}

describe('receipt PDF (FR-SAV-12)', () => {
  it.each(RECEIPT_FORMATS)(
    'renders a valid %s PDF with an embedded Cyrillic font',
    async (format) => {
      const pdf = await renderReceiptPdf(data, { format, locale: Locale.UZ_LATN, compress: false });
      const text = pdf.toString('latin1');
      expect(text.startsWith('%PDF-')).toBe(true);
      expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
      expect(text).toContain('DejaVuSans');
      // Ж (0416), у (0443), ш (0448), ҳ (04B3) — kirill harflari shriftga kiritilgan.
      for (const code of ['0416', '0443', '0448', '04B3']) expect(unicodeHex(pdf)).toContain(code);
    },
  );

  it('roll receipts use the roll width; A4 is A4', async () => {
    const width = async (format: (typeof RECEIPT_FORMATS)[number]) => {
      const pdf = await renderReceiptPdf(data, { format, locale: Locale.UZ_LATN, compress: false });
      const m = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(pdf.toString('latin1'));
      return m ? [Number(m[1]), Number(m[2])] : null;
    };
    const [w58] = (await width('58'))!;
    const [w80, h80] = (await width('80'))!;
    expect(Math.round(w58)).toBe(164);
    expect(Math.round(w80)).toBe(227);
    expect(h80).toBeLessThan(2000);
    expect((await width('a4'))!.map(Math.round)).toEqual([595, 842]);
  });

  it('renders Cyrillic labels, a cancelled mark, many lines and other kinds without throwing', async () => {
    const many = { ...data, lines: Array.from({ length: 80 }, () => data.lines[0]) };
    for (const kind of ['SALE_RETURN', 'EXCHANGE', 'CUSTOMER_PAYMENT'] as const) {
      for (const format of RECEIPT_FORMATS) {
        const pdf = await renderReceiptPdf(
          { ...many, kind, cancelled: true },
          { format, locale: Locale.UZ_CYRL },
        );
        expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
        expect(pdf.length).toBeGreaterThan(1000);
      }
    }
  });
});
