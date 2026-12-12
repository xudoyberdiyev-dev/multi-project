import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ApiError } from '../errors/api-errors';
import { PrismaService } from '../../prisma/prisma.service';
import { AccessTokenPayload, AuthUser } from './auth-user';
import { AuthedRequest, IS_PUBLIC_KEY, PERMISSIONS_KEY } from './decorators';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Global guard: `@Public()` bo'lmagan har endpoint uchun Bearer access token talab qiladi,
 * so'ng `@RequirePermission()` kodlarini tekshiradi.
 *
 * Ruxsatlar har so'rovda bazadan yuklanadi (UserRole → Role → RolePermission), token ichida
 * saqlanmaydi: rol o'zgarishi yoki foydalanuvchini o'chirish darhol kuchga kiradi.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) {
      return true;
    }

    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const user = await this.authenticate(req);
    req.user = user;

    const required = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, targets) ?? [];
    if (!required.every((code) => user.permissions.has(code))) {
      throw new ApiError('FORBIDDEN', `Missing permission: ${required.join(', ')}`);
    }
    return true;
  }

  private async authenticate(req: AuthedRequest): Promise<AuthUser> {
    const header = req.headers.authorization ?? '';
    const [scheme, token] = header.split(' ');
    if (scheme?.toLowerCase() !== 'bearer' || !token) {
      throw new ApiError('UNAUTHENTICATED', 'Bearer access token required');
    }

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token, { algorithms: ['HS256'] });
    } catch {
      throw new ApiError('UNAUTHENTICATED', 'Invalid or expired access token');
    }
    if (typeof payload.sub !== 'string' || !UUID_RE.test(payload.sub)) {
      throw new ApiError('UNAUTHENTICATED', 'Invalid access token');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        companyId: true,
        isActive: true,
        roles: {
          select: {
            role: {
              select: { companyId: true, permissions: { select: { permissionCode: true } } },
            },
          },
        },
      },
    });
    if (!user || !user.isActive || user.companyId !== payload.cid) {
      throw new ApiError('UNAUTHENTICATED', 'User is not active');
    }

    const permissions = new Set<string>();
    for (const ur of user.roles) {
      if (ur.role.companyId !== user.companyId) continue; // boshqa kompaniya roli — e'tiborsiz
      for (const rp of ur.role.permissions) permissions.add(rp.permissionCode);
    }
    return { userId: user.id, companyId: user.companyId, permissions };
  }
}
