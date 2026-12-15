import { Injectable } from '@nestjs/common';
import { Currency, Prisma, ProductUnitKind } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { AuthUser } from '../../common/auth/auth-user';
import { notFound, validationError } from '../../common/errors/api-errors';
import { BusinessError } from '../../common/errors/business-error';
import { DEFAULT_LIMIT, decodeCursor, encodeCursor, Page } from '../../common/pagination/cursor';
import { PrismaService } from '../../prisma/prisma.service';
import { StockQueryService } from '../../stock/stock-query.service';
import { barcodeCandidates, validateBarcode } from '../barcodes/barcode-rules';
import { dropIncompatibleBarcodes, replaceBarcodes } from '../barcodes/product-barcodes';
import {
  AttributeValueInput,
  ProductInput,
  ProductListQuery,
  ProductPatch,
  ProductPricesInput,
} from '../dto/product.dto';
import { Product, ProductBarcode, productInclude, toProduct } from './product.mapper';

export interface BarcodeLookup {
  product: Product;
  /** Topilgan kod va u bildiradigan birlik (qadoq yoki o'lcham). */
  match: ProductBarcode;
}

type Tx = Prisma.TransactionClient;

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly stock: StockQueryService,
  ) {}

  /** Kursor bilan sahifalash; tartib: name, id (barqaror). */
  async list(user: AuthUser, query: ProductListQuery): Promise<Page<Product>> {
    const limit = query.limit ?? DEFAULT_LIMIT;
    const and: Prisma.ProductWhereInput[] = [{ companyId: user.companyId }];

    if (query.categoryId) and.push({ categoryId: query.categoryId });
    if (query.q) {
      const contains = { contains: query.q, mode: 'insensitive' as const };
      const or: Prisma.ProductWhereInput[] = [
        { name: contains },
        { article: contains },
        { brand: { name: contains } },
      ];
      // Shtrix-kod — faqat aniq moslik (teng kuchli GTIN ko'rinishlari bilan).
      const codes = barcodeCandidates(query.q);
      if (codes.length) or.push({ barcodes: { some: { code: { in: codes } } } });
      and.push({ OR: or });
    }
    if (query.cursor) {
      const c = decodeCursor(query.cursor, ['n', 'i']);
      and.push({ OR: [{ name: { gt: c.n } }, { name: c.n, id: { gt: c.i } }] });
    }

    const rows = await this.prisma.product.findMany({
      where: { AND: and },
      include: productInclude,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: limit + 1,
    });
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page[page.length - 1];
    const units = await this.stock.totalUnitsByProduct(
      user.companyId,
      page.map((p) => p.id),
    );
    return {
      items: page.map((p) => toProduct(p, units.get(p.id) ?? 0)),
      nextCursor: hasMore && last ? encodeCursor({ n: last.name, i: last.id }) : null,
    };
  }

  async get(user: AuthUser, id: string, tx: Tx = this.prisma): Promise<Product> {
    const row = await tx.product.findFirst({
      where: { id, companyId: user.companyId },
      include: productInclude,
    });
    if (!row) throw notFound('Product not found');
    const units = await this.stock.totalUnitsByProduct(user.companyId, [row.id]);
    return toProduct(row, units.get(row.id) ?? 0);
  }

  /**
   * GET /products/barcode/{code}: aniq qidiruv. Kod teng kuchli GTIN ko'rinishlari bilan
   * solishtiriladi (UPC-A ↔ EAN-13 0 bilan, UPC-E ↔ UPC-A); avval aynan mos kelgani.
   */
  async findByBarcode(user: AuthUser, raw: string): Promise<BarcodeLookup> {
    const check = validateBarcode(raw);
    if (!check.ok) throw validationError('code', `invalid barcode (${check.error})`);
    const rows = await this.prisma.productBarcode.findMany({
      where: { companyId: user.companyId, code: { in: barcodeCandidates(check.code) } },
      select: { productId: true, code: true, unit: true, size: true },
    });
    const hit = rows.find((r) => r.code === check.code) ?? rows[0];
    if (!hit) throw notFound('Barcode not found');
    const product = await this.get(user, hit.productId);
    return { product, match: { code: hit.code, unit: hit.unit, size: hit.size } };
  }

  async create(user: AuthUser, input: ProductInput): Promise<Product> {
    return this.prisma.$transaction(async (tx) => {
      const cid = user.companyId;
      await this.assertCategory(tx, cid, input.categoryId);
      if (input.brandId) await this.assertBrand(tx, cid, input.brandId);
      if (input.packConfigId) await this.assertPackConfig(tx, cid, input.packConfigId);

      this.assertPackRule(input.unitKind, input.packConfigId ?? null);
      if (input.attributes?.length) {
        await this.assertAttributes(tx, cid, input.categoryId, input.attributes);
      }
      const color = input.color ?? '';
      await this.assertArticleFree(tx, cid, input.article, color);

      const row = await tx.product.create({
        data: {
          companyId: cid,
          categoryId: input.categoryId,
          brandId: input.brandId ?? null,
          packConfigId: input.packConfigId ?? null,
          article: input.article,
          name: input.name,
          color,
          unitKind: input.unitKind,
          minStock: input.minStock ?? null,
          isActive: input.isActive ?? true,
          // Narxlar PUT /products/{id}/prices orqali; valyuta standart UZS.
          priceCurrency: Currency.UZS,
          attributes: {
            create: (input.attributes ?? []).map((a) => ({
              companyId: cid,
              attributeDefinitionId: a.attributeDefinitionId,
              value: a.value,
            })),
          },
        },
      });
      if (input.barcodes?.length) {
        await replaceBarcodes(
          tx,
          {
            companyId: cid,
            productId: row.id,
            unitKind: input.unitKind,
            packConfigId: input.packConfigId ?? null,
          },
          input.barcodes,
        );
      }
      await this.audit.log(
        {
          companyId: cid,
          userId: user.userId,
          action: 'product.create',
          entityType: 'Product',
          entityId: row.id,
          payload: input,
        },
        tx,
      );
      return this.get(user, row.id, tx);
    });
  }

  async update(user: AuthUser, id: string, input: ProductPatch): Promise<Product> {
    return this.prisma.$transaction(async (tx) => {
      const cid = user.companyId;
      const existing = await tx.product.findFirst({ where: { id, companyId: cid } });
      if (!existing) throw notFound('Product not found');

      if (input.categoryId !== undefined) await this.assertCategory(tx, cid, input.categoryId);
      if (input.brandId) await this.assertBrand(tx, cid, input.brandId);
      if (input.packConfigId) await this.assertPackConfig(tx, cid, input.packConfigId);

      const unitKind = input.unitKind ?? existing.unitKind;
      const kindChanged = unitKind !== existing.unitKind;
      let packConfigId =
        input.packConfigId !== undefined ? input.packConfigId : existing.packConfigId;
      // PIECE ga o'tishda konfiguratsiya avtomatik olib tashlanadi (aniq berilmagan bo'lsa).
      if (kindChanged && unitKind === ProductUnitKind.PIECE && input.packConfigId === undefined) {
        packConfigId = null;
      }
      this.assertPackRule(unitKind, packConfigId);

      const categoryId = input.categoryId ?? existing.categoryId;
      const categoryChanged = categoryId !== existing.categoryId;
      if (input.attributes?.length) {
        await this.assertAttributes(tx, cid, categoryId, input.attributes);
      }

      const article = input.article ?? existing.article;
      const color = input.color ?? existing.color;
      if (article !== existing.article || color !== existing.color) {
        await this.assertArticleFree(tx, cid, article, color, id);
      }

      if (input.attributes !== undefined || categoryChanged) {
        // Belgilar kategoriyaga bog'liq: kategoriya o'zgarsa eskilari o'chadi.
        await tx.productAttributeValue.deleteMany({ where: { productId: id } });
        if (input.attributes?.length) {
          await tx.productAttributeValue.createMany({
            data: input.attributes.map((a) => ({
              productId: id,
              companyId: cid,
              attributeDefinitionId: a.attributeDefinitionId,
              value: a.value,
            })),
          });
        }
      }

      // Turi o'zgarsa, eski turdagi narxlar endi ma'nosiz — tozalanadi.
      const priceReset: Prisma.ProductUncheckedUpdateInput = {};
      if (kindChanged && unitKind === ProductUnitKind.PIECE) {
        priceReset.wholesalePackPrice = null;
        priceReset.retailUnitPrice = null;
      }
      if (kindChanged && unitKind === ProductUnitKind.PACKED) {
        await tx.productSize.deleteMany({ where: { productId: id } });
      }

      await tx.product.update({
        where: { id },
        data: {
          categoryId,
          brandId: input.brandId,
          packConfigId,
          article,
          name: input.name,
          color,
          unitKind,
          minStock: input.minStock,
          isActive: input.isActive,
          ...priceReset,
        },
      });
      const barcodeTarget = { companyId: cid, productId: id, unitKind, packConfigId };
      if (input.barcodes !== undefined) {
        await replaceBarcodes(tx, barcodeTarget, input.barcodes);
      } else if (kindChanged) {
        await dropIncompatibleBarcodes(tx, barcodeTarget);
      }
      await this.audit.log(
        {
          companyId: cid,
          userId: user.userId,
          action: 'product.update',
          entityType: 'Product',
          entityId: id,
          payload: input,
        },
        tx,
      );
      return this.get(user, id, tx);
    });
  }

  /**
   * FR-KAT-07: PACKED — wholesalePackPrice va retailUnitPrice majburiy;
   * PIECE — kamida bitta `sizes` qatori. Yetishmasa PRICE_REQUIRED.
   */
  async setPrices(user: AuthUser, id: string, input: ProductPricesInput): Promise<Product> {
    return this.prisma.$transaction(async (tx) => {
      const cid = user.companyId;
      const product = await tx.product.findFirst({ where: { id, companyId: cid } });
      if (!product) throw notFound('Product not found');

      if (product.unitKind === ProductUnitKind.PACKED) {
        if (input.sizes?.length) {
          throw validationError('sizes', 'sizes are only used for PIECE products');
        }
        if (!input.wholesalePackPrice || !input.retailUnitPrice) {
          throw new BusinessError(
            'PRICE_REQUIRED',
            'wholesalePackPrice and retailUnitPrice are required for PACKED products',
          );
        }
        await tx.product.update({
          where: { id },
          data: {
            priceCurrency: input.priceCurrency,
            wholesalePackPrice: input.wholesalePackPrice,
            retailUnitPrice: input.retailUnitPrice,
          },
        });
      } else {
        if (input.wholesalePackPrice != null || input.retailUnitPrice != null) {
          const field = input.wholesalePackPrice != null ? 'wholesalePackPrice' : 'retailUnitPrice';
          throw validationError(field, 'PIECE products are priced per size (use sizes)');
        }
        if (!input.sizes?.length) {
          throw new BusinessError(
            'PRICE_REQUIRED',
            'at least one sizes row is required for PIECE products',
          );
        }
        await tx.productSize.deleteMany({ where: { productId: id } });
        await tx.productSize.createMany({
          data: input.sizes.map((s) => ({
            productId: id,
            companyId: cid,
            size: s.size,
            wholesaleUnitPrice: s.wholesaleUnitPrice,
            retailUnitPrice: s.retailUnitPrice,
            isActive: s.isActive ?? true,
          })),
        });
        await tx.product.update({ where: { id }, data: { priceCurrency: input.priceCurrency } });
      }

      await this.audit.log(
        {
          companyId: cid,
          userId: user.userId,
          action: 'product.prices_update',
          entityType: 'Product',
          entityId: id,
          payload: input,
        },
        tx,
      );
      return this.get(user, id, tx);
    });
  }

  // ── tekshiruvlar ──

  private assertPackRule(unitKind: ProductUnitKind, packConfigId: string | null): void {
    if (unitKind === ProductUnitKind.PACKED && !packConfigId) {
      throw new BusinessError('PACK_CONFIG_REQUIRED');
    }
    if (unitKind === ProductUnitKind.PIECE && packConfigId) {
      throw validationError('packConfigId', 'PIECE products cannot have a pack config');
    }
  }

  private async assertCategory(tx: Tx, companyId: string, id: string): Promise<void> {
    const found = await tx.category.findFirst({ where: { id, companyId }, select: { id: true } });
    if (!found) throw validationError('categoryId', 'category not found');
  }

  private async assertBrand(tx: Tx, companyId: string, id: string): Promise<void> {
    const found = await tx.brand.findFirst({ where: { id, companyId }, select: { id: true } });
    if (!found) throw validationError('brandId', 'brand not found');
  }

  private async assertPackConfig(tx: Tx, companyId: string, id: string): Promise<void> {
    const found = await tx.packConfig.findFirst({
      where: { id, companyId },
      select: { id: true },
    });
    if (!found) throw validationError('packConfigId', 'pack config not found');
  }

  /** Belgilar modelning kategoriyasiga tegishli bo'lishi kerak. */
  private async assertAttributes(
    tx: Tx,
    companyId: string,
    categoryId: string,
    attributes: AttributeValueInput[],
  ): Promise<void> {
    const ids = attributes.map((a) => a.attributeDefinitionId);
    const found = await tx.attributeDefinition.findMany({
      where: { id: { in: ids }, companyId, categoryId },
      select: { id: true },
    });
    const ok = new Set(found.map((f) => f.id));
    const bad = ids.findIndex((i) => !ok.has(i));
    if (bad >= 0) {
      throw validationError(
        `attributes.${bad}.attributeDefinitionId`,
        "attribute does not belong to the product's category",
      );
    }
  }

  /** FR-KAT-06: article + color kompaniya ichida noyob. */
  private async assertArticleFree(
    tx: Tx,
    companyId: string,
    article: string,
    color: string,
    exceptId?: string,
  ): Promise<void> {
    const clash = await tx.product.findFirst({
      where: { companyId, article, color, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    });
    if (clash) throw new BusinessError('ARTICLE_TAKEN');
  }
}
