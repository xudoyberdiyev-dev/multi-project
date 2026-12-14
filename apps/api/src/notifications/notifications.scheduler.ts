import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { BUSINESS_TZ } from '../common/time/tashkent';
import { NotificationsService } from './notifications.service';

/** Kunlik eslatmalar — 08:00 (Asia/Tashkent), testdan tashqari (FR-HIS-15). */
@Injectable()
export class NotificationsScheduler {
  private readonly logger = new Logger(NotificationsScheduler.name);

  constructor(private readonly notifications: NotificationsService) {}

  @Cron('0 8 * * *', { name: 'daily-notifications', timeZone: BUSINESS_TZ })
  async daily(): Promise<void> {
    if (process.env.NODE_ENV === 'test') return;
    const r = await this.notifications.runDaily();
    this.logger.log(`notifications: companies=${r.companies} created=${r.created}`);
  }
}
