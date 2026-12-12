import { Injectable } from '@nestjs/common';
import { AttributeDefinition, Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { AuthUser } from '../../common/auth/auth-user';
import { notFound } from '../../common/errors/api-errors';
import { BusinessError } from '../../common/errors/business-error';
import { PrismaService } from '../../prisma/prisma.service';
import { CategoriesService } from '../categories/categories.service';
import { AttributeInput, AttributePatch } from '../dto/catalog.dto';

export interface Attribute {
  id: string;
  categoryId: string;
  name: string;
  sortOrder: number;
}

const toAttribute = (a: AttributeDefinition): Attribute => ({
  id: a.id,
  categoryId: a.categoryId,
  name: a.name,
  sortOrder: a.sortOrder,
});

@Injectable()
export class AttributesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly categories: CategoriesService,
  ) {}

  async list(user: AuthUser, categoryId: string): Promise<Attribute[]> {
    await this.categories.findOwn(user, categoryId);
    const rows = await this.prisma.attributeDefinition.findMany({
      where: { companyId: user.companyId, categoryId },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toAttribute);
  }

  async create(user: AuthUser, categoryId: string, input: AttributeInput): Promise<Attribute> {
    return this.prisma.$transaction(async (tx) => {
      await this.categories.findOwn(user, categoryId, tx);
      await this.assertNameFree(tx, categoryId, input.name);
      const row = await tx.attributeDefinition.create({
        data: {
          companyId: user.companyId,
          categoryId,
          name: input.name,
          sortOrder: input.sortOrder ?? 0,
        },
      });
      await this.audit.log(
        {
          companyId: user.companyId,
          userId: user.userId,
          action: 'attribute.create',
          entityType: 'AttributeDefinition',
          entityId: row.id,
          payload: { categoryId, ...input },
        },
        tx,
      );
      return toAttribute(row);
    });
  }

  async update(user: AuthUser, id: string, input: AttributePatch): Promise<Attribute> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.attributeDefinition.findFirst({
        where: { id, companyId: user.companyId },
      });
      if (!existing) throw notFound('Attribute not found');
      if (input.name !== undefined) {
        await this.assertNameFree(tx, existing.categoryId, input.name, id);
      }
      const row = await tx.attributeDefinition.update({
        where: { id },
        data: { name: input.name, sortOrder: input.sortOrder },
      });
      await this.audit.log(
        {
          companyId: user.companyId,
          userId: user.userId,
          action: 'attribute.update',
          entityType: 'AttributeDefinition',
          entityId: id,
          payload: input,
        },
        tx,
      );
      return toAttribute(row);
    });
  }

  /** Belgi nomi kategoriya ichida noyob. */
  private async assertNameFree(
    tx: Prisma.TransactionClient,
    categoryId: string,
    name: string,
    exceptId?: string,
  ): Promise<void> {
    const clash = await tx.attributeDefinition.findFirst({
      where: {
        categoryId,
        name: { equals: name, mode: 'insensitive' },
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
      select: { id: true },
    });
    if (clash) throw new BusinessError('NAME_TAKEN');
  }
}
