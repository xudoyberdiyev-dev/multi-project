import { Body, Controller, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { PasswordChange } from '../auth/dto/auth.dto';
import { AuthService } from '../auth/auth.service';
import { AuditService } from '../common/audit/audit.service';
import { AuthUser } from '../common/auth/auth-user';
import { CurrentUser } from '../common/auth/decorators';
import { PrismaService } from '../prisma/prisma.service';
import { Me, MeUpdate } from './dto/me.dto';

@Controller('me')
export class MeController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  get(@CurrentUser() user: AuthUser): Promise<Me> {
    return this.load(user);
  }

  @Patch()
  async update(@CurrentUser() user: AuthUser, @Body() body: MeUpdate): Promise<Me> {
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.userId },
        data: { fullName: body.fullName, locale: body.locale },
      });
      await this.audit.log(
        {
          companyId: user.companyId,
          userId: user.userId,
          action: 'user.update',
          entityType: 'User',
          entityId: user.userId,
          payload: body,
        },
        tx,
      );
    });
    return this.load(user);
  }

  @Post('password')
  @HttpCode(204)
  async changePassword(@CurrentUser() user: AuthUser, @Body() body: PasswordChange): Promise<void> {
    await this.auth.changePassword(user.userId, body.oldPassword, body.newPassword);
  }

  private async load(user: AuthUser): Promise<Me> {
    const u = await this.prisma.user.findFirstOrThrow({
      where: { id: user.userId, companyId: user.companyId },
    });
    return {
      id: u.id,
      phone: u.phone,
      fullName: u.fullName,
      locale: u.locale,
      companyId: u.companyId,
      permissions: [...user.permissions].sort(),
    };
  }
}
