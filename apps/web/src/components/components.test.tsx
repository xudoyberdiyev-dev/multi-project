import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { ApiProblem } from '@multishop/shared/problem';
import { I18nProvider } from '@/lib/i18n';
import { ErrorBox } from './common';
import { DuplicateDialog, useDuplicateGuard } from './duplicate';
import { Sidebar } from './shell';

const permissions = { current: [] as string[] };

vi.mock('next/navigation', () => ({
  usePathname: () => '/stock',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock('@/lib/auth/auth', () => ({
  useAuth: () => ({
    me: {
      id: 'u1',
      fullName: 'Ega',
      phone: '+998901234567',
      locale: 'UZ_LATN',
      companyId: 'c1',
      permissions: permissions.current,
    },
    can: (p: string) => permissions.current.includes(p),
  }),
}));
vi.mock('@/lib/api/endpoints', () => ({
  notificationsApi: { unreadCount: vi.fn(async () => ({ count: 3 })) },
}));
vi.mock('@/lib/queries', () => ({
  useProductsMap: () => new Map([['p1', { name: 'Krossovka', article: 'K-1', color: 'qora' }]]),
  productLabel: (p?: { name: string; article: string; color: string }) =>
    p ? [p.name, p.article, p.color].join(' · ') : '…',
}));

const wrap = (ui: ReactNode, locale: 'UZ_LATN' | 'UZ_CYRL' = 'UZ_LATN') =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nProvider initialLocale={locale}>{ui}</I18nProvider>
    </QueryClientProvider>,
  );

describe("Sidebar (ruxsat bo'yicha menyu)", () => {
  it("faqat ruxsat berilgan bandlarni ko'rsatadi", () => {
    permissions.current = ['stock.view', 'sale.create'];
    wrap(<Sidebar />);
    expect(screen.getByRole('link', { name: 'Qoldiq' })).toHaveAttribute('href', '/stock');
    expect(screen.getByRole('link', { name: 'Yangi savdo' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Audit jurnali' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Import' })).toBeNull();
    // Profil — har kim uchun.
    expect(screen.getByRole('link', { name: 'Profil' })).toBeInTheDocument();
  });

  it("o'qilmagan eslatmalar sonini ko'rsatadi", async () => {
    permissions.current = ['notification.view'];
    wrap(<Sidebar />);
    expect(await screen.findByLabelText("3 ta o'qilmagan eslatma")).toHaveTextContent('3');
  });

  it('kirill tilida ham ishlaydi', () => {
    permissions.current = ['stock.view'];
    wrap(<Sidebar />, 'UZ_CYRL');
    expect(screen.getByRole('link', { name: 'Қолдиқ' })).toBeInTheDocument();
  });
});

describe('ErrorBox', () => {
  it("STOCK_INSUFFICIENT — o'zbekcha xabar va qator tafsiloti", () => {
    const error = new ApiProblem({
      status: 409,
      code: 'STOCK_INSUFFICIENT',
      title: 'Insufficient stock',
      errors: [{ lineIndex: 0, productId: 'p1', size: '41', requested: 5, available: 2 }],
    });
    wrap(<ErrorBox error={error} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Krossovka · K-1 · qora');
    expect(screen.getByRole('alert')).toHaveTextContent('kerak 5, bor 2');
  });

  it('tarmoq xatosida "Qayta yuborish" tugmasi', () => {
    const retry = vi.fn();
    wrap(<ErrorBox error={new ApiProblem({ status: 0, code: 'NETWORK' })} onRetry={retry} />);
    fireEvent.click(screen.getByRole('button', { name: 'Qayta yuborish' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});

function DuplicateHarness({
  save,
  onSaved,
}: {
  save: (input: { name: string; confirmDuplicate?: boolean }) => Promise<string>;
  onSaved: (r: string) => void;
}) {
  const guard = useDuplicateGuard(save, onSaved);
  return (
    <>
      <button type="button" onClick={() => void guard.submit({ name: 'Ali' })}>
        save
      </button>
      <DuplicateDialog {...guard.dialogProps} />
    </>
  );
}

describe('PHONE_DUPLICATE_WARNING', () => {
  it('"Baribir saqlash" confirmDuplicate: true bilan qayta yuboradi', async () => {
    const save = vi
      .fn<(input: { name: string; confirmDuplicate?: boolean }) => Promise<string>>()
      .mockRejectedValueOnce(new ApiProblem({ status: 409, code: 'PHONE_DUPLICATE_WARNING' }))
      .mockResolvedValueOnce('ok');
    const onSaved = vi.fn();
    wrap(<DuplicateHarness save={save} onSaved={onSaved} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'save' }));
    });
    const confirm = await screen.findByRole('button', { name: 'Baribir saqlash' });
    await act(async () => {
      fireEvent.click(confirm);
    });
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('ok'));
    expect(save).toHaveBeenNthCalledWith(1, { name: 'Ali' });
    expect(save).toHaveBeenNthCalledWith(2, { name: 'Ali', confirmDuplicate: true });
  });
});
