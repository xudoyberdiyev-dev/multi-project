import { Injectable } from '@nestjs/common';
import { FileKind } from '@prisma/client';
import { AuditService } from '../common/audit/audit.service';
import { AuthUser } from '../common/auth/auth-user';
import { FilesService } from '../files/files.service';
import { UploadedBinary } from '../files/uploaded-file';
import { PrismaService } from '../prisma/prisma.service';
import { CompanyPatch } from './company.dto';

export interface CompanyView {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  logoFileId: string | null;
  /** Imzolangan havola `<img src>` uchun (~1–2 soat amal qiladi); logo bo'lmasa null. */
  logoUrl: string | null;
}

/** Kompaniya sozlamalari (FR-TIZ-04, S-80). */
@Injectable()
export class CompanyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
    private readonly audit: AuditService,
  ) {}

  async get(user: AuthUser): Promise<CompanyView> {
    const c = await this.prisma.company.findUniqueOrThrow({ where: { id: user.companyId } });
    return this.view(c);
  }

  async update(user: AuthUser, input: CompanyPatch): Promise<CompanyView> {
    const data: { name?: string; phone?: string | null; address?: string | null } = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.phone !== undefined) data.phone = input.phone || null;
    if (input.address !== undefined) data.address = input.address || null;
    const c = await this.prisma.$transaction(async (tx) => {
      const row = await tx.company.update({ where: { id: user.companyId }, data });
      await this.audit.log(
        {
          companyId: user.companyId,
          userId: user.userId,
          action: 'company.update',
          entityType: 'Company',
          entityId: user.companyId,
          payload: data,
        },
        tx,
      );
      return row;
    });
    return this.view(c);
  }

  async uploadLogo(user: AuthUser, file: UploadedBinary | undefined): Promise<CompanyView> {
    const mime = this.files.validateImage(file);
    const body = (file as UploadedBinary).buffer;
    const stored = await this.files.storeImage(user.companyId, FileKind.LOGO, body, mime);
    let previous: string | null = null;
    let company;
    try {
      [previous, company] = await this.prisma.$transaction(async (tx) => {
        const before = await tx.company.findUniqueOrThrow({
          where: { id: user.companyId },
          select: { logoFileId: true },
        });
        const row = await tx.company.update({
          where: { id: user.companyId },
          data: { logoFileId: stored.id },
        });
        await this.audit.log(
          {
            companyId: user.companyId,
            userId: user.userId,
            action: 'company.logo_update',
            entityType: 'Company',
            entityId: user.companyId,
            payload: { fileId: stored.id, mimeType: mime, sizeBytes: stored.sizeBytes },
          },
          tx,
        );
        return [before.logoFileId, row] as const;
      });
    } catch (err) {
      await this.files.remove(stored.id);
      throw err;
    }
    if (previous) await this.files.remove(previous);
    return this.view(company);
  }

  private view(c: {
    id: string;
    name: string;
    phone: string | null;
    address: string | null;
    logoFileId: string | null;
  }): CompanyView {
    return {
      id: c.id,
      name: c.name,
      phone: c.phone,
      address: c.address,
      logoFileId: c.logoFileId,
      logoUrl: c.logoFileId ? this.files.signedUrl(c.logoFileId) : null,
    };
  }
}
