import { Module } from '@nestjs/common';
import { SmsController } from './sms.controller';
import { SmsScheduler } from './sms.scheduler';
import { SmsService } from './sms.service';

@Module({
  controllers: [SmsController],
  providers: [SmsService, SmsScheduler],
  exports: [SmsService],
})
export class SmsModule {}
