import { Module } from '@nestjs/common';
import { CBU_RATE_CLIENT, HttpCbuRateClient } from './cbu-rate.client';
import { ExchangeRateService } from './exchange-rate.service';
import { ExchangeRatesController } from './exchange-rates.controller';
import { ExchangeRatesScheduler } from './exchange-rates.scheduler';

@Module({
  controllers: [ExchangeRatesController],
  providers: [
    ExchangeRateService,
    ExchangeRatesScheduler,
    { provide: CBU_RATE_CLIENT, useClass: HttpCbuRateClient },
  ],
  exports: [ExchangeRateService],
})
export class ExchangeRatesModule {}
