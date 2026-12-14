import { Injectable } from '@nestjs/common';
import { Currency, PaymentMethod, Prisma } from '@prisma/client';
import { AuthUser } from '../common/auth/auth-user';
import { BusinessError } from '../common/errors/business-error';
import { dec } from '../common/money/convert';
import { dateOnly, tashkentDate, tashkentDayEnd, tashkentDayStart } from '../common/time/tashkent';
import { customerDebtSummaries } from '../documents/debt.queries';
import { ExchangeRateService, ExchangeRateView } from '../exchange-rates/exchange-rate.service';
import { PrismaService } from '../prisma/prisma.service';
import { ts } from '../reports/report-sql';
import { lowStockRows } from '../stock/low-stock.queries';

type D = Prisma.Decimal;

export interface DashboardView {
  /** Bugungi Toshkent kuni. */
  date: string;
  /** Bugungi sof savdo (savdo − qaytarish) har valyutada alohida; `count` — savdolar soni. */
  salesToday: { currency: Currency; total: string; count: number }[];
  /** Bugungi foyda (faqat `cost.view` bilan). */
  profitToday?: { currency: Currency; amount: string }[];
  /** Kassa qoldig'i: usul × valyuta (Σ Payment.amount). */
  cashBalances: { method: PaymentMethod; currency: Currency; amount: string }[];
  /** Muddati o'tgan qarzli mijozlar soni va summalar valyuta bo'yicha. */
  overdueDebts: { count: number; totals: { currency: Currency; amount: string }[] };
  /** Kam qoldiqdagi tovar × joy juftliklari soni (FR-OMB-12). */
  lowStockCount: number;
  /** Oxirgi kurs va "eskirgan" belgisi (FR-HIS-02); kurs hech bo'lmasa null. */
  rate: ExchangeRateView | null;
}

const CURRENCIES = [Currency.UZS, Currency.USD];

/** Bosh sahifa (S-10). Raqamlar hisobotlar bilan bir xil qoidalarda (docs/sprint-5.md). */
@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rates: ExchangeRateService,
  ) {}

  async get(user: AuthUser): Promise<DashboardView> {
    const cid = user.companyId;
    const date = tashkentDate();
    const canViewCost = user.permissions.has('cost.view');
    const [today, cash, debts, low, rate] = await Promise.all([
      this.prisma.$queryRaw<{ currency: Currency; sales: D; returns: D; count: number; cost: D }[]>`
        SELECT d.currency::text AS currency,
          COALESCE(SUM(d.total) FILTER (WHERE d.type = 'SALE'), 0) AS sales,
          COALESCE(SUM(d.total) FILTER (WHERE d.type = 'SALE_RETURN'), 0) AS returns,
          (COUNT(*) FILTER (WHERE d.type = 'SALE'))::int AS count,
          COALESCE(SUM(CASE WHEN d.type = 'SALE_RETURN' THEN -d."costTotal" ELSE d."costTotal" END), 0) AS cost
        FROM "Document" d
        WHERE d."companyId" = ${cid}::uuid AND d.status = 'POSTED'
          AND d.type IN ('SALE', 'SALE_RETURN', 'EXCHANGE')
          AND d."documentDate" >= ${ts(tashkentDayStart(date))}
          AND d."documentDate" < ${ts(tashkentDayEnd(date))}
        GROUP BY 1`,
      this.prisma.$queryRaw<{ method: PaymentMethod; currency: Currency; amount: D }[]>`
        SELECT method::text AS method, currency::text AS currency, SUM(amount) AS amount
        FROM "Payment" WHERE "companyId" = ${cid}::uuid
        GROUP BY 1, 2`,
      customerDebtSummaries(this.prisma, cid, dateOnly(date)),
      lowStockRows(this.prisma, cid),
      this.latestRate(),
    ]);

    const byCur = new Map(today.map((r) => [r.currency, r]));
    const salesToday = CURRENCIES.map((currency) => {
      const r = byCur.get(currency);
      return {
        currency,
        total: dec(r?.sales ?? 0)
          .sub(r?.returns ?? 0)
          .toFixed(2),
        count: Number(r?.count ?? 0),
      };
    });
    const profitToday = CURRENCIES.map((currency) => {
      const r = byCur.get(currency);
      return {
        currency,
        amount: dec(r?.sales ?? 0)
          .sub(r?.returns ?? 0)
          .sub(r?.cost ?? 0)
          .toFixed(2),
      };
    });

    const cashMap = new Map(cash.map((r) => [`${r.method}:${r.currency}`, r.amount]));
    const cashBalances = Object.values(PaymentMethod).flatMap((method) =>
      CURRENCIES.map((currency) => ({
        method,
        currency,
        amount: dec(cashMap.get(`${method}:${currency}`) ?? 0).toFixed(2),
      })),
    );

    const overdue = debts.filter((d) => d.overdue.gt(0));
    const overdueDebts = {
      count: new Set(overdue.map((d) => d.customerId)).size,
      totals: CURRENCIES.map((currency) => ({
        currency,
        amount: overdue
          .filter((d) => d.currency === currency)
          .reduce((s, d) => s.add(d.overdue), dec(0))
          .toFixed(2),
      })),
    };

    return {
      date,
      salesToday,
      ...(canViewCost ? { profitToday } : {}),
      cashBalances,
      overdueDebts,
      lowStockCount: low.length,
      rate,
    };
  }

  private async latestRate(): Promise<ExchangeRateView | null> {
    try {
      return await this.rates.latest();
    } catch (err) {
      if (err instanceof BusinessError && err.code === 'RATE_UNAVAILABLE') return null;
      throw err;
    }
  }
}
