import { Inject, Injectable, Logger } from '@nestjs/common';
import { Currency, Prisma } from '@prisma/client';
import { BusinessError } from '../common/errors/business-error';
import { formatUnit } from '../common/money/money';
import { dateOnly, formatDateOnly, tashkentDate } from '../common/time/tashkent';
import { PrismaService } from '../prisma/prisma.service';
import { CBU_RATE_CLIENT, CbuRateClient } from './cbu-rate.client';

type Tx = Prisma.TransactionClient;

export interface ExchangeRateView {
  date: string;
  currency: 'USD';
  rate: string;
  /** Kurs sanasi bugundan (Asia/Tashkent) oldin — yangilanmagan (FR-HIS-02). */
  isStale: boolean;
}

/**
 * CBU USD kursi (FR-HIS-01..03): har kuni olinadi, tarix saqlanadi. Olib bo'lmasa oxirgi kurs
 * ishlatiladi va eskirgan deb belgilanadi. Hujjat kursi — hujjat sanasigacha bo'lgan oxirgi kurs.
 */
@Injectable()
export class ExchangeRateService {
  private readonly logger = new Logger(ExchangeRateService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(CBU_RATE_CLIENT) private readonly client: CbuRateClient,
  ) {}

  /** CBU dan kursni olib saqlaydi. Xato log'ga yoziladi, hech qachon tashlanmaydi. */
  async refresh(date: string = tashkentDate()): Promise<boolean> {
    try {
      const fetched = await this.client.fetchUsdRate(date);
      await this.prisma.exchangeRate.upsert({
        where: { date_currency: { date: dateOnly(fetched.date), currency: fetched.currency } },
        create: { date: dateOnly(fetched.date), currency: fetched.currency, rate: fetched.rate },
        update: { rate: fetched.rate, fetchedAt: new Date() },
      });
      this.logger.log(`CBU USD rate for ${fetched.date}: ${fetched.rate}`);
      return true;
    } catch (err) {
      this.logger.warn(
        `CBU rate fetch failed for ${date}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return false;
    }
  }

  async latest(): Promise<ExchangeRateView> {
    const row = await this.prisma.exchangeRate.findFirst({
      where: { currency: Currency.USD },
      orderBy: { date: 'desc' },
    });
    if (!row) throw new BusinessError('RATE_UNAVAILABLE');
    const date = formatDateOnly(row.date);
    return { date, currency: 'USD', rate: formatUnit(row.rate), isStale: date < tashkentDate() };
  }

  /** Eng oxirgi USD kursi (yo'q bo'lsa null) — qoldiq tannarxini so'mga o'tkazish uchun. */
  async latestRate(tx: Tx = this.prisma): Promise<Prisma.Decimal | null> {
    const row = await tx.exchangeRate.findFirst({
      where: { currency: Currency.USD },
      orderBy: { date: 'desc' },
      select: { rate: true },
    });
    return row?.rate ?? null;
  }

  /**
   * Hujjat kursi (FR-HIS-03): sanasi hujjat kuni (Asia/Tashkent) dan kech bo'lmagan oxirgi kurs.
   * Umuman kurs bo'lmasa — 409 RATE_UNAVAILABLE.
   */
  async rateFor(tx: Tx, at: Date): Promise<Prisma.Decimal> {
    const row = await tx.exchangeRate.findFirst({
      where: { currency: Currency.USD, date: { lte: dateOnly(tashkentDate(at)) } },
      orderBy: { date: 'desc' },
      select: { rate: true },
    });
    if (!row) throw new BusinessError('RATE_UNAVAILABLE');
    return row.rate;
  }
}
