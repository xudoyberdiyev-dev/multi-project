import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { BUSINESS_TZ } from '../common/time/tashkent';
import { ExchangeRateService } from './exchange-rate.service';

const isTest = (): boolean => process.env.NODE_ENV === 'test';

/** Har kuni 09:00 (Asia/Tashkent) va ishga tushganda bir marta (testdan tashqari). */
@Injectable()
export class ExchangeRatesScheduler implements OnApplicationBootstrap {
  constructor(private readonly rates: ExchangeRateService) {}

  onApplicationBootstrap(): void {
    if (isTest()) return;
    // Kutilmaydi: ishga tushishni sekinlashtirmaydi; xatolar refresh ichida log'ga yoziladi.
    void this.rates.refresh();
  }

  @Cron('0 9 * * *', { name: 'cbu-usd-rate', timeZone: BUSINESS_TZ })
  async daily(): Promise<void> {
    if (isTest()) return;
    await this.rates.refresh();
  }
}
