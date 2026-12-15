import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PushService } from './push.service';

/** Expo kvitansiyalari — har 5 daqiqada (15 daqiqadan eski chiptalar), testdan tashqari. */
@Injectable()
export class PushScheduler {
  private readonly logger = new Logger(PushScheduler.name);

  constructor(private readonly push: PushService) {}

  @Cron('*/5 * * * *', { name: 'push-receipts' })
  async receipts(): Promise<void> {
    if (process.env.NODE_ENV === 'test' || !this.push.enabled || !this.push.pendingReceipts) return;
    const r = await this.push.checkReceipts();
    if (r.checked) this.logger.log(`push receipts: checked=${r.checked} disabled=${r.disabled}`);
  }
}
