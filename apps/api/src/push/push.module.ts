import { Logger, Module, OnModuleInit } from '@nestjs/common';
import { PushDevicesController } from './push-devices.controller';
import { PushScheduler } from './push.scheduler';
import { PushService } from './push.service';

@Module({
  controllers: [PushDevicesController],
  providers: [PushService, PushScheduler],
  exports: [PushService],
})
export class PushModule implements OnModuleInit {
  constructor(private readonly push: PushService) {}

  onModuleInit(): void {
    if (!this.push.enabled && process.env.NODE_ENV === 'production') {
      new Logger('Push').warn('PUSH_ENABLED is not "true": push notifications are not sent');
    }
  }
}
