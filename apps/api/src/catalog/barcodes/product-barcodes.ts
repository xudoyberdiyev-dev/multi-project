import { BarcodeUnit, Prisma, ProductUnitKind } from '@prisma/client';
import { validationError } from '../../common/errors/api-errors';
import { BusinessError } from '../../common/errors/business-error';
import { BarcodeInput } from '../dto/product.dto';
import { barcodeCandidates } from './barcode-rules';

type Tx = Prisma.TransactionClient;

export interface BarcodeTarget {
  companyId: string;
  productId: string;
  unitKind: ProductUnitKind;
  packConfigId: string | null;
}

/**
 * Tovar shtrix-kodlarini tekshiradi va to'liq almashtiradi (docs/sprint-6.md):
 *  - PACK faqat qadoqli tovarda va o'lchamsiz;
 *  - qadoqli tovarning UNIT kodi — konfiguratsiyadagi o'lchamlardan biri;
 *  - donali tovarning UNIT kodi — istalgan o'lcham ("" — o'lchamsiz), chunki o'lchamlar narx bilan
 *    keyinroq kiritilishi mumkin;
 *  - kod (va uning teng kuchli GTIN ko'rinishlari — `barcodeCandidates`) kompaniyada boshqa tovarda
 *    bo'lmasligi kerak, aks holda 409 BARCODE_TAKEN.
 */
export async function replaceBarcodes(
  tx: Tx,
  target: BarcodeTarget,
  barcodes: BarcodeInput[],
): Promise<void> {
  await assertBarcodes(tx, target, barcodes);
  await tx.productBarcode.deleteMany({ where: { productId: target.productId } });
  if (!barcodes.length) return;
  await tx.productBarcode.createMany({
    data: barcodes.map((b) => ({
      companyId: target.companyId,
      productId: target.productId,
      code: b.code,
      unit: b.unit,
      size: b.size ?? '',
    })),
  });
}

/** Tovar turi o'zgarganda endi mos kelmaydigan kodlarni (donali tovardagi PACK) o'chiradi. */
export async function dropIncompatibleBarcodes(tx: Tx, target: BarcodeTarget): Promise<void> {
  if (target.unitKind === ProductUnitKind.PIECE) {
    await tx.productBarcode.deleteMany({
      where: { productId: target.productId, unit: BarcodeUnit.PACK },
    });
  }
}

async function assertBarcodes(
  tx: Tx,
  target: BarcodeTarget,
  barcodes: BarcodeInput[],
): Promise<void> {
  let packSizes: Set<string> | null = null;
  if (target.unitKind === ProductUnitKind.PACKED && target.packConfigId) {
    const items = await tx.packConfigItem.findMany({
      where: { packConfigId: target.packConfigId },
      select: { size: true },
    });
    packSizes = new Set(items.map((i) => i.size));
  }

  const seen = new Map<string, number>();
  barcodes.forEach((b, i) => {
    const size = b.size ?? '';
    if (b.unit === BarcodeUnit.PACK) {
      if (target.unitKind !== ProductUnitKind.PACKED) {
        throw validationError(`barcodes.${i}.unit`, 'PACK barcodes are only for PACKED products');
      }
      if (size) throw validationError(`barcodes.${i}.size`, 'PACK barcodes have no size');
    } else if (target.unitKind === ProductUnitKind.PACKED) {
      if (!size) throw validationError(`barcodes.${i}.size`, 'size is required for UNIT barcodes');
      if (packSizes && !packSizes.has(size)) {
        throw validationError(`barcodes.${i}.size`, 'size is not in the pack config');
      }
    }
    // Bir so'rovda bir xil kodning ikki ko'rinishi (masalan UPC-A va 0 bilan EAN-13).
    for (const c of barcodeCandidates(b.code)) {
      const other = seen.get(c);
      if (other !== undefined && other !== i) {
        throw validationError(`barcodes.${i}.code`, `same barcode as barcodes.${other}.code`);
      }
      seen.set(c, i);
    }
  });

  if (!barcodes.length) return;
  const clash = await tx.productBarcode.findFirst({
    where: {
      companyId: target.companyId,
      code: { in: [...seen.keys()] },
      productId: { not: target.productId },
    },
    select: { code: true, productId: true },
  });
  if (clash) {
    throw new BusinessError('BARCODE_TAKEN', undefined, [
      { code: clash.code, productId: clash.productId },
    ]);
  }
}
