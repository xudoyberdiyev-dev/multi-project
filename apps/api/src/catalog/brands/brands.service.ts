import { Injectable } from '@nestjs/common';
import { Brand as BrandRow, Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { AuthUser } from '../../common/auth/auth-user';
import { notFound } from '../../common/errors/api-errors';
import { BusinessError } from '../../common/errors/business-error';
import { PrismaService } from '../../prisma/prisma.service';
import { BrandInput } from '../dto/catalog.dto';

export interface Brand {
  id: string;
  name: string;
}

const toBrand = (b: BrandRow): Brand => ({ id: b.id, name: b.name });

@Injectable()
export class BrandsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(user: AuthUser): Promise<Brand[]> {
    const rows = await this.prisma.brand.findMany({
      where: { companyId: user.companyId },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toBrand);
  }

  async create(user: AuthUser, input: BrandInput): Promise<Brand> {
    return this.prisma.$transaction(async (tx) => {
      await this.assertNameFree(tx, user.companyId, input.name);
      const row = await tx.brand.create({ data: { companyId: user.companyId, name: input.name } });
      await this.audit.log(
        {
          companyId: user.companyId,
          userId: user.userId,
          action: 'brand.create',
          entityType: 'Brand',
          entityId: row.id,
          payload: input,
        },
        tx,
      );
      return toBrand(row);
    });
  }

  async update(user: AuthUser, id: string, input: BrandInput): Promise<Brand> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.brand.findFirst({ where: { id, companyId: user.companyId } });
      if (!existing) throw notFound('Brand not found');
      await this.assertNameFree(tx, user.companyId, input.name, id);
      const row = await tx.brand.update({ where: { id }, data: { name: input.name } });
      await this.audit.log(
        {
          companyId: user.companyId,
          userId: user.userId,
          action: 'brand.update',
          entityType: 'Brand',
          entityId: id,
          payload: input,
        },
        tx,
      );
      return toBrand(row);
    });
  }

  private async assertNameFree(
    tx: Prisma.TransactionClient,
    companyId: string,
    name: string,
    exceptId?: string,
  ): Promise<void> {
    const clash = await tx.brand.findFirst({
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
