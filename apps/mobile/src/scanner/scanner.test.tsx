import type { BarcodeLookup, Product } from '@multishop/shared/api-types';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import type { ComponentProps } from 'react';
import { Linking } from 'react-native';
import { NewSaleScreen } from '../screens/sales/NewSaleScreen';
import { StockListScreen } from '../screens/stock/StockListScreen';
import {
  createTestServices,
  fakeNavigation,
  ME,
  renderWithProviders,
  type TestServicesOptions,
} from '../test/harness';
import { BarcodeScannerModal, SCAN_TYPES } from './BarcodeScanner';
import { createScanGate, lookupBarcode } from './scan-gate';

// Kamera yo'q: CameraView — oddiy View, ruxsat holati — test boshqaradi.
jest.mock('expo-camera', () => {
  const { View } = jest.requireActual('react-native');
  return {
    CameraView: jest.fn((props: object) => <View {...props} />),
    useCameraPermissions: jest.fn(),
  };
});

const useCam = jest.mocked(useCameraPermissions);
const Camera = jest.mocked(CameraView);
const requestPermission = jest.fn();
const setPermission = (p: { granted: boolean; canAskAgain: boolean } | null) =>
  useCam.mockReturnValue([
    p ? ({ ...p, status: p.granted ? 'granted' : 'denied', expires: 'never' } as never) : null,
    requestPermission,
    jest.fn(),
  ]);
const lastCameraProps = () => Camera.mock.calls.at(-1)![0] as ComponentProps<typeof CameraView>;
const scan = async (data: string) => {
  await act(async () => lastCameraProps().onBarcodeScanned!({ data, type: 'ean13' } as never));
};

const EAN = '4006381333931';
const SHOE: Product = {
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
  ],
  attributes: [],
  stockUnits: 12,
};
const lookup = (match: BarcodeLookup['match'], product: Product = SHOE): BarcodeLookup => ({
  product,
  match,
});
const LOCATIONS = [
  { id: 'l1', name: 'Ombor', type: 'WAREHOUSE', isActive: true },
  { id: 'l2', name: "Do'kon", type: 'STORE', isActive: true },
];

beforeEach(() => {
  jest.clearAllMocks();
  setPermission({ granted: true, canAskAgain: true });
});

describe('scan gate', () => {
  it('blocks while busy and ignores the same code within the window', () => {
    let now = 0;
    const gate = createScanGate(2000, () => now);
    expect(gate.accept('A')).toBe(true);
    expect(gate.accept('B')).toBe(false);
    gate.release();
    expect(gate.accept('A')).toBe(false);
    expect(gate.accept('B')).toBe(true);
    gate.release();
    now = 2500;
    expect(gate.accept('B')).toBe(true);
  });

  it('lookupBarcode maps 404 to null and rethrows other errors', async () => {
    const { services } = await createTestServices({
      signedIn: true,
      routes: {
        [`GET products/barcode/${EAN}`]: {
          status: 200,
          body: lookup({ code: EAN, unit: 'PACK', size: '' }),
        },
        'GET products/barcode/BOOM-1': {
          status: 500,
          body: { type: 'about:blank', title: 'x', status: 500, code: 'INTERNAL' },
        },
      },
    });
    await expect(lookupBarcode(services.endpoints, EAN)).resolves.toMatchObject({
      product: { id: 'p1' },
    });
    await expect(lookupBarcode(services.endpoints, '96385074')).resolves.toBeNull();
    await expect(lookupBarcode(services.endpoints, 'BOOM-1')).rejects.toMatchObject({
      status: 500,
    });
  });
});

describe('BarcodeScannerModal (expo-camera mocked)', () => {
  const renderModal = async () => {
    const { services } = await createTestServices({ signedIn: true });
    const onCode = jest.fn();
    const onClose = jest.fn();
    await renderWithProviders(
      <BarcodeScannerModal visible onClose={onClose} onCode={onCode} />,
      services,
    );
    return { onCode, onClose };
  };

  it('scans EAN/UPC/Code128 with the back camera and passes a normalized, valid code', async () => {
    const { onCode } = await renderModal();
    await screen.findByTestId('scanner-camera');
    expect(lastCameraProps()).toMatchObject({
      facing: 'back',
      barcodeScannerSettings: { barcodeTypes: SCAN_TYPES },
    });
    expect(SCAN_TYPES).toEqual(['ean13', 'ean8', 'upc_a', 'upc_e', 'code128']);

    await scan('4006381333932'); // nazorat raqami noto'g'ri — e'tiborsiz
    await scan(` ${EAN} `);
    await scan(EAN); // kamera takrori — e'tiborsiz
    expect(onCode.mock.calls).toEqual([[EAN]]);
  });

  it('asks for camera permission once when it was never asked', async () => {
    setPermission({ granted: false, canAskAgain: true });
    await renderModal();
    await waitFor(() => expect(requestPermission).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('scanner-camera')).toBeNull();
    await fireEvent.press(screen.getByTestId('scanner-allow'));
    expect(requestPermission).toHaveBeenCalledTimes(2);
  });

  it('handles a permanent denial: settings link and manual entry still work', async () => {
    setPermission({ granted: false, canAskAgain: false });
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    const { onCode, onClose } = await renderModal();
    expect(requestPermission).not.toHaveBeenCalled();
    expect(screen.getByText(/Kameraga ruxsat berilmagan/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('scanner-settings'));
    expect(openSettings).toHaveBeenCalled();

    await fireEvent.changeText(screen.getByTestId('scanner-manual'), '4006381333932');
    await fireEvent.press(screen.getByTestId('scanner-manual-submit'));
    expect(screen.getByText(/Shtrix-kod noto'g'ri/)).toBeTruthy();
    expect(onCode).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByTestId('scanner-manual'), 'int-001');
    await fireEvent.press(screen.getByTestId('scanner-manual-submit'));
    expect(onCode).toHaveBeenCalledWith('INT-001');
    await fireEvent.press(screen.getByTestId('scanner-close'));
    expect(onClose).toHaveBeenCalled();
  });
});

type AnyProps<C> = C extends (p: infer P) => unknown ? P : never;
const props = <C,>(params: object | undefined) =>
  ({
    navigation: fakeNavigation(),
    route: { key: 'k', name: 'x', params },
  }) as unknown as AnyProps<C>;

describe('NewSaleScreen barcode', () => {
  const setup = async (routes: TestServicesOptions['routes'] = {}) => {
    const { services, calls } = await createTestServices({
      signedIn: true,
      routes: {
        'GET me': { status: 200, body: { ...ME, permissions: [...ME.permissions, 'stock.view'] } },
        'GET locations': { status: 200, body: LOCATIONS },
        'GET products': { status: 200, body: { items: [], nextCursor: null } },
        ...routes,
      },
    });
    await renderWithProviders(
      <NewSaleScreen {...props<typeof NewSaleScreen>(undefined)} />,
      services,
    );
    return { calls };
  };

  it('camera scan of a pack code adds one full pack to the cart', async () => {
    await setup({
      [`GET products/barcode/${EAN}`]: {
        status: 200,
        body: lookup({ code: EAN, unit: 'PACK', size: '' }),
      },
    });
    await fireEvent.press(await screen.findByTestId('sale-scan'));
    await screen.findByTestId('scanner-camera');
    await scan(EAN);
    expect(await screen.findByTestId('cart-line-0')).toBeTruthy();
    expect(screen.getByText(/Savatga qo'shildi: /)).toBeTruthy();
    expect(screen.queryByTestId('scanner-modal')).toBeNull();
  });

  it('a typed (USB/keyboard) code of a size adds one pair; unknown code shows a note', async () => {
    await setup({
      [`GET products/barcode/${EAN}`]: {
        status: 200,
        body: lookup({ code: EAN, unit: 'UNIT', size: '40' }),
      },
    });
    const search = await screen.findByTestId('sale-product-search');
    await fireEvent.changeText(search, EAN);
    await fireEvent(search, 'submitEditing');
    expect(await screen.findByTestId('cart-line-0')).toBeTruthy();
    expect(screen.getByText(/ · 40/)).toBeTruthy();

    // Kamera bilan noma'lum kod — ogohlantirish.
    await fireEvent.press(screen.getByTestId('sale-scan'));
    await screen.findByTestId('scanner-camera');
    await scan('96385074');
    expect(await screen.findByText(/96385074 hech bir tovarga biriktirilmagan/)).toBeTruthy();
  });

  it('a code without a size opens the add panel instead of guessing', async () => {
    await setup({
      'GET products/barcode/INT-777': {
        status: 200,
        body: lookup({ code: 'INT-777', unit: 'UNIT', size: '' }),
      },
    });
    await fireEvent.press(await screen.findByTestId('sale-scan'));
    await screen.findByTestId('scanner-modal');
    await fireEvent.changeText(screen.getByTestId('scanner-manual'), 'INT-777');
    await fireEvent.press(screen.getByTestId('scanner-manual-submit'));
    expect(await screen.findByText(/sotish usulini tanlang/)).toBeTruthy();
    expect(screen.queryByTestId('cart-line-0')).toBeNull();
  });
});

describe('StockListScreen barcode', () => {
  it('filters stock by the scanned code; unknown codes show a note', async () => {
    const { services, calls } = await createTestServices({
      signedIn: true,
      routes: {
        'GET me': { status: 200, body: { ...ME, permissions: ['stock.view'] } },
        'GET locations': { status: 200, body: LOCATIONS },
        'GET stock': { status: 200, body: { items: [], nextCursor: null } },
        [`GET products/barcode/${EAN}`]: {
          status: 200,
          body: lookup({ code: EAN, unit: 'PACK', size: '' }),
        },
      },
    });
    const p = props<typeof StockListScreen>(undefined);
    await renderWithProviders(<StockListScreen {...p} />, services);

    await fireEvent.press(await screen.findByTestId('stock-scan'));
    await screen.findByTestId('scanner-camera');
    await scan(EAN);
    await waitFor(() =>
      expect(calls.some((c) => c.path === 'stock' && c.url.includes(`q=${EAN}`))).toBe(true),
    );
    expect(p.navigation.navigate).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('stock-scan'));
    await screen.findByTestId('scanner-camera');
    await scan('96385074');
    expect(await screen.findByText(/96385074 hech bir tovarga biriktirilmagan/)).toBeTruthy();
  });

  it('opens the product stock directly when a location is selected', async () => {
    const { services } = await createTestServices({
      signedIn: true,
      routes: {
        'GET me': { status: 200, body: { ...ME, permissions: ['stock.view'] } },
        'GET locations': { status: 200, body: LOCATIONS },
        'GET stock': { status: 200, body: { items: [], nextCursor: null } },
        [`GET products/barcode/${EAN}`]: {
          status: 200,
          body: lookup({ code: EAN, unit: 'PACK', size: '' }),
        },
      },
    });
    const p = props<typeof StockListScreen>(undefined);
    await renderWithProviders(<StockListScreen {...p} />, services);
    await fireEvent.press(await screen.findByText('Ombor'));
    await fireEvent.press(screen.getByTestId('stock-scan'));
    await screen.findByTestId('scanner-camera');
    await scan(EAN);
    await waitFor(() =>
      expect(p.navigation.navigate).toHaveBeenCalledWith('ProductStock', {
        productId: 'p1',
        locationId: 'l1',
      }),
    );
  });
});
