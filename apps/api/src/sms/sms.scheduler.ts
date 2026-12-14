import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { BUSINESS_TZ } from '../common/time/tashkent';
import { SmsService } from './sms.service';

/** Avtomatik qarz SMS'i — har kuni 10:00 (Asia/Tashkent), testdan tashqari (FR-MIJ-10). */
@Injectable()
export class SmsScheduler {
  private readonly logger = new Logger(SmsScheduler.name);

  constructor(private readonly sms: SmsService) {}

  @Cron('0 10 * * *', { name: 'auto-debt-sms', timeZone: BUSINESS_TZ })
  async daily(): Promise<void> {
    if (process.env.NODE_ENV === 'test') return;
    try {
      const r = await this.sms.runAutoSms();
      this.logger.log(`auto sms: sent=${r.sent} failed=${r.failed} skipped=${r.skipped}`);
    } catch (err) {
      this.logger.error(`auto sms failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
