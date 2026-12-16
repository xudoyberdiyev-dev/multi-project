import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthUser } from '../common/auth/auth-user';
import { validationError } from '../common/errors/api-errors';
import { DEFAULT_LIMIT, decodeCursor, encodeCursor, Page } from '../common/pagination/cursor';
import { tashkentDayEnd, tashkentDayStart } from '../common/time/tashkent';
import { PrismaService } from '../prisma/prisma.service';
import type { AuditLogQuery } from './audit-logs.controller';

export interface AuditLogView {
  id: string;
  userId: string | null;
  userName: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  payload: Prisma.JsonValue;
  createdAt: string;
}

/** Audit jurnali (FR-TIZ-06): eng yangisi birinchi, kursor `(createdAt, id)`. Faqat o'qiladi. */
@Injectable()
export class AuditLogsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: AuthUser, q: AuditLogQuery): Promise<Page<AuditLogView>> {
    const limit = q.limit ?? DEFAULT_LIMIT;
    const and: Prisma.AuditLogWhereInput[] = [{ companyId: user.companyId }];
    if (q.from) and.push({ createdAt: { gte: tashkentDayStart(q.from) } });
    if (q.to) and.push({ createdAt: { lt: tashkentDayEnd(q.to) } });
    if (q.action) {
      and.push(
        q.action.endsWith('.') ? { action: { startsWith: q.action } } : { action: q.action },
      );
    }
    if (q.entityType) and.push({ entityType: q.entityType });
    if (q.entityId) and.push({ entityId: q.entityId });
    if (q.userId) and.push({ userId: q.userId });
    if (q.cursor) {
      const c = decodeCursor(q.cursor, ['t', 'i']);
      const t = new Date(c.t);
      if (Number.isNaN(t.getTime())) throw validationError('cursor', 'invalid cursor');
      and.push({ OR: [{ createdAt: { lt: t } }, { createdAt: t, id: { lt: c.i } }] });
    }
    const rows = await this.prisma.auditLog.findMany({
      where: { AND: and },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      include: { user: { select: { fullName: true } } },
    });
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page[page.length - 1];
    return {
      items: page.map((r) => ({
        id: r.id,
        userId: r.userId,
        userName: r.user?.fullName ?? null,
        action: r.action,
        entityType: r.entityType,
        entityId: r.entityId,
        payload: r.payload,
        createdAt: r.createdAt.toISOString(),
      })),
      nextCursor:
        hasMore && last ? encodeCursor({ t: last.createdAt.toISOString(), i: last.id }) : null,
    };
  }
}
