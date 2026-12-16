import {
  barcodeCandidates,
  upcAToUpcE,
  isBarcode,
  isValidGtin,
  normalizeBarcode,
  upcEToUpcA,
  validateBarcode,
} from './barcode';

/** Bir xil jadval API nusxasida ham ishlatiladi (apps/api/src/catalog/barcodes/barcode-rules.spec.ts). */
export const BARCODE_VECTORS: [string, string | null][] = [
  ['4006381333931', 'EAN13'],
  ['5901234123457', 'EAN13'],
  ['96385074', 'EAN8'],
  ['036000291452', 'UPCA'],
  ['04252614', 'UPCE'],
  ['10012345678902', 'GTIN14'],
  ['  4006381333931\r\n', 'EAN13'],
  ['4006381333932', null], // nazorat raqami xato
  ['96385075', null],
  ['036000291453', null],
  ['ABC-123', 'INTERNAL'],
  ['abc-123', 'INTERNAL'],
  ['123456', 'INTERNAL'], // 6 raqam — GTIN emas, ichki kod
  ['1234567890', 'INTERNAL'],
  ['ABC', null], // juda qisqa
  ['A'.repeat(33), null], // juda uzun
  ['AB_12', null], // ruxsat etilmagan belgi
  ['ЯБ-12', null],
  ['', null],
];

describe('barcode rules', () => {
  it.each(BARCODE_VECTORS)('%j → %s', (raw, kind) => {
    const r = validateBarcode(raw);
    expect(r.ok ? r.kind : null).toBe(kind);
    expect(isBarcode(raw)).toBe(kind !== null);
  });

  it('normalizes whitespace and case', () => {
    expect(normalizeBarcode(' ab-12 \n')).toBe('AB-12');
    expect(validateBarcode(' ab 12 ')).toEqual({ ok: true, code: 'AB12', kind: 'INTERNAL' });
  });

  it('reports the error kind', () => {
    expect(validateBarcode('  ')).toMatchObject({ ok: false, error: 'EMPTY' });
    expect(validateBarcode('4006381333932')).toMatchObject({ ok: false, error: 'CHECK_DIGIT' });
    expect(validateBarcode('AB')).toMatchObject({ ok: false, error: 'FORMAT' });
  });

  it('computes the GTIN check digit', () => {
    expect(isValidGtin('4006381333931')).toBe(true);
    expect(isValidGtin('00000096385074')).toBe(true); // nollar bilan to'ldirish nazoratni buzmaydi
    expect(isValidGtin('4006381333930')).toBe(false);
    expect(isValidGtin('12a4')).toBe(false);
  });

  it('expands UPC-E to UPC-A', () => {
    expect(upcEToUpcA('04252614')).toBe('042100005264');
    expect(upcEToUpcA('01234565')).toBe('012345000065');
    expect(upcEToUpcA('02345673')).toBe('023456000073');
    expect(upcEToUpcA('01234537')).toBe('012300000457');
    expect(upcEToUpcA('01234548')).toBe('012340000058');
    expect(upcEToUpcA('03456784')).toBe('034567000084');
    expect(upcEToUpcA('21234565')).toBeNull();
  });

  it('compresses UPC-A to every UPC-E form that expands back', () => {
    expect(upcAToUpcE('042100005264')).toEqual(['04252614']);
    expect(upcAToUpcE('036000291452')).toEqual([]);
    for (const e of ['01234565', '01234537', '01234548', '03456784', '04252614']) {
      const a = upcEToUpcA(e)!;
      expect(upcAToUpcE(a)).toContain(e);
      for (const back of upcAToUpcE(a)) expect(upcEToUpcA(back)).toBe(a);
    }
    expect(upcAToUpcE('012000000053').length).toBeGreaterThan(1); // bir necha qoida bir xil UPC-A beradi
  });

  it('lists equivalent forms for lookup', () => {
    expect(barcodeCandidates('036000291452')).toEqual([
      '036000291452',
      '00036000291452',
      '0036000291452',
    ]);
    // iOS UPC-A ni EAN-13 qilib beradi
    expect(barcodeCandidates('0036000291452')).toContain('036000291452');
    // UPC-E ↔ UPC-A
    expect(barcodeCandidates('04252614')).toContain('042100005264');
    expect(barcodeCandidates('042100005264')).toContain('04252614');
    expect(barcodeCandidates('0042100005264')).toContain('04252614');
    // 8 raqam ham EAN-8, ham UPC-E bo'lsa — ikkala talqin
    expect(barcodeCandidates('01234565')).toEqual(
      expect.arrayContaining(['01234565', '012345000065']),
    );
    expect(barcodeCandidates('ab-12')).toEqual(['AB-12']);
    expect(barcodeCandidates('4006381333932')).toEqual([]);
  });
});
