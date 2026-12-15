import type { BarcodeLookup, Product } from '../api-types';
import { resolveBarcodeScan } from './scan';

const product: Product = {
  id: 'p1',
  categoryId: 'c',
  brandId: null,
  packConfigId: 'pc',
  imageFileId: null,
  article: 'A1',
  name: 'Krossovka',
  color: '',
  unitKind: 'PACKED',
  minStock: null,
  isActive: true,
  priceCurrency: 'UZS',
  wholesalePackPrice: null,
  wholesaleUnitPrice: null,
  retailUnitPrice: null,
  sizes: [],
  attributes: [],
  stockUnits: 12,
};

describe('resolveBarcodeScan', () => {
  it('does not call the API for text that is not a barcode', async () => {
    const lookup = vi.fn();
    expect(await resolveBarcodeScan('kr', lookup, 'k')).toEqual({ kind: 'notBarcode' });
    expect(await resolveBarcodeScan('4006381333932', lookup, 'k')).toEqual({ kind: 'notBarcode' });
    expect(lookup).not.toHaveBeenCalled();
  });

  it('normalizes the code, adds a pack directly', async () => {
    const found: BarcodeLookup = {
      product,
      match: { code: '5901234123457', unit: 'PACK', size: '' },
    };
    const lookup = vi.fn().mockResolvedValue(found);
    const r = await resolveBarcodeScan(' 5901234123457\n', lookup, 'k1');
    expect(lookup).toHaveBeenCalledWith('5901234123457');
    expect(r).toMatchObject({ kind: 'item', item: { key: 'k1', mode: 'FULL_PACK', quantity: 1 } });
  });

  it('opens the product when the item cannot be built, reports unknown codes', async () => {
    const inactive: BarcodeLookup = {
      product: { ...product, isActive: false },
      match: { code: 'INT-1', unit: 'PACK', size: '' },
    };
    expect(
      await resolveBarcodeScan('int-1', vi.fn().mockResolvedValue(inactive), 'k'),
    ).toMatchObject({ kind: 'product', product: { id: 'p1' } });
    expect(await resolveBarcodeScan('INT-2', vi.fn().mockResolvedValue(null), 'k')).toEqual({
      kind: 'notFound',
      code: 'INT-2',
    });
  });
});
