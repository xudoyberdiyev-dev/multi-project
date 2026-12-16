import { Prisma } from '@prisma/client';

type Tx = Prisma.TransactionClient;

export interface LowStockRow {
  productId: string;
  article: string;
  name: string;
  color: string;
  locationId: string;
  locationName: string;
  units: number;
  minStock: number;
}

/**
 * Kam qoldiq (FR-OMB-12, FR-HIS-15): tovar × joy, jami juft/dona < `minStock`. Qoldiq ro'yxatidagi
 * `isLow` bilan bir xil ta'rif — hech bo'lmasa bir marta qoldiq yozuvi bo'lgan juftliklar.
 */
export async function lowStockRows(tx: Tx, companyId: string): Promise<LowStockRow[]> {
  const rows = await tx.$queryRaw<LowStockRow[]>`
    WITH s AS (
      SELECT f."locationId", b."productId", f.quantity * COALESCE(b."unitsPerPack", 0) AS units
      FROM "StockFullPack" f JOIN "Batch" b ON b.id = f."batchId"
      WHERE f."companyId" = ${companyId}::uuid
      UNION ALL
      SELECT p."locationId", b."productId", i.quantity
      FROM "OpenPackItem" i
      JOIN "OpenPack" p ON p.id = i."openPackId"
      JOIN "Batch" b ON b.id = p."batchId"
      WHERE p."companyId" = ${companyId}::uuid
      UNION ALL
      SELECT sp."locationId", b."productId", sp.quantity
      FROM "StockPiece" sp JOIN "Batch" b ON b.id = sp."batchId"
      WHERE sp."companyId" = ${companyId}::uuid
    ), g AS (
      SELECT "productId", "locationId", SUM(units)::int AS units FROM s GROUP BY 1, 2
    )
    SELECT g."productId", p.article, p.name, p.color, g."locationId", l.name AS "locationName",
           g.units, p."minStock"
    FROM g
    JOIN "Product" p ON p.id = g."productId"
    JOIN "Location" l ON l.id = g."locationId"
    WHERE p."minStock" IS NOT NULL AND g.units < p."minStock"
    ORDER BY (g.units::numeric / NULLIF(p."minStock", 0)) ASC NULLS LAST, p.name, l.name`;
  return rows.map((r) => ({ ...r, units: Number(r.units), minStock: Number(r.minStock) }));
}
