import { Global, Module } from '@nestjs/common';
import { IdempotencyCleanup } from './idempotency.cleanup';
import { IdempotencyService } from './idempotency.service';

@Global()
@Module({
  providers: [IdempotencyService, IdempotencyCleanup],
  exports: [IdempotencyService],
})
export class IdempotencyModule {}
