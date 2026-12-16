import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import { AccessTokenPayload } from '../common/auth/auth-user';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { TokenPair } from './dto/auth.dto';

/** Refresh token: 32 tasodifiy bayt, base64url. Bazada faqat SHA-256 xeshi (ADR-017). */
export function generateRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

@Injectable()
export class TokensService {
  constructor(
    private readonly jwt: JwtService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Access + refresh juftini chiqaradi; refresh xeshi berilgan tranzaksiyada saqlanadi. */
  async issue(
    tx: Prisma.TransactionClient,
    user: { id: string; companyId: string },
    deviceName: string | null,
  ): Promise<TokenPair> {
    const payload: AccessTokenPayload = { sub: user.id, cid: user.companyId };
    const accessToken = await this.jwt.signAsync(payload, {
      algorithm: 'HS256',
      expiresIn: this.config.accessTokenTtlSec,
    });
    const refreshToken = generateRefreshToken();
    await tx.refreshToken.create({
      data: {
        companyId: user.companyId,
        userId: user.id,
        tokenHash: hashRefreshToken(refreshToken),
        deviceName,
        expiresAt: new Date(Date.now() + this.config.refreshTokenTtlDays * 24 * 3600 * 1000),
      },
    });
    return { accessToken, refreshToken, expiresIn: this.config.accessTokenTtlSec };
  }

  /** Foydalanuvchining barcha faol refresh tokenlarini bekor qiladi. */
  async revokeAll(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    await tx.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
