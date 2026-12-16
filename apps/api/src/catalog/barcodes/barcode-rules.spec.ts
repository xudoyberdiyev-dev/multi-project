import * as shared from '../../../../../packages/shared/src/barcode';
import * as api from './barcode-rules';

/**
 * API nusxasi packages/shared dagi qoidalar bilan bir xil ishlashi kerak (web/mobil oldindan
 * tekshiradi, API — yakuniy). Tasodifiy va chegaraviy kirishlar bilan solishtiriladi.
 */
describe('barcode rules (API copy)', () => {
  const inputs = [
    '4006381333931',
    '4006381333932',
    '5901234123457',
    '96385074',
    '01234565',
    '04252614',
    '036000291452',
    '0036000291452',
    '10012345678902',
    '00012345600012',
    ' 4006381333931\r\n',
    'abc-123',
    'ABC',
    'A'.repeat(32),
    'A'.repeat(33),
    'AB_12',
    '123456',
    '',
    '   ',
  ];

  // Barqaror "tasodifiy" kodlar (LCG): raqamli va aralash.
  let seed = 42;
  const rnd = (n: number) => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed % n;
  };
  const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-_ ';
  for (let k = 0; k < 400; k += 1) {
    const len = [8, 12, 13, 14, 4, 6, 33][rnd(7)]!;
    const digitsOnly = rnd(2) === 0;
    let s = '';
    for (let i = 0; i < len; i += 1)
      s += digitsOnly ? String(rnd(10)) : alphabet[rnd(alphabet.length)];
    inputs.push(s);
  }

  it.each(inputs)('%j behaves like @multishop/shared', (raw) => {
    expect(api.validateBarcode(raw)).toEqual(shared.validateBarcode(raw));
    expect(api.barcodeCandidates(raw)).toEqual(shared.barcodeCandidates(raw));
  });

  it('accepts GTINs with a valid check digit and internal codes', () => {
    expect(api.validateBarcode('4006381333931')).toEqual({
      ok: true,
      code: '4006381333931',
      kind: 'EAN13',
    });
    expect(api.validateBarcode('04252614')).toMatchObject({ ok: true, kind: 'UPCE' });
    expect(api.validateBarcode('ab-12')).toEqual({ ok: true, code: 'AB-12', kind: 'INTERNAL' });
    expect(api.validateBarcode('4006381333932')).toMatchObject({ ok: false, error: 'CHECK_DIGIT' });
    expect(api.validateBarcode('AB_12')).toMatchObject({ ok: false, error: 'FORMAT' });
  });
});
