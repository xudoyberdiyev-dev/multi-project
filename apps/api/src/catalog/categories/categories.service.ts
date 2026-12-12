import { Injectable } from '@nestjs/common';
import { Category as CategoryRow, Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { AuthUser } from '../../common/auth/auth-user';
import { notFound } from '../../common/errors/api-errors';
import { BusinessError } from '../../common/errors/business-error';
import { PrismaService } from '../../prisma/prisma.service';
import { CategoryInput, CategoryPatch } from '../dto/catalog.dto';

export interface Category {
  id: string;
  name: string;
  isActive: boolean;
}

const toCategory = (c: CategoryRow): Category => ({ id: c.id, name: c.name, isActive: c.isActive });

@Injectable()
export class CategoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(user: AuthUser): Promise<Category[]> {
    const rows = await this.prisma.category.findMany({
      where: { companyId: user.companyId },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toCategory);
  }

  /** Kompaniya ichida kategoriyani topadi; boshqa kompaniyaniki — 404 (ADR-005). */
  async findOwn(user: AuthUser, id: string, tx: Prisma.TransactionClient = this.prisma) {
    const row = await tx.category.findFirst({ where: { id, companyId: user.companyId } });
    if (!row) throw notFound('Category not found');
    return row;
  }

  async create(user: AuthUser, input: CategoryInput): Promise<Category> {
    return this.prisma.$transaction(async (tx) => {
      await this.assertNameFree(tx, user.companyId, input.name);
      const row = await tx.category.create({
        data: { companyId: user.companyId, name: input.name, isActive: input.isActive ?? true },
      });
      await this.audit.log(
        {
          companyId: user.companyId,
          userId: user.userId,
          action: 'category.create',
          entityType: 'Category',
          entityId: row.id,
          payload: input,
        },
        tx,
      );
      return toCategory(row);
    });
  }

  async update(user: AuthUser, id: string, input: CategoryPatch): Promise<Category> {
    return this.prisma.$transaction(async (tx) => {
      await this.findOwn(user, id, tx);
      if (input.name !== undefined) await this.assertNameFree(tx, user.companyId, input.name, id);
      const row = await tx.category.update({
        where: { id },
        data: { name: input.name, isActive: input.isActive },
      });
      await this.audit.log(
        {
          companyId: user.companyId,
          userId: user.userId,
          action: 'category.update',
          entityType: 'Category',
          entityId: id,
          payload: input,
        },
        tx,
      );
      return toCategory(row);
    });
  }

  /** Nom kompaniya ichida noyob (katta-kichik harf farqlanmaydi). */
  private async assertNameFree(
    tx: Prisma.TransactionClient,
    companyId: string,
    name: string,
    exceptId?: string,
  ): Promise<void> {
    const clash = await tx.category.findFirst({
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
