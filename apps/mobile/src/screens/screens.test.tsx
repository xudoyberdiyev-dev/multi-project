import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { ComponentProps } from 'react';
import { createTestServices, fakeNavigation, ME, renderWithProviders } from '../test/harness';
import { CustomerDetailScreen } from './customers/CustomerDetailScreen';
import { CustomerPaymentScreen } from './customers/CustomerPaymentScreen';
import { MenuScreen } from './menu/MenuScreen';
import { ReportScreen } from './menu/ReportScreen';

const CUSTOMER = {
  id: 'c1',
  name: 'Bobur Ulgurji',
  phone: '+998911112233',
  type: 'WHOLESALE',
  note: null,
  smsMode: 'OFF',
  defaultDueDays: 30,
  isActive: true,
  createdAt: '2026-11-01T10:00:00Z',
  balances: [
    {
      currency: 'UZS',
      debt: '2500000.00',
      advance: '0.00',
      overdueDebt: '500000.00',
      oldestDueDate: '2026-12-01',
    },
  ],
  totals: [{ currency: 'UZS', salesTotal: '9000000.00', returnsTotal: '0.00' }],
};
const EMPTY_PAGE = { status: 200, body: { items: [], nextCursor: null } };

// Ekran komponentlariga soxta navigatsiya props'ini berish uchun.
type AnyProps<C> = C extends (p: infer P) => unknown ? P : never;
const props = <C,>(params: object) =>
  ({
    navigation: fakeNavigation(),
    route: { key: 'k', name: 'x', params },
  }) as unknown as AnyProps<C>;

describe('CustomerDetailScreen', () => {
  it('shows debt per currency and the payment action only with payment.receive', async () => {
    const { services } = await createTestServices({
      signedIn: true,
      routes: {
        'GET customers/c1': { status: 200, body: CUSTOMER },
        'GET customers/c1/timeline': EMPTY_PAGE,
      },
    });
    const p = props<typeof CustomerDetailScreen>({ id: 'c1' });
    await renderWithProviders(<CustomerDetailScreen {...p} />, services);

    expect(await screen.findByText('Bobur Ulgurji')).toBeTruthy();
    expect(screen.getByTestId('balance-UZS')).toBeTruthy();
    expect(screen.getByText("2 500 000 so'm")).toBeTruthy();
    await fireEvent.press(await screen.findByTestId('customer-receive-payment'));
    expect(p.navigation.navigate).toHaveBeenCalledWith('CustomerPayment', { id: 'c1' });
  });

  it('hides the payment action without payment.receive', async () => {
    const { services } = await createTestServices({
      signedIn: true,
      routes: {
        'GET me': { status: 200, body: { ...ME, permissions: ['customer.view'] } },
        'GET customers/c1': { status: 200, body: CUSTOMER },
        'GET customers/c1/timeline': EMPTY_PAGE,
      },
    });
    await renderWithProviders(
      <CustomerDetailScreen {...props<typeof CustomerDetailScreen>({ id: 'c1' })} />,
      services,
    );
    expect(await screen.findByText('Bobur Ulgurji')).toBeTruthy();
    expect(screen.queryByTestId('customer-receive-payment')).toBeNull();
  });
});

describe('CustomerPaymentScreen', () => {
  it('posts the payment with an Idempotency-Key and money as a string', async () => {
    const { services, calls } = await createTestServices({
      signedIn: true,
      routes: {
        'GET customers/c1': { status: 200, body: CUSTOMER },
        'POST customer-payments': { status: 201, body: { id: 'd1', number: 'TL-000012' } },
      },
    });
    await renderWithProviders(
      <CustomerPaymentScreen {...props<typeof CustomerPaymentScreen>({ id: 'c1' })} />,
      services,
    );
    await fireEvent.changeText(await screen.findByTestId('payment-amount'), '1 000 000');
    await fireEvent.press(screen.getByTestId('payment-submit'));

    expect(await screen.findByText("To'lov № TL-000012 saqlandi")).toBeTruthy();
    const post = calls.find((c) => c.method === 'POST' && c.path === 'customer-payments')!;
    expect(post.init.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
    expect(JSON.parse(post.init.body as string)).toEqual({
      customerId: 'c1',
      currency: 'UZS',
      payments: [{ method: 'CASH', currency: 'UZS', amount: '1000000.00' }],
      note: null,
    });
  });
});

describe('MenuScreen', () => {
  it('switches the interface to Cyrillic and saves the choice on the server', async () => {
    const { services, calls } = await createTestServices({
      signedIn: true,
      routes: { 'PATCH me': { status: 200, body: { ...ME, locale: 'UZ_CYRL' } } },
    });
    await renderWithProviders(<MenuScreen {...props<typeof MenuScreen>({})} />, services);
    expect(await screen.findByText('Aziz Sotuvchi')).toBeTruthy();
    expect(await screen.findByTestId('menu-reports')).toBeTruthy();

    await fireEvent.press(screen.getByText('Ўзбекча (кирилл)'));
    await waitFor(() => expect(screen.getByText('Тил сақланди')).toBeTruthy());
    const patch = calls.find((c) => c.method === 'PATCH' && c.path === 'me')!;
    expect(JSON.parse(patch.init.body as string)).toEqual({ locale: 'UZ_CYRL' });
  });
});

describe('ReportScreen', () => {
  it('renders report rows as cards with money formatted from strings', async () => {
    const { services, calls } = await createTestServices({
      signedIn: true,
      routes: {
        'GET reports/debtors': {
          status: 200,
          body: {
            name: 'debtors',
            currency: 'UZS',
            from: null,
            to: null,
            columns: [
              { key: 'customer', title: 'Mijoz', type: 'text' },
              { key: 'debt', title: 'Qarz', type: 'money' },
            ],
            rows: [{ customer: 'Bobur Ulgurji', debt: '2500000.00' }],
            totals: { debt: '2500000.00' },
          },
        },
      },
    });
    const p = props<typeof ReportScreen>({ name: 'debtors' });
    await renderWithProviders(
      <ReportScreen {...(p as ComponentProps<typeof ReportScreen>)} />,
      services,
    );
    expect(await screen.findByText('Bobur Ulgurji')).toBeTruthy();
    expect(screen.getAllByText("2 500 000 so'm")).toHaveLength(2);
    expect(calls.find((c) => c.path === 'reports/debtors')!.url).toContain('currency=UZS');
  });
});
