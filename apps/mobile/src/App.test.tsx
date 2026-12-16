import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import App, { shouldRetry } from './App';
import { ApiProblem } from '@multishop/shared/problem';
import { ACCESS_KEY } from './api/token-store';
import { createTestServices, ME, testQueryClient } from './test/harness';

const enterPin = async (pin: string) => {
  for (const d of pin) await fireEvent.press(screen.getByTestId(`pin-key-${d}`));
};

const DASHBOARD = {
  date: '2026-12-15',
  salesToday: [{ currency: 'UZS', total: '1500000.00', count: 3 }],
  cashBalances: [],
  overdueDebts: { count: 0, totals: [] },
  lowStockCount: 0,
  rate: null,
};

describe('App', () => {
  it('signs in with phone and password, then asks to set up a PIN', async () => {
    const { services, calls, storage } = await createTestServices({
      routes: {
        'POST auth/login': {
          status: 200,
          body: { accessToken: 'a', refreshToken: 'r', expiresIn: 900 },
        },
      },
    });
    await render(<App services={services} queryClient={testQueryClient()} />);

    await fireEvent.changeText(await screen.findByTestId('login-phone'), '+998 90 123 45 67');
    await fireEvent.changeText(screen.getByTestId('login-password'), 'secret-pass');
    await fireEvent.press(screen.getByTestId('login-submit'));

    expect(await screen.findByText("PIN-kod o'rnating")).toBeTruthy();
    const login = calls.find((c) => c.path === 'auth/login')!;
    expect(JSON.parse(login.init.body as string)).toMatchObject({
      phone: '+998901234567',
      password: 'secret-pass',
    });
    expect(storage.data.get(ACCESS_KEY)).toBe('a');
  });

  it('maps a wrong password (401) to a friendly message', async () => {
    const { services } = await createTestServices({
      routes: {
        'POST auth/login': {
          status: 401,
          body: {
            type: 'about:blank',
            title: 'Unauthorized',
            status: 401,
            code: 'UNAUTHENTICATED',
          },
        },
      },
    });
    await render(<App services={services} queryClient={testQueryClient()} />);
    await fireEvent.changeText(await screen.findByTestId('login-phone'), '+998901234567');
    await fireEvent.changeText(screen.getByTestId('login-password'), 'wrong');
    await fireEvent.press(screen.getByTestId('login-submit'));
    expect(await screen.findByText("Telefon yoki parol noto'g'ri")).toBeTruthy();
  });

  it('starts locked when a PIN exists, counts wrong attempts and unlocks to permitted tabs', async () => {
    const { services } = await createTestServices({
      signedIn: true,
      pin: '2580',
      routes: {
        'GET me': {
          status: 200,
          body: { ...ME, permissions: ['dashboard.view', 'customer.view'] },
        },
        'GET dashboard': { status: 200, body: DASHBOARD },
      },
    });
    await render(<App services={services} queryClient={testQueryClient()} />);

    expect(await screen.findByTestId('lock-overlay')).toBeTruthy();
    await enterPin('1111');
    expect(await screen.findByText("PIN noto'g'ri. Qolgan urinishlar: 4")).toBeTruthy();
    await enterPin('2580');
    await waitFor(() => expect(screen.queryByTestId('lock-overlay')).toBeNull());

    expect(screen.getByTestId('tab-home')).toBeTruthy();
    expect(screen.getByTestId('tab-customers')).toBeTruthy();
    expect(screen.getByTestId('tab-menu')).toBeTruthy();
    expect(screen.queryByTestId('tab-sales')).toBeNull();
    expect(screen.queryByTestId('tab-stock')).toBeNull();
    expect(await screen.findByTestId('kpi-sales')).toBeTruthy();
    expect(screen.getByText("1 500 000 so'm")).toBeTruthy();
  });
});

describe('query retry policy', () => {
  it('does not retry business/permission errors but retries network errors twice', () => {
    const forbidden = new ApiProblem({
      status: 403,
      code: 'FORBIDDEN',
      title: 'x',
      type: 'about:blank',
    });
    expect(shouldRetry(0, forbidden)).toBe(false);
    expect(shouldRetry(0, new Error('net'))).toBe(true);
    expect(shouldRetry(2, new Error('net'))).toBe(false);
  });
});
