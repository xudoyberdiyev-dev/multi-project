import { Injectable } from '@nestjs/common';
import { Currency, OpenPackOrigin, Prisma, StockForm } from '@prisma/client';
import { BusinessError } from '../common/errors/business-error';
import { uuidv7 } from '../common/ids/uuid7';

type Tx = Prisma.TransactionClient;

/**
 * Qoldiq kitobi (ADR-011, ADR-012, ADR-016) — qoldiqni o'qish, qulflash va o'zgartirishning
 * YAGONA joyi. Har o'zgarish:
 *   1) joriy qoldiq jadvalini (StockFullPack, OpenPack/OpenPackItem, StockPiece) yangilaydi;
 *   2) StockMovement yozadi (ishorali miqdor, unitCost 4 xona, partiya valyutasida);
 * va chaqiruvchining tranzaksiyasi ichida bajariladi.
 *
 * Kamaytirishdan oldin qatorlar `SELECT ... FOR UPDATE` bilan qulflanadi (ADR-016), keyin
 * yetarliligi tekshiriladi — parallel so'rovlar manfiy qoldiq hosil qila olmaydi (FR-OMB-04).
 */

/** Harakat kimga tegishli: hujjat, qator, joy, tovar. */
export interface MovementRef {
  companyId: string;
  documentId: string;
  lineId: string | null;
  locationId: string;
  productId: string;
}

export interface FullPackTake {
  batchId: string;
  quantity: number;
  currency: Currency;
  packCost: Prisma.Decimal;
  unitCost: Prisma.Decimal;
  unitsPerPack: number;
}

export interface UnitTake {
  openPackId: string;
  batchId: string;
  size: string;
  quantity: number;
  currency: Currency;
  unitCost: Prisma.Decimal;
}

export interface PieceTake {
  batchId: string;
  size: string;
  quantity: number;
  currency: Currency;
  unitCost: Prisma.Decimal;
}

export interface TakeResult<T> {
  /** Yetarli bo'lsa true va qoldiq kamaytirilgan; aks holda hech narsa yozilmagan. */
  ok: boolean;
  /** So'rov paytidagi mavjud miqdor. */
  available: number;
  takes: T[];
}

export interface StockShortage {
  lineIndex: number;
  productId: string;
  size: string;
  requested: number;
  available: number;
}

/** Bir hujjat qatorlari bo'yicha yetishmovchiliklarni yig'adi va bitta 409 qaytaradi. */
export class Shortages {
  private readonly items: StockShortage[] = [];

  add(item: StockShortage): void {
    this.items.push(item);
  }

  get list(): readonly StockShortage[] {
    return this.items;
  }

  throwIfAny(): void {
    if (this.items.length) {
      throw new BusinessError(
        'STOCK_INSUFFICIENT',
        'Not enough stock for one or more lines',
        this.items.map((i) => ({ ...i })),
      );
    }
  }
}

interface MovementRow {
  id: string;
  lineId: string | null;
  locationId: string;
  productId: string;
  batchId: string;
  openPackId: string | null;
  form: StockForm;
  size: string;
  quantity: number;
  unitCost: Prisma.Decimal;
}

export interface ReverseOptions {
  companyId: string;
  originalDocumentId: string;
  reversalDocumentId: string;
  /** Asl qator id → teskari hujjat qatori id. */
  lineMap: ReadonlyMap<string, string>;
  /** Asl qator id → qator indeksi (xato tafsilotlari uchun). */
  lineIndex: ReadonlyMap<string, number>;
}

/** Faqat berilgan partiyalardan olish (berilmasa — hamma partiyalar, FIFO). */
export interface BatchFilter {
  batchIds?: readonly string[];
}

function batchSql(filter: BatchFilter): Prisma.Sql {
  if (!filter.batchIds) return Prisma.empty;
  return Prisma.sql`AND b.id = ANY(${[...filter.batchIds]}::uuid[])`;
}

@Injectable()
export class StockService {
  // ───────────────────────────── kiritish (+) ─────────────────────────────

  /** To'liq qadoqlar qo'shadi (kirim, ko'chirish manzili). unitCost = qadoq tannarxi. */
  async addFullPacks(
    tx: Tx,
    ref: MovementRef,
    batchId: string,
    quantity: number,
    packCost: Prisma.Decimal.Value,
  ): Promise<void> {
    assertPositive(quantity);
    await this.upsertFullPack(tx, ref.companyId, ref.locationId, batchId, quantity);
    await this.writeMovements(tx, [
      { ...ref, batchId, form: StockForm.FULL_PACK, size: '', quantity, unitCost: packCost },
    ]);
  }

  /** Dona tovar qo'shadi. */
  async addPieces(
    tx: Tx,
    ref: MovementRef,
    batchId: string,
    size: string,
    quantity: number,
    unitCost: Prisma.Decimal.Value,
  ): Promise<void> {
    assertPositive(quantity);
    await this.upsertPiece(tx, ref.companyId, ref.locationId, batchId, size, quantity);
    await this.writeMovements(tx, [
      { ...ref, batchId, form: StockForm.PIECE, size, quantity, unitCost },
    ]);
  }

  /**
   * Partiya tarkibi (BatchPackItem) bilan yangi ochiq qadoq yaratadi va juftlarni kiritadi
   * (FR-OMB-05). To'liq qadoqni kamaytirish — chaqiruvchining ishi (`takeFullPacks`).
   */
  async openPackFromBatch(
    tx: Tx,
    ref: MovementRef,
    batchId: string,
    openedAt: Date,
  ): Promise<string> {
    const batch = await tx.batch.findUniqueOrThrow({
      where: { id: batchId },
      select: { unitCost: true, packItems: { orderBy: { size: 'asc' } } },
    });
    const items = batch.packItems.filter((i) => i.quantity > 0);
    if (!items.length) throw new Error(`Batch ${batchId} has no pack composition`);

    const openPackId = uuidv7();
    await tx.openPack.create({
      data: {
        id: openPackId,
        companyId: ref.companyId,
        locationId: ref.locationId,
        batchId,
        origin: OpenPackOrigin.OPENED,
        openedAt,
        documentId: ref.documentId,
        items: {
          create: items.map((i) => ({
            companyId: ref.companyId,
            size: i.size,
            quantity: i.quantity,
          })),
        },
      },
    });
    await this.writeMovements(
      tx,
      items.map((i) => ({
        ...ref,
        batchId,
        openPackId,
        form: StockForm.OPEN_PACK_UNIT,
        size: i.size,
        quantity: i.quantity,
        unitCost: batch.unitCost,
      })),
    );
    return openPackId;
  }

  /**
   * Ochiq qadoqqa juftlar qo'shadi (ko'chirish manzili, qaytarish). Joyda shu partiyaning OPEN
   * qadog'i bo'lsa — unga (eng eskisiga), aks holda `origin` (ko'chirishda OPENED, qaytarishda
   * RETURN), documentId = shu hujjat bilan yangisi. To'liq qadoq hech qachon qayta paydo bo'lmaydi.
   */
  async addUnits(
    tx: Tx,
    ref: MovementRef,
    batchId: string,
    size: string,
    quantity: number,
    unitCost: Prisma.Decimal.Value,
    openedAt: Date,
    origin: OpenPackOrigin = OpenPackOrigin.OPENED,
  ): Promise<string> {
    assertPositive(quantity);
    const found = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "OpenPack"
      WHERE "companyId" = ${ref.companyId}::uuid AND "locationId" = ${ref.locationId}::uuid
        AND "batchId" = ${batchId}::uuid AND status = 'OPEN'::"OpenPackStatus"
      ORDER BY "openedAt" ASC, id ASC
      LIMIT 1
      FOR UPDATE`;
    let openPackId = found[0]?.id;
    if (!openPackId) {
      openPackId = uuidv7();
      await tx.openPack.create({
        data: {
          id: openPackId,
          companyId: ref.companyId,
          locationId: ref.locationId,
          batchId,
          origin,
          openedAt,
          documentId: ref.documentId,
        },
      });
    }
    await this.upsertOpenPackItem(tx, ref.companyId, openPackId, size, quantity);
    await this.writeMovements(tx, [
      {
        ...ref,
        batchId,
        openPackId,
        form: StockForm.OPEN_PACK_UNIT,
        size,
        quantity,
        unitCost,
      },
    ]);
    return openPackId;
  }

  // ───────────────────────────── chiqarish (−), FIFO ─────────────────────────────

  /**
   * To'liq qadoqlarni FIFO (partiya receivedAt bo'yicha) oladi. `batchIds` — faqat shu
   * partiyalardan (yetkazib beruvchiga qaytarish, qaytgan tovarni brak qilish).
   */
  async takeFullPacks(
    tx: Tx,
    ref: MovementRef,
    quantity: number,
    filter: BatchFilter = {},
  ): Promise<TakeResult<FullPackTake>> {
    assertPositive(quantity);
    const rows = await tx.$queryRaw<
      {
        batchId: string;
        quantity: number;
        currency: Currency;
        packCost: Prisma.Decimal | null;
        unitCost: Prisma.Decimal;
        unitsPerPack: number | null;
      }[]
    >`
      SELECT sfp."batchId", sfp.quantity, b.currency::text AS currency, b."packCost",
             b."unitCost", b."unitsPerPack"
      FROM "StockFullPack" sfp
      JOIN "Batch" b ON b.id = sfp."batchId"
      WHERE sfp."companyId" = ${ref.companyId}::uuid AND sfp."locationId" = ${ref.locationId}::uuid
        AND b."productId" = ${ref.productId}::uuid AND sfp.quantity > 0 ${batchSql(filter)}
      ORDER BY b."receivedAt" ASC, b.id ASC
      FOR UPDATE OF sfp`;
    const available = rows.reduce((s, r) => s + r.quantity, 0);
    if (available < quantity) return { ok: false, available, takes: [] };

    const takes: FullPackTake[] = [];
    let left = quantity;
    for (const r of rows) {
      if (left === 0) break;
      const n = Math.min(left, r.quantity);
      left -= n;
      await tx.stockFullPack.update({
        where: { locationId_batchId: { locationId: ref.locationId, batchId: r.batchId } },
        data: { quantity: { decrement: n } },
      });
      takes.push({
        batchId: r.batchId,
        quantity: n,
        currency: r.currency,
        packCost: r.packCost ?? new Prisma.Decimal(0),
        unitCost: r.unitCost,
        unitsPerPack: r.unitsPerPack ?? 0,
      });
    }
    await this.writeMovements(
      tx,
      takes.map((t) => ({
        ...ref,
        batchId: t.batchId,
        form: StockForm.FULL_PACK,
        size: '',
        quantity: -t.quantity,
        unitCost: t.packCost,
      })),
    );
    return { ok: true, available, takes };
  }

  /**
   * Ochiq qadoqlardan juftlarni FIFO (eng eski openedAt) oladi (FR-OMB-08).
   * Bo'shagan qadoq EMPTY bo'ladi va qoldiqdan yo'qoladi (FR-OMB-07).
   */
  async takeUnits(
    tx: Tx,
    ref: MovementRef,
    size: string,
    quantity: number,
    filter: BatchFilter = {},
  ): Promise<TakeResult<UnitTake>> {
    assertPositive(quantity);
    const rows = await tx.$queryRaw<
      {
        openPackId: string;
        batchId: string;
        quantity: number;
        currency: Currency;
        unitCost: Prisma.Decimal;
      }[]
    >`
      SELECT op.id AS "openPackId", op."batchId", opi.quantity, b.currency::text AS currency,
             b."unitCost"
      FROM "OpenPackItem" opi
      JOIN "OpenPack" op ON op.id = opi."openPackId"
      JOIN "Batch" b ON b.id = op."batchId"
      WHERE op."companyId" = ${ref.companyId}::uuid AND op."locationId" = ${ref.locationId}::uuid
        AND b."productId" = ${ref.productId}::uuid AND op.status = 'OPEN'::"OpenPackStatus"
        AND opi.size = ${size} AND opi.quantity > 0 ${batchSql(filter)}
      ORDER BY op."openedAt" ASC, b."receivedAt" ASC, op.id ASC
      FOR UPDATE OF op, opi`;
    const available = rows.reduce((s, r) => s + r.quantity, 0);
    if (available < quantity) return { ok: false, available, takes: [] };

    const takes: UnitTake[] = [];
    let left = quantity;
    for (const r of rows) {
      if (left === 0) break;
      const n = Math.min(left, r.quantity);
      left -= n;
      await tx.openPackItem.update({
        where: { openPackId_size: { openPackId: r.openPackId, size } },
        data: { quantity: { decrement: n } },
      });
      await this.markEmptyIfDrained(tx, r.openPackId);
      takes.push({
        openPackId: r.openPackId,
        batchId: r.batchId,
        size,
        quantity: n,
        currency: r.currency,
        unitCost: r.unitCost,
      });
    }
    await this.writeMovements(
      tx,
      takes.map((t) => ({
        ...ref,
        batchId: t.batchId,
        openPackId: t.openPackId,
        form: StockForm.OPEN_PACK_UNIT,
        size,
        quantity: -t.quantity,
        unitCost: t.unitCost,
      })),
    );
    return { ok: true, available, takes };
  }

  /**
   * Juft sotuvi uchun qadoq ochish (FR-OMB-06): `size` o'lchami bor partiyalarning to'liq
   * qadoqlarini FIFO bo'yicha qulflab, `pairsNeeded` juftni qoplash uchun kerakli sonini oladi.
   * Qoplab bo'lmasa — hech narsa yozilmaydi (`ok: false`, `available` — qoplanadigan juftlar).
   * `apply = false` — faqat qulflab hisoblaydi (nechta qadoq kerak), hech narsa yozmaydi.
   * Olingan qadoqlarni ochish — chaqiruvchining ishi (`openPackFromBatch`).
   */
  async takeFullPacksForSize(
    tx: Tx,
    ref: MovementRef,
    size: string,
    pairsNeeded: number,
    apply = true,
  ): Promise<TakeResult<FullPackTake>> {
    assertPositive(pairsNeeded);
    const rows = await tx.$queryRaw<
      {
        batchId: string;
        quantity: number;
        perPack: number;
        currency: Currency;
        packCost: Prisma.Decimal | null;
        unitCost: Prisma.Decimal;
        unitsPerPack: number | null;
      }[]
    >`
      SELECT sfp."batchId", sfp.quantity, bpi.quantity AS "perPack", b.currency::text AS currency,
             b."packCost", b."unitCost", b."unitsPerPack"
      FROM "StockFullPack" sfp
      JOIN "Batch" b ON b.id = sfp."batchId"
      JOIN "BatchPackItem" bpi ON bpi."batchId" = b.id AND bpi.size = ${size}
      WHERE sfp."companyId" = ${ref.companyId}::uuid AND sfp."locationId" = ${ref.locationId}::uuid
        AND b."productId" = ${ref.productId}::uuid AND sfp.quantity > 0 AND bpi.quantity > 0
      ORDER BY b."receivedAt" ASC, b.id ASC
      FOR UPDATE OF sfp`;
    const available = rows.reduce((s, r) => s + r.quantity * r.perPack, 0);
    if (available < pairsNeeded) return { ok: false, available, takes: [] };

    const takes: FullPackTake[] = [];
    let left = pairsNeeded;
    for (const r of rows) {
      if (left <= 0) break;
      const n = Math.min(r.quantity, Math.ceil(left / r.perPack));
      left -= n * r.perPack;
      takes.push({
        batchId: r.batchId,
        quantity: n,
        currency: r.currency,
        packCost: r.packCost ?? new Prisma.Decimal(0),
        unitCost: r.unitCost,
        unitsPerPack: r.unitsPerPack ?? 0,
      });
    }
    if (!apply) return { ok: true, available, takes };
    for (const t of takes) {
      await tx.stockFullPack.update({
        where: { locationId_batchId: { locationId: ref.locationId, batchId: t.batchId } },
        data: { quantity: { decrement: t.quantity } },
      });
    }
    await this.writeMovements(
      tx,
      takes.map((t) => ({
        ...ref,
        batchId: t.batchId,
        form: StockForm.FULL_PACK,
        size: '',
        quantity: -t.quantity,
        unitCost: t.packCost,
      })),
    );
    return { ok: true, available, takes };
  }

  /**
   * Aniq bitta ochiq qadoqdan juftlar oladi (yarim qadoq: xaridor tanlagan juftlar aynan
   * ochilgan qadoqdan chiqadi, FR-SAV-04). Qolgan juftlar shu qadoqda qoladi.
   */
  async takeUnitsFromPack(
    tx: Tx,
    ref: MovementRef,
    openPackId: string,
    size: string,
    quantity: number,
  ): Promise<TakeResult<UnitTake>> {
    assertPositive(quantity);
    const rows = await tx.$queryRaw<
      { batchId: string; quantity: number; currency: Currency; unitCost: Prisma.Decimal }[]
    >`
      SELECT op."batchId", opi.quantity, b.currency::text AS currency, b."unitCost"
      FROM "OpenPackItem" opi
      JOIN "OpenPack" op ON op.id = opi."openPackId"
      JOIN "Batch" b ON b.id = op."batchId"
      WHERE op.id = ${openPackId}::uuid AND op."companyId" = ${ref.companyId}::uuid
        AND op."locationId" = ${ref.locationId}::uuid AND op.status = 'OPEN'::"OpenPackStatus"
        AND opi.size = ${size}
      FOR UPDATE OF op, opi`;
    const r = rows[0];
    const available = r?.quantity ?? 0;
    if (!r || available < quantity) return { ok: false, available, takes: [] };

    await tx.openPackItem.update({
      where: { openPackId_size: { openPackId, size } },
      data: { quantity: { decrement: quantity } },
    });
    await this.markEmptyIfDrained(tx, openPackId);
    const take: UnitTake = {
      openPackId,
      batchId: r.batchId,
      size,
      quantity,
      currency: r.currency,
      unitCost: r.unitCost,
    };
    await this.writeMovements(tx, [
      {
        ...ref,
        batchId: take.batchId,
        openPackId,
        form: StockForm.OPEN_PACK_UNIT,
        size,
        quantity: -quantity,
        unitCost: take.unitCost,
      },
    ]);
    return { ok: true, available, takes: [take] };
  }

  /** Dona tovarni FIFO (partiya receivedAt) oladi; `filter` — faqat shu partiyalardan. */
  async takePieces(
    tx: Tx,
    ref: MovementRef,
    size: string,
    quantity: number,
    filter: BatchFilter = {},
  ): Promise<TakeResult<PieceTake>> {
    assertPositive(quantity);
    const rows = await tx.$queryRaw<
      { batchId: string; quantity: number; currency: Currency; unitCost: Prisma.Decimal }[]
    >`
      SELECT sp."batchId", sp.quantity, b.currency::text AS currency, b."unitCost"
      FROM "StockPiece" sp
      JOIN "Batch" b ON b.id = sp."batchId"
      WHERE sp."companyId" = ${ref.companyId}::uuid AND sp."locationId" = ${ref.locationId}::uuid
        AND b."productId" = ${ref.productId}::uuid AND sp.size = ${size} AND sp.quantity > 0
        ${batchSql(filter)}
      ORDER BY b."receivedAt" ASC, b.id ASC
      FOR UPDATE OF sp`;
    const available = rows.reduce((s, r) => s + r.quantity, 0);
    if (available < quantity) return { ok: false, available, takes: [] };

    const takes: PieceTake[] = [];
    let left = quantity;
    for (const r of rows) {
      if (left === 0) break;
      const n = Math.min(left, r.quantity);
      left -= n;
      await tx.stockPiece.update({
        where: {
          locationId_batchId_size: { locationId: ref.locationId, batchId: r.batchId, size },
        },
        data: { quantity: { decrement: n } },
      });
      takes.push({
        batchId: r.batchId,
        size,
        quantity: n,
        currency: r.currency,
        unitCost: r.unitCost,
      });
    }
    await this.writeMovements(
      tx,
      takes.map((t) => ({
        ...ref,
        batchId: t.batchId,
        form: StockForm.PIECE,
        size,
        quantity: -t.quantity,
        unitCost: t.unitCost,
      })),
    );
    return { ok: true, available, takes };
  }

  // ───────────────────────────── bekor qilish ─────────────────────────────

  /**
   * Asl hujjatning barcha harakatlarini teskari ishora bilan qo'llaydi (FR-TIZ-05).
   * Avval kamayishlar (qulflab, tekshirib), keyin ko'payishlar. Yetmasa — 409 STOCK_INSUFFICIENT
   * (qator va o'lcham bo'yicha jamlangan).
   *
   * Ochiq qadoqdan juftlar ayni shu qadoqqa qaytadi/undan olinadi; shuning uchun PACK_OPEN
   * faqat yaratilgan qadoqlar butun bo'lsa bekor bo'ladi va ular EMPTY bo'ladi.
   */
  async reverseDocumentMovements(tx: Tx, opts: ReverseOptions): Promise<void> {
    const original = await tx.stockMovement.findMany({
      where: { companyId: opts.companyId, documentId: opts.originalDocumentId },
      orderBy: { id: 'asc' },
      select: {
        id: true,
        lineId: true,
        locationId: true,
        productId: true,
        batchId: true,
        openPackId: true,
        form: true,
        size: true,
        quantity: true,
        unitCost: true,
      },
    });
    const decreases = original.filter((m) => m.quantity > 0); // teskarisi − bo'ladi
    const increases = original.filter((m) => m.quantity < 0);

    const short = new Map<string, StockShortage>();
    for (const m of decreases) {
      const available = await this.lockedAvailable(tx, m);
      if (available < m.quantity) {
        const lineIndex = m.lineId ? (opts.lineIndex.get(m.lineId) ?? 0) : 0;
        const key = `${lineIndex}|${m.size}`;
        const prev = short.get(key) ?? {
          lineIndex,
          productId: m.productId,
          size: m.size,
          requested: 0,
          available: 0,
        };
        prev.requested += m.quantity;
        prev.available += Math.max(0, available);
        short.set(key, prev);
        continue;
      }
      await this.applyDelta(tx, opts.companyId, m, -m.quantity);
    }
    if (short.size) {
      const shortages = new Shortages();
      for (const s of short.values()) shortages.add(s);
      shortages.throwIfAny();
    }
    for (const m of increases) await this.applyDelta(tx, opts.companyId, m, -m.quantity);

    await this.writeMovements(
      tx,
      original.map((m) => ({
        companyId: opts.companyId,
        documentId: opts.reversalDocumentId,
        lineId: m.lineId ? (opts.lineMap.get(m.lineId) ?? null) : null,
        locationId: m.locationId,
        productId: m.productId,
        batchId: m.batchId,
        openPackId: m.openPackId,
        form: m.form,
        size: m.size,
        quantity: -m.quantity,
        unitCost: m.unitCost,
      })),
    );
  }

  /** Partiyalarda boshqa hujjatlarning harakatlari bormi (FR-XAR-10). */
  async hasForeignMovements(
    tx: Tx,
    companyId: string,
    batchIds: string[],
    documentId: string,
  ): Promise<boolean> {
    if (!batchIds.length) return false;
    const found = await tx.stockMovement.findFirst({
      where: { companyId, batchId: { in: batchIds }, documentId: { not: documentId } },
      select: { id: true },
    });
    return found !== null;
  }

  // ───────────────────────────── ichki ─────────────────────────────

  /** Bitta aniq qoldiq qatorini qulflab, mavjud miqdorni qaytaradi. */
  private async lockedAvailable(tx: Tx, m: MovementRow): Promise<number> {
    switch (m.form) {
      case StockForm.FULL_PACK: {
        const rows = await tx.$queryRaw<{ quantity: number }[]>`
          SELECT quantity FROM "StockFullPack"
          WHERE "locationId" = ${m.locationId}::uuid AND "batchId" = ${m.batchId}::uuid
          FOR UPDATE`;
        return rows[0]?.quantity ?? 0;
      }
      case StockForm.PIECE: {
        const rows = await tx.$queryRaw<{ quantity: number }[]>`
          SELECT quantity FROM "StockPiece"
          WHERE "locationId" = ${m.locationId}::uuid AND "batchId" = ${m.batchId}::uuid
            AND size = ${m.size}
          FOR UPDATE`;
        return rows[0]?.quantity ?? 0;
      }
      case StockForm.OPEN_PACK_UNIT: {
        if (!m.openPackId) return 0;
        await this.lockOpenPack(tx, m.openPackId);
        // Qulfdan keyin alohida so'rov — eng so'nggi tasdiqlangan qiymat o'qiladi.
        const item = await tx.openPackItem.findUnique({
          where: { openPackId_size: { openPackId: m.openPackId, size: m.size } },
          select: { quantity: true },
        });
        return item?.quantity ?? 0;
      }
    }
  }

  /** Qulflangan (kamayish) yoki yangi (ko'payish) qatorga delta qo'llaydi. Harakat yozmaydi. */
  private async applyDelta(
    tx: Tx,
    companyId: string,
    m: MovementRow,
    delta: number,
  ): Promise<void> {
    switch (m.form) {
      case StockForm.FULL_PACK:
        if (delta > 0) await this.upsertFullPack(tx, companyId, m.locationId, m.batchId, delta);
        else
          await tx.stockFullPack.update({
            where: { locationId_batchId: { locationId: m.locationId, batchId: m.batchId } },
            data: { quantity: { decrement: -delta } },
          });
        return;
      case StockForm.PIECE:
        if (delta > 0)
          await this.upsertPiece(tx, companyId, m.locationId, m.batchId, m.size, delta);
        else
          await tx.stockPiece.update({
            where: {
              locationId_batchId_size: {
                locationId: m.locationId,
                batchId: m.batchId,
                size: m.size,
              },
            },
            data: { quantity: { decrement: -delta } },
          });
        return;
      case StockForm.OPEN_PACK_UNIT: {
        const openPackId = m.openPackId;
        if (!openPackId) throw new Error(`Movement ${m.id} has no openPackId`);
        if (delta > 0) {
          await this.lockOpenPack(tx, openPackId);
          await this.upsertOpenPackItem(tx, companyId, openPackId, m.size, delta);
          // Teskari hujjat juftlarni qaytarsa, bo'shagan qadoq yana OPEN bo'ladi
          // (to'liq qadoqqa aylanmaydi — FR-OMB-07).
          await tx.openPack.updateMany({
            where: { id: openPackId, status: 'EMPTY' },
            data: { status: 'OPEN' },
          });
        } else {
          await tx.openPackItem.update({
            where: { openPackId_size: { openPackId, size: m.size } },
            data: { quantity: { decrement: -delta } },
          });
          await this.markEmptyIfDrained(tx, openPackId);
        }
        return;
      }
    }
  }

  private async lockOpenPack(tx: Tx, openPackId: string): Promise<void> {
    await tx.$queryRaw`SELECT id FROM "OpenPack" WHERE id = ${openPackId}::uuid FOR UPDATE`;
  }

  /** Barcha juftlari 0 bo'lgan ochiq qadoq EMPTY bo'ladi (FR-OMB-07). */
  private async markEmptyIfDrained(tx: Tx, openPackId: string): Promise<void> {
    const left = await tx.openPackItem.aggregate({
      where: { openPackId },
      _sum: { quantity: true },
    });
    if ((left._sum.quantity ?? 0) === 0) {
      await tx.openPack.update({ where: { id: openPackId }, data: { status: 'EMPTY' } });
    }
  }

  private async upsertFullPack(
    tx: Tx,
    companyId: string,
    locationId: string,
    batchId: string,
    quantity: number,
  ): Promise<void> {
    await tx.$executeRaw`
      INSERT INTO "StockFullPack" ("companyId", "locationId", "batchId", quantity)
      VALUES (${companyId}::uuid, ${locationId}::uuid, ${batchId}::uuid, ${quantity})
      ON CONFLICT ("locationId", "batchId")
      DO UPDATE SET quantity = "StockFullPack".quantity + EXCLUDED.quantity`;
  }

  private async upsertPiece(
    tx: Tx,
    companyId: string,
    locationId: string,
    batchId: string,
    size: string,
    quantity: number,
  ): Promise<void> {
    await tx.$executeRaw`
      INSERT INTO "StockPiece" ("companyId", "locationId", "batchId", size, quantity)
      VALUES (${companyId}::uuid, ${locationId}::uuid, ${batchId}::uuid, ${size}, ${quantity})
      ON CONFLICT ("locationId", "batchId", size)
      DO UPDATE SET quantity = "StockPiece".quantity + EXCLUDED.quantity`;
  }

  private async upsertOpenPackItem(
    tx: Tx,
    companyId: string,
    openPackId: string,
    size: string,
    quantity: number,
  ): Promise<void> {
    await tx.$executeRaw`
      INSERT INTO "OpenPackItem" ("openPackId", "companyId", size, quantity)
      VALUES (${openPackId}::uuid, ${companyId}::uuid, ${size}, ${quantity})
      ON CONFLICT ("openPackId", size)
      DO UPDATE SET quantity = "OpenPackItem".quantity + EXCLUDED.quantity`;
  }

  private async writeMovements(
    tx: Tx,
    rows: (MovementRef & {
      batchId: string;
      openPackId?: string | null;
      form: StockForm;
      size: string;
      quantity: number;
      unitCost: Prisma.Decimal.Value;
    })[],
  ): Promise<void> {
    if (!rows.length) return;
    await tx.stockMovement.createMany({
      data: rows.map((r) => ({
        id: uuidv7(),
        companyId: r.companyId,
        documentId: r.documentId,
        lineId: r.lineId,
        locationId: r.locationId,
        productId: r.productId,
        batchId: r.batchId,
        openPackId: r.openPackId ?? null,
        form: r.form,
        size: r.size,
        quantity: r.quantity,
        unitCost: new Prisma.Decimal(r.unitCost).toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP),
      })),
    });
  }
}

function assertPositive(quantity: number): void {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new Error(`Stock quantity must be a positive integer, got ${quantity}`);
  }
}
