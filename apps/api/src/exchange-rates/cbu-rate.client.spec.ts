import { CBU_URL, parseCbuResponse } from './cbu-rate.client';

describe('CBU response parsing', () => {
  const sample = [
    {
      id: 69,
      Code: '840',
      Ccy: 'USD',
      CcyNm_RU: 'Доллар США',
      CcyNm_UZ: 'AQSH dollari',
      Nominal: '1',
      Rate: '12850.42',
      Diff: '-12.08',
      Date: '12.12.2026',
    },
  ];

  it('parses rate and dd.mm.yyyy date', () => {
    expect(parseCbuResponse(sample)).toEqual({
      date: '2026-12-12',
      currency: 'USD',
      rate: '12850.42',
    });
  });

  it('builds the archive URL', () => {
    expect(CBU_URL('2026-12-12')).toBe(
      'https://cbu.uz/uz/arkhiv-kursov-valyut/json/USD/2026-12-12/',
    );
  });

  it.each([
    ['not an array', { Rate: '1' }],
    ['empty array', []],
    ['no USD', [{ ...sample[0], Ccy: 'EUR' }]],
    ['numeric rate', [{ ...sample[0], Rate: 12850.42 }]],
    ['garbage rate', [{ ...sample[0], Rate: '12,850' }]],
    ['zero rate', [{ ...sample[0], Rate: '0.00' }]],
    ['bad date', [{ ...sample[0], Date: '2026-12-12' }]],
    ['odd nominal', [{ ...sample[0], Nominal: '10' }]],
  ])('rejects %s', (_name, body) => {
    expect(() => parseCbuResponse(body)).toThrow();
  });
});
