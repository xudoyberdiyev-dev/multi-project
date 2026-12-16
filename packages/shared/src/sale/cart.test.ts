import {
  addItem,
  buildLines,
  buildSaleRequest,
  emptyDraft,
  fillRemaining,
  itemFromBarcode,
  packOpeningState,
  validatePaymentSplit,
  type CartItem,
  type CartProduct,
} from './cart';
import type { BarcodeLookup, Product } from '../api-types';

const shoe: CartProduct = {
  id: 'p1',
  name: 'Krossovka',
  article: 'A1',
  color: 'qora',
  unitKind: 'PACKED',
};
const blanket: CartProduct = {
  id: 'p2',
  name: "Ko'rpa",
  article: 'K1',
  color: '',
  unitKind: 'PIECE',
};

describe('cart → preview request', () => {
  it('builds one API line per cart item (preview lineIndex = cart index), half pack with items', () => {
    const items: CartItem[] = [
      { key: '1', product: shoe, mode: 'FULL_PACK', quantity: 2, discount: '' },
      {
        key: '2',
        product: shoe,
        mode: 'HALF_PACK',
        sizes: [
          { size: '36', quantity: 2 },
          { size: '37', quantity: 0 },
          { size: '38', quantity: 3 },
        ],
        discount: '500',
      },
      { key: '3', product: shoe, mode: 'UNIT', size: '39', quantity: 1, discount: '0' },
      { key: '4', product: blanket, mode: 'PIECE', size: '', quantity: 4, discount: '' },
    ];
    expect(buildLines(items)).toEqual([
      { productId: 'p1', mode: 'FULL_PACK', quantity: 2 },
      {
        productId: 'p1',
        mode: 'HALF_PACK',
        items: [
          { size: '36', quantity: 2 },
          { size: '38', quantity: 3 },
        ],
        discount: '500.00',
      },
      { productId: 'p1', mode: 'UNIT', size: '39', quantity: 1 },
      { productId: 'p2', mode: 'PIECE', size: '', quantity: 4 },
    ]);
  });

  it('builds the full sale request with payments in sale currency', () => {
    const draft = {
      ...emptyDraft('loc1', 'WHOLESALE'),
      customerId: 'c1',
      currency: 'USD' as const,
      items: [{ key: '1', product: shoe, mode: 'FULL_PACK' as const, quantity: 1, discount: '' }],
      discount: '10',
      payments: [
        { method: 'CASH' as const, amount: '100' },
        { method: 'CARD' as const, amount: '' },
        { method: 'CLICK_PAYME' as const, amount: '0' },
      ],
      dueDate: '2026-12-31',
      note: '  ',
      allowPackOpening: true,
    };
    expect(buildSaleRequest(draft)).toEqual({
      saleKind: 'WHOLESALE',
      locationId: 'loc1',
      customerId: 'c1',
      currency: 'USD',
      lines: [{ productId: 'p1', mode: 'FULL_PACK', quantity: 1 }],
      discount: '10.00',
      payments: [{ method: 'CASH', currency: 'USD', amount: '100.00' }],
      dueDate: '2026-12-31',
      note: null,
      allowPackOpening: true,
    });
  });

  it('merges the same product/mode/size instead of adding a new line', () => {
    let items: CartItem[] = [];
    items = addItem(items, {
      key: 'a',
      product: shoe,
      mode: 'UNIT',
      size: '38',
      quantity: 1,
      discount: '',
    });
    items = addItem(items, {
      key: 'b',
      product: shoe,
      mode: 'UNIT',
      size: '38',
      quantity: 2,
      discount: '',
    });
    items = addItem(items, {
      key: 'c',
      product: shoe,
      mode: 'UNIT',
      size: '39',
      quantity: 1,
      discount: '',
    });
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ size: '38', quantity: 3 });
  });
});

describe('pack openings from preview', () => {
  const base = { lineIndex: 0, productId: 'p1', size: '38', packs: 1 };
  it('half pack openings need no confirmation', () => {
    expect(
      packOpeningState([
        { ...base, mode: 'HALF_PACK', requiresConfirmation: false, allowed: true },
      ]),
    ).toEqual({ needsConfirmation: false, forbidden: false });
  });
  it('unit sale opening needs confirmation and may be forbidden', () => {
    expect(
      packOpeningState([{ ...base, mode: 'UNIT', requiresConfirmation: true, allowed: true }]),
    ).toEqual({ needsConfirmation: true, forbidden: false });
    expect(
      packOpeningState([{ ...base, mode: 'UNIT', requiresConfirmation: true, allowed: false }]),
    ).toEqual({ needsConfirmation: true, forbidden: true });
  });
});

describe('payment split: payments + advance + debt = total', () => {
  const base = {
    total: '1000.00',
    advanceUsed: '200.00',
    customerId: 'c1',
    saleKind: 'RETAIL' as const,
    hasItems: true,
  };

  it('computes debt as the remainder', () => {
    const r = validatePaymentSplit({
      ...base,
      payments: [
        { method: 'CASH', amount: '300' },
        { method: 'CARD', amount: '250.50' },
      ],
    });
    expect(r).toEqual({
      ok: true,
      paid: '550.50',
      debt: '249.50',
      remaining: '249.50',
      errors: [],
    });
  });

  it('rejects overpayment', () => {
    const r = validatePaymentSplit({ ...base, payments: [{ method: 'CASH', amount: '800.01' }] });
    expect(r.ok).toBe(false);
    expect(r.errors).toContain('OVERPAID');
    expect(r.debt).toBe('0.00');
  });

  it('requires a customer when there is debt or for wholesale', () => {
    expect(
      validatePaymentSplit({
        ...base,
        customerId: null,
        advanceUsed: '0',
        payments: [{ method: 'CASH', amount: '999' }],
      }).errors,
    ).toEqual(['CUSTOMER_REQUIRED']);
    expect(
      validatePaymentSplit({
        ...base,
        customerId: null,
        advanceUsed: '0',
        payments: [{ method: 'CASH', amount: '1000' }],
      }).ok,
    ).toBe(true);
    expect(
      validatePaymentSplit({
        ...base,
        saleKind: 'WHOLESALE',
        customerId: null,
        advanceUsed: '0',
        payments: [{ method: 'CASH', amount: '1000' }],
      }).errors,
    ).toEqual(['CUSTOMER_REQUIRED']);
  });

  it('flags invalid amounts and an empty cart', () => {
    const r = validatePaymentSplit({
      ...base,
      hasItems: false,
      payments: [{ method: 'CASH', amount: '12.345' }],
    });
    expect(r.errors).toEqual(['INVALID_AMOUNT', 'EMPTY_CART']);
  });

  it('fills the remaining amount into one payment method', () => {
    const payments = fillRemaining(
      [
        { method: 'CASH', amount: '300' },
        { method: 'CARD', amount: '' },
      ],
      1,
      '1000.00',
      '200.00',
    );
    expect(payments[1]!.amount).toBe('500.00');
    expect(validatePaymentSplit({ ...base, payments }).debt).toBe('0.00');
  });
});

describe('itemFromBarcode', () => {
  const product = (over: Partial<Product> = {}): Product => ({
    id: 'p1',
    categoryId: 'c',
    brandId: null,
    packConfigId: 'pc',
    imageFileId: null,
    article: 'A1',
    name: 'Krossovka',
    color: 'qora',
    unitKind: 'PACKED',
    minStock: null,
    isActive: true,
    priceCurrency: 'UZS',
    wholesalePackPrice: '120000.00',
    wholesaleUnitPrice: '10000.0000',
    retailUnitPrice: '15000.00',
    sizes: [],
    attributes: [],
    stockUnits: 0,
    ...over,
  });
  const lookup = (p: Product, unit: 'PACK' | 'UNIT', size = ''): BarcodeLookup => ({
    product: p,
    match: { code: '4006381333931', unit, size },
  });

  it('maps a pack code to one full pack and a size code to one pair', () => {
    expect(itemFromBarcode(lookup(product(), 'PACK'), 'k')).toEqual({
      key: 'k',
      product: { id: 'p1', name: 'Krossovka', article: 'A1', color: 'qora', unitKind: 'PACKED' },
      discount: '',
      mode: 'FULL_PACK',
      quantity: 1,
    });
    expect(itemFromBarcode(lookup(product(), 'UNIT', '41'), 'k')).toMatchObject({
      mode: 'UNIT',
      size: '41',
      quantity: 1,
    });
    expect(itemFromBarcode(lookup(product(), 'UNIT', ''), 'k')).toBeNull();
  });

  it('maps piece products by size and rejects unknown sizes or inactive products', () => {
    const blanketP = product({
      unitKind: 'PIECE',
      packConfigId: null,
      sizes: [
        { size: '1.5', wholesaleUnitPrice: '1', retailUnitPrice: '1', isActive: true },
        { size: '2', wholesaleUnitPrice: '1', retailUnitPrice: '1', isActive: false },
      ],
    });
    expect(itemFromBarcode(lookup(blanketP, 'UNIT', '1.5'), 'k')).toMatchObject({
      mode: 'PIECE',
      size: '1.5',
      quantity: 1,
    });
    expect(itemFromBarcode(lookup(blanketP, 'UNIT', '2'), 'k')).toBeNull();
    expect(itemFromBarcode(lookup(blanketP, 'PACK'), 'k')).toBeNull();
    const noSizes = product({ unitKind: 'PIECE', packConfigId: null });
    expect(itemFromBarcode(lookup(noSizes, 'UNIT', ''), 'k')).toMatchObject({ mode: 'PIECE' });
    expect(itemFromBarcode(lookup(product({ isActive: false }), 'PACK'), 'k')).toBeNull();
  });
});
