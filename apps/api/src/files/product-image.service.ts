import { Injectable } from '@nestjs/common';
import { FileKind } from '@prisma/client';
import { AuditService } from '../common/audit/audit.service';
import { AuthUser } from '../common/auth/auth-user';
import { notFound } from '../common/errors/api-errors';
import { Product } from '../catalog/products/product.mapper';
import { ProductsService } from '../catalog/products/products.service';
import { PrismaService } from '../prisma/prisma.service';
import { FilesService } from './files.service';
import { UploadedBinary } from './uploaded-file';

@Injectable()
export class ProductImageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
    private readonly products: ProductsService,
    private readonly audit: AuditService,
  ) {}

  async upload(
    user: AuthUser,
    productId: string,
    file: UploadedBinary | undefined,
  ): Promise<Product> {
    const product = await this.prisma.product.findFirst({
      where: { id: productId, companyId: user.companyId },
      select: { id: true },
    });
    if (!product) throw notFound('Product not found');
    const mime = this.files.validateImage(file);
    const body = (file as UploadedBinary).buffer;
    const stored = await this.files.storeImage(user.companyId, FileKind.PRODUCT_IMAGE, body, mime);
    let previous: string | null = null;
    try {
      previous = await this.prisma.$transaction(async (tx) => {
        const row = await tx.product.findUniqueOrThrow({
          where: { id: productId },
          select: { imageFileId: true },
        });
        await tx.product.update({ where: { id: productId }, data: { imageFileId: stored.id } });
        await this.audit.log(
          {
            companyId: user.companyId,
            userId: user.userId,
            action: 'product.image_update',
            entityType: 'Product',
            entityId: productId,
            payload: { fileId: stored.id, mimeType: mime, sizeBytes: stored.sizeBytes },
          },
          tx,
        );
        return row.imageFileId;
      });
    } catch (err) {
      await this.files.remove(stored.id);
      throw err;
    }
    if (previous) await this.files.remove(previous);
    return this.products.get(user, productId);
  }
}
