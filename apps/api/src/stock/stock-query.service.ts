import { Injectable } from '@nestjs/common';
import { Currency, OpenPackOrigin, OpenPackStatus, Prisma } from '@prisma/client';
import { AuthUser } from '../common/auth/auth-user';
import { notFound } from '../common/errors/api-errors';
import { formatMoney, formatUnit } from '../common/money/money';
import { DEFAULT_LIMIT, decodeCursor, encodeCursor, Page } from '../common/pagination/cursor';
import { barcodeCandidates } from '../catalog/barcodes/barcode-rules';
import { compareSizes } from '../catalog/pack-configs/pack-configs.service';
import { ExchangeRateService } from '../exchange-rates/exchange-rate.service';
import { PrismaService } from '../prisma/prisma.service';
import { StockListQuery } from './stock.dto';

export interface StockRow {
  productId: string;
  locationId: string;
  fullPacks: number;
  openPackUnits: number;
  pieces: number;
  totalUnits: number;
  /** So'mda, oxirgi kurs bo'yicha; faqat `cost.view` bo'lsa. */
  costValue?: string;
  isLow: boolean;
}

export interface SizeQuantity {
  size: string;
  quantity: number;
}

export interface OpenPackView {
  id: string;
  batchId: string;
  origin: OpenPackOrigin;
  status: OpenPackStatus;
  openedAt: string;
  items: SizeQuantity[];
}

export interface BatchView {
  id: string;
  currency: Currency;
  rate: string;
  packCost?: string | null;
  unitsPerPack: number | null;
  unitCost?: string;
  receivedAt: string;
  packItems: SizeQuantity[];
  /** Shu joydagi shu partiyaning to'liq qadoqlari. */
  fullPacks: number;
}

export interface ProductStock {
  productId: string;
  locationId: string;
  fullPacks: number;
  openPacks: OpenPackView[];
  pieces: SizeQuantity[];
  batches: BatchView[];
}

interface AggRow {
  productId: string;
  locationId: string;
  name: string;
  minStock: number | null;
  fullPacks: number;
  fullUnits: number;
  openPackUnits: number;
  pieces: number;
  cost: Prisma.Decimal | null;
}

const escapeLike = (s: string): string => s.replace(/[\\%_]/g, '\\$&');

/**
 * Qoldiqni o'qish (StockService bilan birga qoldiq kitobining o'qish tomoni).
 * Faqat joriy qoldiq jadvallaridan o'qiydi; hech narsa yozmaydi.
 */
@Injectable()
export class StockQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rates: ExchangeRateService,
  ) {}

  /**
   * Tovar × joy bo'yicha qoldiq (FR-OMB-02, FR-OMB-12). Qatorlar hech bo'lmasa bir marta qoldiq
   * yozuvi bo'lgan juftliklar uchun chiqadi — tugagan tovar ham 0 bilan ko'rinadi (isLow uchun).
   * totalUnits = Σ to'liq qadoq × partiyadagi juftlar + ochiq qadoq juftlari + dona.
   */
  async list(user: AuthUser, query: StockListQuery): Promise<Page<StockRow>> {
    const limit = query.limit ?? DEFAULT_LIMIT;
    const canViewCost = user.permissions.has('cost.view');
    // Partiya faqat kurs bo'lganda yaratiladi (RATE_UNAVAILABLE), shuning uchun qoldiq bo'lsa kurs bor.
    const rate = (await this.rates.latestRate()) ?? new Prisma.Decimal(0);
    const cid = user.companyId;
    const usd = Prisma.sql`(CASE WHEN b.currency = 'USD'::"Currency" THEN ${rate}::numeric ELSE 1 END)`;

    const filters: Prisma.Sql[] = [Prisma.sql`p."companyId" = ${cid}::uuid`];
    if (query.locationId) filters.push(Prisma.sql`g."locationId" = ${query.locationId}::uuid`);
    if (query.categoryId) filters.push(Prisma.sql`p."categoryId" = ${query.categoryId}::uuid`);
    if (query.q) {
      const like = `%${escapeLike(query.q)}%`;
      // Shtrix-kod — aniq moslik (docs/sprint-6.md), nom/artikul — qism bo'yicha.
      const codes = barcodeCandidates(query.q);
      const byBarcode = codes.length
        ? Prisma.sql` OR EXISTS (SELECT 1 FROM "ProductBarcode" pb
             WHERE pb."productId" = p.id AND pb.code = ANY(${codes}::text[]))`
        : Prisma.empty;
      filters.push(Prisma.sql`(p.name ILIKE ${like} OR p.article ILIKE ${like}${byBarcode})`);
    }
    if (query.lowOnly) {
      filters.push(
        Prisma.sql`p."minStock" IS NOT NULL AND (g."fullUnits" + g."openPackUnits" + g.pieces) < p."minStock"`,
      );
    }
    if (query.cursor) {
      const c = decodeCursor(query.cursor, ['n', 'p', 'l']);
      filters.push(
        Prisma.sql`(p.name, p.id, g."locationId") > (${c.n}, ${c.p}::uuid, ${c.l}::uuid)`,
      );
    }

    const rows = await this.prisma.$queryRaw<AggRow[]>`
      WITH s AS (
        SELECT sfp."locationId", b."productId", sfp.quantity AS full_packs,
               sfp.quantity * COALESCE(b."unitsPerPack", 0) AS full_units,
               0 AS open_units, 0 AS pieces,
               sfp.quantity * COALESCE(b."packCost", 0) * ${usd} AS cost
        FROM "StockFullPack" sfp JOIN "Batch" b ON b.id = sfp."batchId"
        WHERE sfp."companyId" = ${cid}::uuid
        UNION ALL
        SELECT op."locationId", b."productId", 0, 0, opi.quantity, 0,
               opi.quantity * b."unitCost" * ${usd}
        FROM "OpenPackItem" opi
        JOIN "OpenPack" op ON op.id = opi."openPackId"
        JOIN "Batch" b ON b.id = op."batchId"
        WHERE op."companyId" = ${cid}::uuid
        UNION ALL
        SELECT sp."locationId", b."productId", 0, 0, 0, sp.quantity,
               sp.quantity * b."unitCost" * ${usd}
        FROM "StockPiece" sp JOIN "Batch" b ON b.id = sp."batchId"
        WHERE sp."companyId" = ${cid}::uuid
      ), g AS (
        SELECT "productId", "locationId",
               SUM(full_packs)::int AS "fullPacks", SUM(full_units)::int AS "fullUnits",
               SUM(open_units)::int AS "openPackUnits", SUM(pieces)::int AS pieces,
               SUM(cost) AS cost
        FROM s GROUP BY "productId", "locationId"
      )
      SELECT g."productId", g."locationId", p.name, p."minStock", g."fullPacks", g."fullUnits",
             g."openPackUnits", g.pieces, g.cost
      FROM g JOIN "Product" p ON p.id = g."productId"
      WHERE ${Prisma.join(filters, ' AND ')}
      ORDER BY p.name ASC, p.id ASC, g."locationId" ASC
      LIMIT ${limit + 1}`;

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const last = page[page.length - 1];
    return {
      items: page.map((r) => {
        const totalUnits = r.fullUnits + r.openPackUnits + r.pieces;
        return {
          productId: r.productId,
          locationId: r.locationId,
          fullPacks: r.fullPacks,
          openPackUnits: r.openPackUnits,
          pieces: r.pieces,
          totalUnits,
          ...(canViewCost ? { costValue: formatMoney(r.cost ?? 0) } : {}),
          isLow: r.minStock !== null && totalUnits < r.minStock,
        };
      }),
      nextCursor:
        hasMore && last
          ? encodeCursor({ n: last.name, p: last.productId, l: last.locationId })
          : null,
    };
  }

  /** Bitta tovarning joydagi batafsil qoldig'i: qadoqlar, ochiq qadoqlar, dona, partiyalar. */
  async product(user: AuthUser, productId: string, locationId: string): Promise<ProductStock> {
    const cid = user.companyId;
    const canViewCost = user.permissions.has('cost.view');
    const [product, location] = await Promise.all([
      this.prisma.product.findFirst({
        where: { id: productId, companyId: cid },
        select: { id: true },
      }),
      this.prisma.location.findFirst({
        where: { id: locationId, companyId: cid },
        select: { id: true },
      }),
    ]);
    if (!product) throw notFound('Product not found');
    if (!location) throw notFound('Location not found');

    const [full, open, pieces] = await Promise.all([
      this.prisma.stockFullPack.findMany({
        where: { companyId: cid, locationId, quantity: { gt: 0 }, batch: { productId } },
        select: { batchId: true, quantity: true },
      }),
      this.prisma.openPack.findMany({
        where: { companyId: cid, locationId, status: OpenPackStatus.OPEN, batch: { productId } },
        include: { items: true, batch: { select: { receivedAt: true } } },
      }),
      this.prisma.stockPiece.findMany({
        where: { companyId: cid, locationId, quantity: { gt: 0 }, batch: { productId } },
        select: { batchId: true, size: true, quantity: true },
      }),
    ]);

    open.sort(
      (a, b) =>
        a.openedAt.getTime() - b.openedAt.getTime() ||
        a.batch.receivedAt.getTime() - b.batch.receivedAt.getTime() ||
        (a.id < b.id ? -1 : 1),
    );
    const pieceBySize = new Map<string, number>();
    for (const p of pieces) pieceBySize.set(p.size, (pieceBySize.get(p.size) ?? 0) + p.quantity);
    const fullByBatch = new Map<string, number>();
    for (const f of full)
      fullByBatch.set(f.batchId, (fullByBatch.get(f.batchId) ?? 0) + f.quantity);

    const batchIds = new Set<string>([
      ...full.map((f) => f.batchId),
      ...open.map((o) => o.batchId),
      ...pieces.map((p) => p.batchId),
    ]);
    const batches = await this.prisma.batch.findMany({
      where: { id: { in: [...batchIds] }, companyId: cid },
      include: { packItems: true },
      orderBy: [{ receivedAt: 'asc' }, { id: 'asc' }],
    });

    const sizes = (items: { size: string; quantity: number }[]): SizeQuantity[] =>
      items
        .filter((i) => i.quantity > 0)
        .map((i) => ({ size: i.size, quantity: i.quantity }))
        .sort((a, b) => compareSizes(a.size, b.size));

    return {
      productId,
      locationId,
      fullPacks: full.reduce((s, f) => s + f.quantity, 0),
      openPacks: open.map((o) => ({
        id: o.id,
        batchId: o.batchId,
        origin: o.origin,
        status: o.status,
        openedAt: o.openedAt.toISOString(),
        items: sizes(o.items),
      })),
      pieces: [...pieceBySize.entries()]
        .map(([size, quantity]) => ({ size, quantity }))
        .sort((a, b) => compareSizes(a.size, b.size)),
      batches: batches.map((b) => ({
        id: b.id,
        currency: b.currency,
        rate: formatUnit(b.rate),
        ...(canViewCost ? { packCost: formatMoney(b.packCost) } : {}),
        unitsPerPack: b.unitsPerPack,
        ...(canViewCost ? { unitCost: formatUnit(b.unitCost) } : {}),
        receivedAt: b.receivedAt.toISOString(),
        packItems: sizes(b.packItems),
        fullPacks: fullByBatch.get(b.id) ?? 0,
      })),
    };
  }

  /** Tovarlarning barcha joylardagi jami juft/dona soni (Product.stockUnits). */
  async totalUnitsByProduct(companyId: string, productIds: string[]): Promise<Map<string, number>> {
    const out = new Map<string, number>();
    if (!productIds.length) return out;
    const ids = Prisma.join(productIds.map((id) => Prisma.sql`${id}::uuid`));
    const rows = await this.prisma.$queryRaw<{ productId: string; units: number }[]>`
      SELECT "productId", SUM(units)::int AS units FROM (
        SELECT b."productId", sfp.quantity * COALESCE(b."unitsPerPack", 0) AS units
        FROM "StockFullPack" sfp JOIN "Batch" b ON b.id = sfp."batchId"
        WHERE sfp."companyId" = ${companyId}::uuid AND b."productId" IN (${ids})
        UNION ALL
        SELECT b."productId", opi.quantity
        FROM "OpenPackItem" opi JOIN "OpenPack" op ON op.id = opi."openPackId"
        JOIN "Batch" b ON b.id = op."batchId"
        WHERE op."companyId" = ${companyId}::uuid AND b."productId" IN (${ids})
        UNION ALL
        SELECT b."productId", sp.quantity
        FROM "StockPiece" sp JOIN "Batch" b ON b.id = sp."batchId"
        WHERE sp."companyId" = ${companyId}::uuid AND b."productId" IN (${ids})
      ) s GROUP BY "productId"`;
    for (const r of rows) out.set(r.productId, r.units);
    return out;
  }
}
