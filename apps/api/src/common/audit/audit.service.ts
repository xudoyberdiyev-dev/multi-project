import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export interface AuditEntry {
  companyId: string;
  userId: string | null;
  /** Masalan `product.create`, `auth.login`. */
  action: string;
  entityType: string;
  entityId?: string | null;
  /** So'rov kiritmasi. Parol va tokenlar hech qachon yozilmaydi. */
  payload?: unknown;
}

const SECRET_KEYS = /pass(word)?|token|code|secret/i;

function scrub(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(scrub);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_KEYS.test(k)) continue;
      out[k] = scrub(v);
    }
    return out;
  }
  return value;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /** O'zgarish bilan bitta tranzaksiyada yozish uchun `tx` beriladi. */
  async log(entry: AuditEntry, tx: Prisma.TransactionClient = this.prisma): Promise<void> {
    const payload =
      entry.payload === undefined
        ? undefined
        : (JSON.parse(JSON.stringify(scrub(entry.payload))) as Prisma.InputJsonValue);
    await tx.auditLog.create({
      data: {
        companyId: entry.companyId,
        userId: entry.userId,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        payload,
      },
    });
  }
}
