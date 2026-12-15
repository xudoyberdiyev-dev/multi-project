import type { Location, Product, SalePreview } from '@multishop/shared/api-types';
import {
  buildSaleRequest,
  emptyDraft,
  fillRemaining,
  validatePaymentSplit,
} from '@multishop/shared/sale/cart';
import {
  addPayment,
  addToDraft,
  cartUnits,
  defaultLocation,
  linesNet,
  modesFor,
  previewLine,
  removeItem,
  selectionToItem,
  setItemDiscount,
  setItemQuantity,
} from './cart-ops';

const shoe: Product = {
  id: 'p1',
  categoryId: 'c1',
  brandId: null,
  packConfigId: 'pc1',
  imageFileId: null,
  article: 'A-100',
  name: 'Krossovka',
  color: 'qora',
  unitKind: 'PACKED',
  minStock: null,
  isActive: true,
  priceCurrency: 'UZS',
  wholesalePackPrice: '1200000.00',
  wholesaleUnitPrice: '100000.00',
  retailUnitPrice: '150000.00',
  sizes: [
    { size: '40', wholesaleUnitPrice: '100000.00', retailUnitPrice: '150000.00', isActive: true },
    { size: '41', wholesaleUnitPrice: '100000.00', retailUnitPrice: '150000.00', isActive: true },
    { size: '45', wholesaleUnitPrice: '100000.00', retailUnitPrice: '150000.00', isActive: false },
  ],
  attributes: [],
  stockUnits: 120,
};
const blanket: Product = { ...shoe, id: 'p2', unitKind: 'PIECE', sizes: [], article: 'K-1' };

const sel = (o: Partial<Parameters<typeof selectionToItem>[1]>) => ({
  mode: 'UNIT' as const,
  quantity: 1,
  size: '',
  sizes: [],
  ...o,
});

describe('cart operations', () => {
  it('offers sale modes by unit kind', () => {
    expect(modesFor('PACKED')).toEqual(['FULL_PACK', 'HALF_PACK', 'UNIT']);
    expect(modesFor('PIECE')).toEqual(['PIECE']);
  });

  it('validates selections before they become cart items', () => {
    expect(selectionToItem(shoe, sel({ mode: 'UNIT', size: '' }), 'k')).toBeNull();
    expect(selectionToItem(shoe, sel({ mode: 'FULL_PACK', quantity: 0 }), 'k')).toBeNull();
    expect(
      selectionToItem(shoe, sel({ mode: 'HALF_PACK', sizes: [{ size: '40', quantity: 0 }] }), 'k'),
    ).toBeNull();
    expect(selectionToItem(blanket, sel({ mode: 'PIECE', quantity: 2 }), 'k')).toMatchObject({
      mode: 'PIECE',
      size: '',
      quantity: 2,
    });
    expect(
      selectionToItem(shoe, sel({ mode: 'UNIT', size: '41', quantity: 3 }), 'k'),
    ).toMatchObject({
      key: 'k',
      mode: 'UNIT',
      size: '41',
      quantity: 3,
      product: { id: 'p1', article: 'A-100' },
    });
  });

  it('merges equal lines, changes quantities and resets pack-opening consent', () => {
    let draft = { ...emptyDraft('loc1'), allowPackOpening: true };
    draft = addToDraft(draft, selectionToItem(shoe, sel({ size: '41', quantity: 1 }), 'a')!);
    expect(draft.allowPackOpening).toBe(false);
    draft = addToDraft(draft, selectionToItem(shoe, sel({ size: '41', quantity: 2 }), 'b')!);
    draft = addToDraft(draft, selectionToItem(shoe, sel({ mode: 'FULL_PACK', quantity: 2 }), 'c')!);
    expect(draft.items).toHaveLength(2);
    expect(cartUnits(draft.items)).toBe(5);
    draft = setItemQuantity(draft, 'a', 4);
    expect(draft.items[0]).toMatchObject({ quantity: 4 });
    draft = setItemQuantity(draft, 'c', 0);
    expect(draft.items.map((x) => x.key)).toEqual(['a']);
    draft = setItemDiscount(draft, 'a', '10000');
    expect(draft.items[0]!.discount).toBe('10000');
    expect(removeItem(draft, 'a').items).toEqual([]);
  });

  it('builds the preview/create request with half packs as a single line and string money', () => {
    let draft = emptyDraft('loc1', 'WHOLESALE');
    draft = addToDraft(
      draft,
      selectionToItem(
        shoe,
        sel({
          mode: 'HALF_PACK',
          sizes: [
            { size: '40', quantity: 2 },
            { size: '41', quantity: 0 },
          ],
        }),
        'h',
      )!,
    );
    draft = setItemDiscount(draft, 'h', '5000');
    draft = {
      ...draft,
      customerId: 'cust1',
      currency: 'USD',
      payments: [{ method: 'CASH', amount: '12.5' }],
    };
    expect(buildSaleRequest(draft)).toEqual({
      saleKind: 'WHOLESALE',
      locationId: 'loc1',
      customerId: 'cust1',
      currency: 'USD',
      lines: [
        {
          productId: 'p1',
          mode: 'HALF_PACK',
          items: [{ size: '40', quantity: 2 }],
          discount: '5000.00',
        },
      ],
      payments: [{ method: 'CASH', currency: 'USD', amount: '12.50' }],
      dueDate: null,
      note: null,
      allowPackOpening: false,
    });
  });

  it('splits payments exactly with decimals (no float drift) and fills the remainder', () => {
    const total = '300000.10';
    const payments = fillRemaining(
      [
        { method: 'CASH', amount: '100000.05' },
        { method: 'CARD', amount: '' },
      ],
      1,
      total,
      '0.03',
    );
    expect(payments[1]!.amount).toBe('200000.02');
    const split = validatePaymentSplit({
      total,
      advanceUsed: '0.03',
      payments,
      customerId: null,
      saleKind: 'RETAIL',
      hasItems: true,
    });
    expect(split).toMatchObject({ ok: true, paid: '300000.07', debt: '0.00' });
  });

  it('requires a customer for debt and rejects overpayment', () => {
    const base = {
      total: '100.00',
      advanceUsed: '0',
      customerId: null,
      saleKind: 'RETAIL' as const,
      hasItems: true,
    };
    expect(
      validatePaymentSplit({ ...base, payments: [{ method: 'CASH', amount: '40' }] }),
    ).toMatchObject({
      ok: false,
      debt: '60.00',
      errors: ['CUSTOMER_REQUIRED'],
    });
    expect(
      validatePaymentSplit({ ...base, payments: [{ method: 'CASH', amount: '100.01' }] }).errors,
    ).toEqual(['OVERPAID']);
  });

  it('adds payment methods once and finds preview lines by index', () => {
    const p = addPayment(addPayment([{ method: 'CASH', amount: '' }], 'CARD'), 'CARD');
    expect(p.map((x) => x.method)).toEqual(['CASH', 'CARD']);
    const preview = {
      lines: [
        { lineIndex: 1, amount: '0.20' },
        { lineIndex: 0, amount: '0.10' },
      ],
    } as unknown as SalePreview;
    expect(previewLine(preview, 1)?.amount).toBe('0.20');
    expect(linesNet(preview)).toBe('0.30');
  });

  it('picks a default location by sale kind', () => {
    const locations: Location[] = [
      { id: 'w', name: 'Ombor', type: 'WAREHOUSE', isActive: true },
      { id: 's0', name: 'Eski do‘kon', type: 'STORE', isActive: false },
      { id: 's', name: "Do'kon", type: 'STORE', isActive: true },
    ];
    expect(defaultLocation('RETAIL', locations)).toBe('s');
    expect(defaultLocation('WHOLESALE', locations)).toBe('w');
    expect(defaultLocation('RETAIL', [locations[0]!])).toBe('w');
    expect(defaultLocation('RETAIL', [])).toBe('');
  });
});
