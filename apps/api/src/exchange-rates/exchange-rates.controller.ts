import { Controller, Get } from '@nestjs/common';
import { ExchangeRateService, ExchangeRateView } from './exchange-rate.service';

@Controller('exchange-rates')
export class ExchangeRatesController {
  constructor(private readonly rates: ExchangeRateService) {}

  /** Har qanday kirgan foydalanuvchi. */
  @Get('latest')
  latest(): Promise<ExchangeRateView> {
    return this.rates.latest();
  }
}
