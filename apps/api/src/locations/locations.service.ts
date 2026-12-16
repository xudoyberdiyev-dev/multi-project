import { Injectable } from '@nestjs/common';
import { Location as LocationRow, LocationType, Prisma } from '@prisma/client';
import { AuditService } from '../common/audit/audit.service';
import { AuthUser } from '../common/auth/auth-user';
import { notFound } from '../common/errors/api-errors';
import { BusinessError } from '../common/errors/business-error';
import { PrismaService } from '../prisma/prisma.service';
import { LocationInput, LocationPatch } from './dto/location.dto';

export interface Location {
  id: string;
  name: string;
  type: LocationType;
  isActive: boolean;
}

const toLocation = (l: LocationRow): Location => ({
  id: l.id,
  name: l.name,
  type: l.type,
  isActive: l.isActive,
});

@Injectable()
export class LocationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(user: AuthUser): Promise<Location[]> {
    const rows = await this.prisma.location.findMany({
      where: { companyId: user.companyId },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toLocation);
  }

  async create(user: AuthUser, input: LocationInput): Promise<Location> {
    return this.prisma.$transaction(async (tx) => {
      await this.assertNameFree(tx, user.companyId, input.name);
      const row = await tx.location.create({
        data: {
          companyId: user.companyId,
          name: input.name,
          type: input.type,
          isActive: input.isActive ?? true,
        },
      });
      await this.audit.log(
        {
          companyId: user.companyId,
          userId: user.userId,
          action: 'location.create',
          entityType: 'Location',
          entityId: row.id,
          payload: input,
        },
        tx,
      );
      return toLocation(row);
    });
  }

  async update(user: AuthUser, id: string, input: LocationPatch): Promise<Location> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.location.findFirst({ where: { id, companyId: user.companyId } });
      if (!existing) throw notFound('Location not found');
      if (input.name !== undefined) await this.assertNameFree(tx, user.companyId, input.name, id);
      const row = await tx.location.update({
        where: { id },
        data: { name: input.name, type: input.type, isActive: input.isActive },
      });
      await this.audit.log(
        {
          companyId: user.companyId,
          userId: user.userId,
          action: 'location.update',
          entityType: 'Location',
          entityId: id,
          payload: input,
        },
        tx,
      );
      return toLocation(row);
    });
  }

  private async assertNameFree(
    tx: Prisma.TransactionClient,
    companyId: string,
    name: string,
    exceptId?: string,
  ): Promise<void> {
    const clash = await tx.location.findFirst({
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
