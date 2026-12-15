import { ApiProblem } from '@multishop/shared/problem';
import type { BarcodeLookup } from '@multishop/shared/api-types';
import {
  barcodeDraftErrors,
  emptyBarcode,
  lookupOrNull,
  toBarcodeInput,
  toDrafts,
} from './barcodes';

describe('barcode drafts', () => {
  it('validates each row: format, check digit, size, pack-only, duplicates incl. GTIN twins', () => {
    const errors = barcodeDraftErrors(
      [
        { code: '4006381333931', unit: 'UNIT', size: '40' },
        { code: '4006381333932', unit: 'PACK', size: '' },
        { code: 'AB', unit: 'PACK', size: '' },
        { code: 'INT-1', unit: 'UNIT', size: '' },
        { code: '036000291452', unit: 'PACK', size: '' },
        { code: '0036000291452', unit: 'PACK', size: '' },
        { code: '', unit: 'PACK', size: '' },
      ],
      'PACKED',
    );
    expect(errors).toEqual([
      null,
      'catalog.barcodeCheckDigit',
      'catalog.barcodeInvalid',
      'catalog.barcodeSizeRequired',
      null,
      'catalog.barcodeDuplicate',
      null,
    ]);
    expect(barcodeDraftErrors([{ code: 'INT-1', unit: 'PACK', size: '' }], 'PIECE')).toEqual([
      'catalog.barcodePackOnly',
    ]);
    expect(barcodeDraftErrors([{ code: 'INT-1', unit: 'UNIT', size: '' }], 'PIECE')).toEqual([
      null,
    ]);
  });

  it('builds the API payload: drops empty rows, normalizes codes, no size for packs', () => {
    expect(
      toBarcodeInput([
        { code: ' int-1 ', unit: 'PACK', size: '40' },
        { code: '', unit: 'UNIT', size: '41' },
        { code: '4006381333931', unit: 'UNIT', size: ' 41 ' },
      ]),
    ).toEqual([
      { code: 'INT-1', unit: 'PACK', size: '' },
      { code: '4006381333931', unit: 'UNIT', size: '41' },
    ]);
    expect(emptyBarcode('PACKED').unit).toBe('PACK');
    expect(emptyBarcode('PIECE').unit).toBe('UNIT');
    expect(toDrafts(undefined)).toEqual([]);
  });
});

describe('lookupOrNull', () => {
  const found = {
    product: { id: 'p1' },
    match: { code: 'X', unit: 'PACK', size: '' },
  } as unknown as BarcodeLookup;

  it('returns the lookup, null on 404 and rethrows other errors', async () => {
    expect(await lookupOrNull('X', () => Promise.resolve(found))).toBe(found);
    const notFound = new ApiProblem({ status: 404, code: 'NOT_FOUND' });
    expect(await lookupOrNull('X', () => Promise.reject(notFound))).toBeNull();
    const forbidden = new ApiProblem({ status: 403, code: 'FORBIDDEN' });
    await expect(lookupOrNull('X', () => Promise.reject(forbidden))).rejects.toBe(forbidden);
  });
});
