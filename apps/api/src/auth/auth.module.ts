import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { InMemoryResetCodeStore, RESET_CODE_STORE } from './reset-code.store';
import { LoggingSmsSender, SMS_SENDER } from './sms-sender';
import { TokensService } from './tokens.service';

@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    TokensService,
    { provide: RESET_CODE_STORE, useFactory: () => new InMemoryResetCodeStore() },
    { provide: SMS_SENDER, useClass: LoggingSmsSender },
  ],
  exports: [AuthService],
})
export class AuthModule {}
