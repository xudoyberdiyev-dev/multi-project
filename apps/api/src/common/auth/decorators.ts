import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Request } from 'express';
import type { PermissionCode } from '../../auth/permissions';
import { AuthUser } from './auth-user';

export const IS_PUBLIC_KEY = 'isPublic';
export const PERMISSIONS_KEY = 'requiredPermissions';

/** Ochiq endpoint: token talab qilinmaydi. */
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC_KEY, true);

/** Endpoint uchun ruxsat kodi (ADR-014). Bir nechta berilsa — hammasi kerak. */
export const RequirePermission = (...codes: PermissionCode[]): MethodDecorator & ClassDecorator =>
  SetMetadata(PERMISSIONS_KEY, codes);

export type AuthedRequest = Request & { user?: AuthUser };

/** Joriy foydalanuvchi (guard o'rnatgan). */
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext) => {
  const req = ctx.switchToHttp().getRequest<AuthedRequest>();
  return req.user as AuthUser;
});
