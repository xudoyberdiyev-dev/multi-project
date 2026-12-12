import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { AuthUser } from '../../common/auth/auth-user';
import { notFound } from '../../common/errors/api-errors';
import { BusinessError } from '../../common/errors/business-error';
import { PrismaService } from '../../prisma/prisma.service';
import { PackConfigInput, PackConfigItemInput, PackConfigPatch } from '../dto/catalog.dto';

export interface PackConfigItem {
  size: string;
  quantity: number;
}

export interface PackConfig {
  id: string;
  name: string;
  totalUnits: number;
  items: PackConfigItem[];
  /** Biror modelga biriktirilganmi. */
  inUse: boolean;
}

const include = {
  items: true,
  _count: { select: { products: true } },
} satisfies Prisma.PackConfigInclude;

type PackConfigRow = Prisma.PackConfigGetPayload<{ include: typeof include }>;

/** O'lchamlarni tabiiy tartibda: "35" < "36" < "40", matnlar ham. */
export const compareSizes = (a: string, b: string): number =>
  a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' }) || (a < b ? -1 : a > b ? 1 : 0);

const toPackConfig = (p: PackConfigRow): PackConfig => ({
  id: p.id,
  name: p.name,
  totalUnits: p.totalUnits,
  items: p.items
    .map((i) => ({ size: i.size, quantity: i.quantity }))
    .sort((a, b) => compareSizes(a.size, b.size)),
  inUse: p._count.products > 0,
});

const sumUnits = (items: PackConfigItemInput[]): number =>
  items.reduce((sum, i) => sum + i.quantity, 0);

@Injectable()
export class PackConfigsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(user: AuthUser): Promise<PackConfig[]> {
    const rows = await this.prisma.packConfig.findMany({
      where: { companyId: user.companyId },
      include,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toPackConfig);
  }

  async create(user: AuthUser, input: PackConfigInput): Promise<PackConfig> {
    return this.prisma.$transaction(async (tx) => {
      await this.assertNameFree(tx, user.companyId, input.name);
      const row = await tx.packConfig.create({
        data: {
          companyId: user.companyId,
          name: input.name,
          totalUnits: sumUnits(input.items),
          items: {
            create: input.items.map((i) => ({
              companyId: user.companyId,
              size: i.size,
              quantity: i.quantity,
            })),
          },
        },
        include,
      });
      await this.audit.log(
        {
          companyId: user.companyId,
          userId: user.userId,
          action: 'pack_config.create',
          entityType: 'PackConfig',
          entityId: row.id,
          payload: input,
        },
        tx,
      );
      return toPackConfig(row);
    });
  }

  /**
   * FR-KAT-05: modelga biriktirilgan konfiguratsiyani o'zgartirib bo'lmaydi (CONFIG_IN_USE).
   * Qator `FOR UPDATE` bilan qulflanadi: shu paytda unga bog'lanayotgan model (FK tekshiruvi
   * KEY SHARE qulfini oladi) bilan poyga bo'lmaydi.
   */
  async update(user: AuthUser, id: string, input: PackConfigPatch): Promise<PackConfig> {
    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "PackConfig"
        WHERE id = ${id}::uuid AND "companyId" = ${user.companyId}::uuid
        FOR UPDATE`;
      if (locked.length === 0) throw notFound('Pack config not found');

      const used = await tx.product.count({ where: { packConfigId: id } });
      if (used > 0) throw new BusinessError('CONFIG_IN_USE');

      if (input.name !== undefined) await this.assertNameFree(tx, user.companyId, input.name, id);

      if (input.items) {
        await tx.packConfigItem.deleteMany({ where: { packConfigId: id } });
        await tx.packConfigItem.createMany({
          data: input.items.map((i) => ({
            packConfigId: id,
            companyId: user.companyId,
            size: i.size,
            quantity: i.quantity,
          })),
        });
      }
      const row = await tx.packConfig.update({
        where: { id },
        data: {
          name: input.name,
          ...(input.items ? { totalUnits: sumUnits(input.items) } : {}),
        },
        include,
      });
      await this.audit.log(
        {
          companyId: user.companyId,
          userId: user.userId,
          action: 'pack_config.update',
          entityType: 'PackConfig',
          entityId: id,
          payload: input,
        },
        tx,
      );
      return toPackConfig(row);
    });
  }

  private async assertNameFree(
    tx: Prisma.TransactionClient,
    companyId: string,
    name: string,
    exceptId?: string,
  ): Promise<void> {
    const clash = await tx.packConfig.findFirst({
      where: {
        companyId,
        name: { equals: name, mode: 'insensitive' },
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
      select: { id: true },
    });
    if (clash) throw new BusinessError('NAME_TAKEN');
  }
}
