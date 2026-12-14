import { Module } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PrismaResetCodeStore, RESET_CODE_STORE } from './reset-code.store';
import { TokensService } from './tokens.service';

@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    TokensService,
    // Sprint 5: kodlar bazada (PasswordResetCode) — bir nechta instans va qayta ishga tushish uchun.
    {
      provide: RESET_CODE_STORE,
      inject: [PrismaService],
      useFactory: (prisma: PrismaService) => new PrismaResetCodeStore(prisma),
    },
  ],
  exports: [AuthService],
})
export class AuthModule {}
