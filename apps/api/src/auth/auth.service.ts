import { randomInt } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { AuditService } from '../common/audit/audit.service';
import { AuthUser } from '../common/auth/auth-user';
import { ApiError } from '../common/errors/api-errors';
import { BusinessError } from '../common/errors/business-error';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { PrismaService } from '../prisma/prisma.service';
import { LoginRequest, ResetConfirm, TokenPair } from './dto/auth.dto';
import { RESET_CODE_STORE, ResetCodeStore } from './reset-code.store';
import { SMS_SENDER, SmsSender } from '../sms/sms-sender';
import { hashRefreshToken, TokensService } from './tokens.service';

export const MAX_FAILED_LOGINS = 5;
export const LOCK_DURATION_MS = 15 * 60 * 1000;

const invalidCredentials = (): ApiError =>
  new ApiError('UNAUTHENTICATED', 'Invalid phone or password');

@Injectable()
export class AuthService {
  /** Mavjud bo'lmagan foydalanuvchi uchun ham bcrypt ishlaydi (vaqt bo'yicha farq bo'lmasin). */
  private readonly dummyHash: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokensService,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(RESET_CODE_STORE) private readonly codes: ResetCodeStore,
    @Inject(SMS_SENDER) private readonly sms: SmsSender,
  ) {
    this.dummyHash = bcrypt.hashSync('dummy-password-for-timing', config.bcryptRounds);
  }

  hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, this.config.bcryptRounds);
  }

  /** FR-TIZ-01: telefon + parol; 5 marta ketma-ket xato → 15 daqiqa blok. */
  async login(input: LoginRequest): Promise<TokenPair> {
    const user = await this.prisma.user.findUnique({ where: { phone: input.phone } });
    if (!user) {
      await bcrypt.compare(input.password, this.dummyHash);
      throw invalidCredentials();
    }

    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) {
      throw new BusinessError('LOGIN_LOCKED');
    }

    const ok = await bcrypt.compare(input.password, user.passwordHash);
    if (!ok) {
      const updated = await this.prisma.user.update({
        where: { id: user.id },
        data: { failedLogins: { increment: 1 } },
        select: { failedLogins: true },
      });
      const locked = updated.failedLogins >= MAX_FAILED_LOGINS;
      if (locked) {
        await this.prisma.user.update({
          where: { id: user.id },
          data: { failedLogins: 0, lockedUntil: new Date(now.getTime() + LOCK_DURATION_MS) },
        });
      }
      // FR-TIZ-06: muvaffaqiyatsiz kirish va bloklanish ham jurnalga (parol yozilmaydi).
      await this.audit.log({
        companyId: user.companyId,
        userId: user.id,
        action: locked ? 'auth.locked' : 'auth.login_failed',
        entityType: 'User',
        entityId: user.id,
        payload: { phone: input.phone, failedLogins: updated.failedLogins },
      });
      if (locked) throw new BusinessError('LOGIN_LOCKED');
      throw invalidCredentials();
    }

    if (!user.isActive) {
      throw new ApiError('UNAUTHENTICATED', 'User is not active');
    }

    const deviceName = input.deviceName || null;
    return this.prisma.$transaction(async (tx) => {
      if (user.failedLogins !== 0 || user.lockedUntil) {
        await tx.user.update({
          where: { id: user.id },
          data: { failedLogins: 0, lockedUntil: null },
        });
      }
      const pair = await this.tokens.issue(tx, user, deviceName);
      await this.audit.log(
        {
          companyId: user.companyId,
          userId: user.id,
          action: 'auth.login',
          entityType: 'User',
          entityId: user.id,
          payload: { phone: input.phone, deviceName },
        },
        tx,
      );
      return pair;
    });
  }

  /**
   * Rotation (ADR-017): eski token bekor qilinadi, yangi juft beriladi.
   * Bekor qilingan token qayta ishlatilsa — 401 va foydalanuvchining barcha tokenlari bekor
   * qilinadi (o'g'irlangan token belgisi).
   */
  async refresh(refreshToken: string): Promise<TokenPair> {
    const tokenHash = hashRefreshToken(refreshToken);
    const result = await this.prisma.$transaction(async (tx) => {
      const stored = await tx.refreshToken.findUnique({
        where: { tokenHash },
        include: { user: { select: { id: true, companyId: true, isActive: true } } },
      });
      if (!stored) return { error: 'invalid' as const };
      if (stored.revokedAt) return { error: 'reused' as const, userId: stored.userId };
      if (stored.expiresAt <= new Date() || !stored.user.isActive) {
        return { error: 'invalid' as const };
      }

      // Parallel so'rovlar bitta tokenni ikki marta almashtira olmasin.
      const revoked = await tx.refreshToken.updateMany({
        where: { id: stored.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (revoked.count !== 1) return { error: 'reused' as const, userId: stored.userId };

      return { pair: await this.tokens.issue(tx, stored.user, stored.deviceName) };
    });

    if ('pair' in result && result.pair) return result.pair;
    if (result.error === 'reused' && result.userId) {
      await this.tokens.revokeAll(this.prisma, result.userId);
    }
    throw new ApiError('UNAUTHENTICATED', 'Invalid refresh token');
  }

  /** Logout: berilgan refresh token bekor qilinadi (faqat o'z tokeni). Doim 204. */
  async logout(user: AuthUser, refreshToken: string): Promise<void> {
    const res = await this.prisma.refreshToken.updateMany({
      where: { tokenHash: hashRefreshToken(refreshToken), userId: user.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (res.count) {
      await this.audit.log({
        companyId: user.companyId,
        userId: user.userId,
        action: 'auth.logout',
        entityType: 'User',
        entityId: user.userId,
      });
    }
  }

  /** FR-TIZ-02: javob telefon bor-yo'qligini oshkor qilmaydi. */
  async requestPasswordReset(phone: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { phone },
      select: { id: true, isActive: true },
    });
    if (!user || !user.isActive) return;

    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    await this.codes.save(phone, code);
    await this.sms.send(phone, `Parolni tiklash kodi: ${code}`);
  }

  async confirmPasswordReset(input: ResetConfirm): Promise<void> {
    const check = await this.codes.verify(input.phone, input.code);
    if (check !== 'ok') throw new BusinessError('CODE_INVALID');

    const user = await this.prisma.user.findUnique({ where: { phone: input.phone } });
    if (!user || !user.isActive) throw new BusinessError('CODE_INVALID');

    const passwordHash = await this.hashPassword(input.newPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash, failedLogins: 0, lockedUntil: null },
      });
      await this.tokens.revokeAll(tx, user.id);
      await this.audit.log(
        {
          companyId: user.companyId,
          userId: user.id,
          action: 'auth.password_reset',
          entityType: 'User',
          entityId: user.id,
        },
        tx,
      );
    });
  }

  async changePassword(userId: string, oldPassword: string, newPassword: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await bcrypt.compare(oldPassword, user.passwordHash))) {
      throw new BusinessError('PASSWORD_WRONG');
    }
    const passwordHash = await this.hashPassword(newPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
      await this.tokens.revokeAll(tx, user.id);
      await this.audit.log(
        {
          companyId: user.companyId,
          userId: user.id,
          action: 'auth.password_change',
          entityType: 'User',
          entityId: user.id,
        },
        tx,
      );
    });
  }
}
