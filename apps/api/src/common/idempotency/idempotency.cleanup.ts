import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { IdempotencyService } from './idempotency.service';

/** Muddati o'tgan Idempotency-Key yozuvlarini har soatda o'chiradi (testdan tashqari). */
@Injectable()
export class IdempotencyCleanup {
  private readonly logger = new Logger(IdempotencyCleanup.name);

  constructor(private readonly idempotency: IdempotencyService) {}

  @Cron('17 * * * *', { name: 'idempotency-cleanup' })
  async hourly(): Promise<void> {
    if (process.env.NODE_ENV === 'test') return;
    try {
      const n = await this.idempotency.purgeExpired();
      if (n) this.logger.log(`Removed ${n} expired idempotency records`);
    } catch (err) {
      this.logger.warn(`Idempotency cleanup failed: ${err instanceof Error ? err.message : err}`);
    }
  }
}
