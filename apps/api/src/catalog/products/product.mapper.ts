import { Currency, Prisma, ProductUnitKind } from '@prisma/client';
import { formatMoney, wholesaleUnitPrice } from '../../common/money/money';
import { compareSizes } from '../pack-configs/pack-configs.service';

export const productInclude = {
  sizes: true,
  attributes: true,
  packConfig: { select: { totalUnits: true } },
} satisfies Prisma.ProductInclude;

export type ProductRow = Prisma.ProductGetPayload<{ include: typeof productInclude }>;

export interface ProductSize {
  size: string;
  wholesaleUnitPrice: string;
  retailUnitPrice: string;
  isActive: boolean;
}

export interface AttributeValue {
  attributeDefinitionId: string;
  value: string;
}

export interface Product {
  id: string;
  categoryId: string;
  brandId: string | null;
  packConfigId: string | null;
  imageFileId: string | null;
  article: string;
  name: string;
  color: string;
  unitKind: ProductUnitKind;
  minStock: number | null;
  isActive: boolean;
  priceCurrency: Currency;
  wholesalePackPrice: string | null;
  /** Hisoblanadi: wholesalePackPrice / totalUnits, 4 xona; hisoblab bo'lmasa null. */
  wholesaleUnitPrice: string | null;
  retailUnitPrice: string | null;
  sizes: ProductSize[];
  attributes: AttributeValue[];
  /** Barcha joylardagi jami juft/dona (to'liq qadoqlar × partiya juftlari + ochiq + dona). */
  stockUnits: number;
}

export function toProduct(p: ProductRow, stockUnits = 0): Product {
  return {
    id: p.id,
    categoryId: p.categoryId,
    brandId: p.brandId,
    packConfigId: p.packConfigId,
    imageFileId: p.imageFileId,
    article: p.article,
    name: p.name,
    color: p.color,
    unitKind: p.unitKind,
    minStock: p.minStock,
    isActive: p.isActive,
    priceCurrency: p.priceCurrency,
    wholesalePackPrice: formatMoney(p.wholesalePackPrice),
    wholesaleUnitPrice:
      p.unitKind === ProductUnitKind.PACKED
        ? wholesaleUnitPrice(p.wholesalePackPrice, p.packConfig?.totalUnits)
        : null,
    retailUnitPrice: formatMoney(p.retailUnitPrice),
    sizes: p.sizes
      .map((s) => ({
        size: s.size,
        wholesaleUnitPrice: formatMoney(s.wholesaleUnitPrice),
        retailUnitPrice: formatMoney(s.retailUnitPrice),
        isActive: s.isActive,
      }))
      .sort((a, b) => compareSizes(a.size, b.size)),
    attributes: p.attributes
      .map((a) => ({ attributeDefinitionId: a.attributeDefinitionId, value: a.value }))
      .sort((a, b) => a.attributeDefinitionId.localeCompare(b.attributeDefinitionId)),
    stockUnits,
  };
}
