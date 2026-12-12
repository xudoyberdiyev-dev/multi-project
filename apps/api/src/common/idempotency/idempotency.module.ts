import { Global, Module } from '@nestjs/common';
import { IdempotencyService } from './idempotency.service';
import { IDEMPOTENCY_STORE, InMemoryIdempotencyStore } from './idempotency.store';

@Global()
@Module({
  providers: [
    IdempotencyService,
    { provide: IDEMPOTENCY_STORE, useFactory: () => new InMemoryIdempotencyStore() },
  ],
  exports: [IdempotencyService],
})
export class IdempotencyModule {}
