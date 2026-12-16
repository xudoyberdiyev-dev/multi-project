import { Injectable } from '@nestjs/common';
import { Currency, Locale, PaymentMethod, Prisma, SaleKind } from '@prisma/client';
import { AuthUser } from '../common/auth/auth-user';
import { validationError } from '../common/errors/api-errors';
import { BusinessError } from '../common/errors/business-error';
import { localize } from '../common/i18n/translit';
import { dec } from '../common/money/convert';
import {
  dateOnly,
  formatDateOnly,
  tashkentDate,
  tashkentDayEnd,
  tashkentDayStart,
} from '../common/time/tashkent';
import { customerDebtSummaries, sqlAll } from '../documents/debt.queries';
import { PrismaService } from '../prisma/prisma.service';
import { bucket, conv, convRaw, inPeriod, MOVEMENT_UNITS, ts } from './report-sql';
import { ReportColumn, ReportResult, ReportRow } from './report.types';
import { GroupBy, REPORT_NAMES, ReportName, ReportQuery } from './reports.dto';

type D = Prisma.Decimal;

/** Hisobot konteksti: filtrlar tekshirilgan va standart qiymatlar qo'yilgan. */
interface Ctx {
  companyId: string;
  currency: Currency;
  from: string;
  to: string;
  fromTs: Date;
  toTs: Date;
  /** from/to so'rovda berilganmi (holat hisobotlari uchun). */
  hasFrom: boolean;
  hasTo: boolean;
  groupBy: GroupBy | null;
  locationId?: string;
  productId?: string;
  saleKind?: SaleKind;
  canViewCost: boolean;
  query: ReportQuery;
}

const money = (v: D | string | number | null | undefined): string => dec(v ?? 0).toFixed(2);
const num = (v: unknown): number => Number(v ?? 0);

const FORM_LABELS: Record<string, string> = {
  FULL_PACK: "To'liq qadoq",
  OPEN_PACK_UNIT: 'Ochiq qadoq',
  PIECE: 'Dona',
};

const METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: 'Naqd',
  CARD: 'Karta',
  CLICK_PAYME: 'Click/Payme',
};

const CUSTOMER_TYPE_LABELS: Record<string, string> = {
  WHOLESALE: 'Ulgurji',
  RETAIL: 'Chakana',
};

const EXPENSE_LABELS: Record<string, string> = {
  'EXPENSE:TRANSPORT': "Yo'l haqi",
  'EXPENSE:OTHER_GOODS': 'Tovarga oid boshqa xarajat',
  'WRITE_OFF:DAMAGED': 'Brak',
  'WRITE_OFF:LOST': "Yo'qotish",
  'WRITE_OFF:OTHER': 'Boshqa hisobdan chiqarish',
};

/**
 * 9 ta hisobot (FR-HIS-05..13), umumiy `{columns, rows, totals}` shaklida. Hamma yig'indi SQL'da;
 * faqat POSTED hujjatlar (bekor qilingan hujjat va uning teskarisi hisobga olinmaydi), kassa —
 * har to'lov yozuvi (teskari to'lovlar ham), chunki pul haqiqatan qaytgan. Ustunlar — standart
 * tanlov (docs/sprint-5.md), tannarx/foyda ustunlari faqat `cost.view` bilan.
 */
@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async run(user: AuthUser, name: string, query: ReportQuery): Promise<ReportResult> {
    if (!(REPORT_NAMES as readonly string[]).includes(name)) {
      throw new BusinessError('REPORT_UNKNOWN', `Unknown report: ${name}`, [
        { name, allowed: [...REPORT_NAMES] },
      ]);
    }
    const report = name as ReportName;
    const ctx = this.context(user, report, query);
    const user_ = await this.prisma.user.findUnique({
      where: { id: user.userId },
      select: { locale: true },
    });
    const locale = user_?.locale ?? Locale.UZ_LATN;
    const out = await this.dispatch(report, ctx);
    const columns = out.columns
      .filter((c) => !c.cost || ctx.canViewCost)
      .map((c) => ({ key: c.key, title: localize(c.title, locale), type: c.type }));
    const keys = new Set(columns.map((c) => c.key));
    const pick = (r: ReportRow): ReportRow =>
      Object.fromEntries(Object.entries(r).filter(([k]) => keys.has(k)));
    const snapshot = SNAPSHOT.has(report);
    return {
      name: report,
      currency: ctx.currency,
      from: snapshot && !ctx.hasFrom ? null : ctx.from,
      to: snapshot && !ctx.hasTo ? null : ctx.to,
      groupBy: ctx.groupBy,
      columns,
      rows: out.rows.map(pick),
      totals: out.totals ? localizeTotals(pick(out.totals), locale) : null,
    };
  }

  private context(user: AuthUser, report: ReportName, q: ReportQuery): Ctx {
    const today = tashkentDate();
    const to = q.to ?? today;
    const from = q.from ?? `${to.slice(0, 8)}01`;
    if (from > to) throw validationError('from', 'from must not be after to');
    if (Number.isNaN(dateOnly(from).getTime())) throw validationError('from', 'invalid date');
    if (Number.isNaN(dateOnly(to).getTime())) throw validationError('to', 'invalid date');
    const defaultGroup: Partial<Record<ReportName, GroupBy>> = { sales: 'day', expenses: 'month' };
    return {
      companyId: user.companyId,
      currency: q.currency ?? Currency.UZS,
      from,
      to,
      fromTs: tashkentDayStart(from),
      toTs: tashkentDayEnd(to),
      hasFrom: q.from !== undefined,
      hasTo: q.to !== undefined,
      groupBy: defaultGroup[report] ? (q.groupBy ?? defaultGroup[report] ?? null) : null,
      locationId: q.locationId,
      productId: q.productId,
      saleKind: q.saleKind,
      canViewCost: user.permissions.has('cost.view'),
      query: q,
    };
  }

  private dispatch(report: ReportName, ctx: Ctx): Promise<Built> {
    switch (report) {
      case 'sales':
        return this.sales(ctx);
      case 'stock':
        return this.stock(ctx);
      case 'movements':
        return this.movements(ctx);
      case 'product-profit':
        return this.productProfit(ctx);
      case 'debtors':
        return this.debtors(ctx);
      case 'top-customers':
        return this.topCustomers(ctx);
      case 'supplier-debts':
        return this.supplierDebts(ctx);
      case 'cash':
        return this.cash(ctx);
      case 'expenses':
        return this.expenses(ctx);
    }
  }

  /** Savdo hujjatlari filtri: POSTED, davr, joy, savdo turi. */
  private saleDocFilter(ctx: Ctx): Prisma.Sql {
    const parts = [
      Prisma.sql`d."companyId" = ${ctx.companyId}::uuid AND d.status = 'POSTED'`,
      Prisma.sql`d.type IN ('SALE', 'SALE_RETURN', 'EXCHANGE')`,
      inPeriod(ctx.fromTs, ctx.toTs),
    ];
    if (ctx.locationId) parts.push(Prisma.sql`d."locationId" = ${ctx.locationId}::uuid`);
    if (ctx.saleKind) parts.push(Prisma.sql`d."saleKind" = ${ctx.saleKind}::"SaleKind"`);
    return sqlAll(parts, ' AND ');
  }

  /**
   * Savdo (FR-HIS-06): davr (kun/hafta/oy) bo'yicha. sof savdo = savdolar − qaytarishlar;
   * tannarx = savdo + almashtirish (berilgan − qaytgan) − qaytarish tannarxi; foyda = sof − tannarx.
   */
  private async sales(ctx: Ctx): Promise<Built> {
    const cur = ctx.currency;
    const rows = await this.prisma.$queryRaw<
      {
        period: Date;
        salesCount: number;
        returnsCount: number;
        gross: D;
        discount: D;
        sales: D;
        returns: D;
        cost: D;
      }[]
    >`
      SELECT ${bucket(ctx.groupBy ?? 'day')} AS period,
        (COUNT(*) FILTER (WHERE d.type = 'SALE'))::int AS "salesCount",
        (COUNT(*) FILTER (WHERE d.type = 'SALE_RETURN'))::int AS "returnsCount",
        COALESCE(SUM(${conv(cur, Prisma.sql`d.subtotal`)}) FILTER (WHERE d.type = 'SALE'), 0) AS gross,
        COALESCE(SUM(${conv(cur, Prisma.sql`d."discountTotal"`)}) FILTER (WHERE d.type = 'SALE'), 0) AS discount,
        COALESCE(SUM(${conv(cur, Prisma.sql`d.total`)}) FILTER (WHERE d.type = 'SALE'), 0) AS sales,
        COALESCE(SUM(${conv(cur, Prisma.sql`d.total`)}) FILTER (WHERE d.type = 'SALE_RETURN'), 0) AS returns,
        COALESCE(SUM(CASE WHEN d.type = 'SALE_RETURN' THEN -1 ELSE 1 END
          * ${conv(cur, Prisma.sql`d."costTotal"`)}), 0) AS cost
      FROM "Document" d
      WHERE ${this.saleDocFilter(ctx)}
      GROUP BY 1
      ORDER BY 1`;
    const out = rows.map((r) => {
      const net = dec(r.sales).sub(r.returns);
      return {
        period: formatDateOnly(r.period),
        salesCount: num(r.salesCount),
        returnsCount: num(r.returnsCount),
        grossAmount: money(r.gross),
        discount: money(r.discount),
        salesAmount: money(r.sales),
        returnsAmount: money(r.returns),
        netAmount: money(net),
        cost: money(r.cost),
        profit: money(net.sub(r.cost)),
      };
    });
    return withTotals(
      [
        col('period', 'Davr', 'date'),
        col('salesCount', 'Savdolar soni', 'number'),
        col('returnsCount', 'Qaytarishlar soni', 'number'),
        col('grossAmount', 'Chegirmagacha', 'money'),
        col('discount', 'Chegirma', 'money'),
        col('salesAmount', 'Savdo', 'money'),
        col('returnsAmount', 'Qaytarish', 'money'),
        col('netAmount', 'Sof savdo', 'money'),
        col('cost', 'Tannarx', 'money', true),
        col('profit', 'Foyda', 'money', true),
      ],
      out,
    );
  }

  /**
   * Qoldiq (FR-HIS-07): hozirgi holat — joy × model × holat × o'lcham. `quantity` holat birligida
   * (to'liq qadoq — qadoqlar), `units` — juft/dona. Tannarx har partiya o'z kursida o'giriladi.
   * Harakat jurnali bilan mos: har guruh uchun Σ StockMovement.quantity = quantity.
   */
  private async stock(ctx: Ctx): Promise<Built> {
    const cur = ctx.currency;
    const cid = ctx.companyId;
    const filters: Prisma.Sql[] = [];
    if (ctx.locationId) filters.push(Prisma.sql`AND s."locationId" = ${ctx.locationId}::uuid`);
    if (ctx.productId) filters.push(Prisma.sql`AND s."productId" = ${ctx.productId}::uuid`);
    const rows = await this.prisma.$queryRaw<
      {
        location: string;
        article: string;
        name: string;
        color: string;
        form: string;
        size: string;
        quantity: number;
        units: number;
        costValue: D;
      }[]
    >`
      WITH s AS (
        SELECT f."locationId", b."productId", 'FULL_PACK' AS form, '' AS size,
               f.quantity AS qty, f.quantity * COALESCE(b."unitsPerPack", 1) AS units,
               f.quantity * COALESCE(b."packCost", b."unitCost" * COALESCE(b."unitsPerPack", 1)) AS cost,
               b.currency, b.rate
        FROM "StockFullPack" f JOIN "Batch" b ON b.id = f."batchId"
        WHERE f."companyId" = ${cid}::uuid AND f.quantity > 0
        UNION ALL
        SELECT p."locationId", b."productId", 'OPEN_PACK_UNIT', i.size, i.quantity, i.quantity,
               i.quantity * b."unitCost", b.currency, b.rate
        FROM "OpenPackItem" i
        JOIN "OpenPack" p ON p.id = i."openPackId"
        JOIN "Batch" b ON b.id = p."batchId"
        WHERE p."companyId" = ${cid}::uuid AND i.quantity > 0
        UNION ALL
        SELECT sp."locationId", b."productId", 'PIECE', sp.size, sp.quantity, sp.quantity,
               sp.quantity * b."unitCost", b.currency, b.rate
        FROM "StockPiece" sp JOIN "Batch" b ON b.id = sp."batchId"
        WHERE sp."companyId" = ${cid}::uuid AND sp.quantity > 0
      )
      SELECT l.name AS location, p.article, p.name, p.color, s.form, s.size,
             SUM(s.qty)::int AS quantity, SUM(s.units)::int AS units,
             SUM(${conv(cur, Prisma.sql`s.cost`, 's')}) AS "costValue"
      FROM s
      JOIN "Location" l ON l.id = s."locationId"
      JOIN "Product" p ON p.id = s."productId"
      WHERE TRUE ${sqlAll(filters)}
      GROUP BY s."locationId", l.name, s."productId", p.article, p.name, p.color, s.form, s.size
      ORDER BY l.name, p.article, p.color, s.form, s.size`;
    return withTotals(
      [
        col('location', 'Joy', 'text'),
        col('article', 'Artikul', 'text'),
        col('name', 'Nomi', 'text'),
        col('color', 'Rang', 'text'),
        col('form', 'Holat', 'text'),
        col('size', "O'lcham", 'text'),
        col('quantity', 'Miqdor', 'number', false, false),
        col('units', 'Juft/dona', 'number'),
        col('costValue', 'Tannarx summasi', 'money', true),
      ],
      rows.map((r) => ({
        location: r.location,
        article: r.article,
        name: r.name,
        color: r.color,
        form: FORM_LABELS[r.form] ?? r.form,
        size: r.size,
        quantity: num(r.quantity),
        units: num(r.units),
        costValue: money(r.costValue),
      })),
    );
  }

  /**
   * Tovar harakati (FR-HIS-08): model bo'yicha juft/donada. Chiqimlar musbat ko'rsatiladi.
   * yakuniy = boshlang'ich + kirim − yetkazib beruvchiga qaytarish − sotuv + qaytarish
   *   + ko'chirib kelish − ko'chirib ketish − brak + boshqa.
   * Teskari hujjat asl hujjat turida (ishorasi bilan) hisoblanadi. Almashtirishda berilgan —
   * sotuv, qaytgan — qaytarish. Qadoq ochish "boshqa"da (juftlarda yig'indisi 0).
   */
  private async movements(ctx: Ctx): Promise<Built> {
    const filters: Prisma.Sql[] = [];
    if (ctx.locationId) filters.push(Prisma.sql`AND m."locationId" = ${ctx.locationId}::uuid`);
    if (ctx.productId) filters.push(Prisma.sql`AND m."productId" = ${ctx.productId}::uuid`);
    const period = Prisma.sql`x.at >= ${ts(ctx.fromTs)}`;
    const cat = (c: string) =>
      Prisma.sql`COALESCE(SUM(x.units) FILTER (WHERE ${period} AND x.cat = ${c}), 0)::int`;
    const rows = await this.prisma.$queryRaw<
      {
        article: string;
        name: string;
        color: string;
        opening: number;
        purchased: number;
        purchaseReturned: number;
        sold: number;
        returned: number;
        transferIn: number;
        transferOut: number;
        writtenOff: number;
        other: number;
        closing: number;
      }[]
    >`
      SELECT p.article, p.name, p.color,
        COALESCE(SUM(x.units) FILTER (WHERE x.at < ${ts(ctx.fromTs)}), 0)::int AS opening,
        ${cat('purchased')} AS purchased,
        -${cat('purchaseReturned')} AS "purchaseReturned",
        -${cat('sold')} AS sold,
        ${cat('returned')} AS returned,
        ${cat('transferIn')} AS "transferIn",
        -${cat('transferOut')} AS "transferOut",
        -${cat('writtenOff')} AS "writtenOff",
        ${cat('other')} AS other,
        COALESCE(SUM(x.units), 0)::int AS closing
      FROM (
        SELECT m."productId", ${MOVEMENT_UNITS} AS units, d."documentDate" AS at,
          CASE COALESCE(o.type, d.type)
            WHEN 'PURCHASE' THEN 'purchased'
            WHEN 'OPENING_BALANCE' THEN 'purchased'
            WHEN 'PURCHASE_RETURN' THEN 'purchaseReturned'
            WHEN 'SALE' THEN 'sold'
            WHEN 'SALE_RETURN' THEN 'returned'
            WHEN 'EXCHANGE' THEN CASE WHEN ln."isIncoming" THEN 'returned' ELSE 'sold' END
            WHEN 'TRANSFER' THEN CASE WHEN m."locationId" = d."toLocationId"
                                      THEN 'transferIn' ELSE 'transferOut' END
            WHEN 'WRITE_OFF' THEN 'writtenOff'
            ELSE 'other' END AS cat
        FROM "StockMovement" m
        JOIN "Document" d ON d.id = m."documentId"
        LEFT JOIN "Document" o ON o.id = d."reversalOfId"
        LEFT JOIN "DocumentLine" ln ON ln.id = m."lineId"
        JOIN "Batch" b ON b.id = m."batchId"
        WHERE m."companyId" = ${ctx.companyId}::uuid AND d."documentDate" < ${ts(ctx.toTs)}
          ${sqlAll(filters)}
      ) x
      JOIN "Product" p ON p.id = x."productId"
      GROUP BY x."productId", p.article, p.name, p.color
      ORDER BY p.article, p.color`;
    const keys = [
      'opening',
      'purchased',
      'purchaseReturned',
      'sold',
      'returned',
      'transferIn',
      'transferOut',
      'writtenOff',
      'other',
      'closing',
    ] as const;
    return withTotals(
      [
        col('article', 'Artikul', 'text'),
        col('name', 'Nomi', 'text'),
        col('color', 'Rang', 'text'),
        col('opening', "Boshlang'ich qoldiq", 'number'),
        col('purchased', 'Kirim', 'number'),
        col('purchaseReturned', 'Yetkazib beruvchiga qaytarish', 'number'),
        col('sold', 'Sotuv', 'number'),
        col('returned', 'Mijozdan qaytarish', 'number'),
        col('transferIn', "Ko'chirib keltirildi", 'number'),
        col('transferOut', "Ko'chirib ketildi", 'number'),
        col('writtenOff', 'Brak va yo‘qotish', 'number'),
        col('other', 'Boshqa', 'number'),
        col('closing', 'Yakuniy qoldiq', 'number'),
      ],
      rows
        .filter((r) => keys.some((k) => num(r[k]) !== 0))
        .map((r) => ({
          article: r.article,
          name: r.name,
          color: r.color,
          ...Object.fromEntries(keys.map((k) => [k, num(r[k])])),
        })),
    );
  }

  /**
   * Mahsulot foydasi (FR-HIS-09): model bo'yicha. Savdo qatori tushumi butun savdo chegirmasi
   * ulushini ayirib (`amount × total / Σ amount`); qaytarish ayiriladi; almashtirishda berilgan +,
   * qaytgan −. Sotilgan juft/dona — shu hujjatlar harakatlaridan (sof).
   */
  private async productProfit(ctx: Ctx): Promise<Built> {
    const cur = ctx.currency;
    const rows = await this.prisma.$queryRaw<
      { article: string; name: string; color: string; units: number; revenue: D; cost: D }[]
    >`
      WITH docs AS (
        SELECT d.id, d.type, d.currency, d.rate, d.total,
          (SELECT SUM(l2.amount) FROM "DocumentLine" l2 WHERE l2."documentId" = d.id) AS linesum
        FROM "Document" d
        WHERE ${this.saleDocFilter(ctx)}
      ),
      lines AS (
        SELECT ln."productId",
          CASE
            WHEN d.type = 'SALE' THEN
              CASE WHEN d.linesum IS NULL OR d.linesum = 0 THEN 0
                   ELSE ln.amount * d.total / d.linesum END
            WHEN d.type = 'SALE_RETURN' OR ln."isIncoming" THEN -ln.amount
            ELSE ln.amount END AS rev,
          CASE WHEN d.type = 'SALE_RETURN' OR ln."isIncoming" THEN -ln."costAmount"
               ELSE ln."costAmount" END AS cost,
          d.currency, d.rate
        FROM docs d JOIN "DocumentLine" ln ON ln."documentId" = d.id
      ),
      money AS (
        SELECT l."productId",
          ROUND(SUM(${convRaw(cur, Prisma.sql`l.rev`, 'l')}), 2) AS revenue,
          ROUND(SUM(${convRaw(cur, Prisma.sql`l.cost`, 'l')}), 2) AS cost
        FROM lines l GROUP BY 1
      ),
      units AS (
        SELECT m."productId", -SUM(${MOVEMENT_UNITS}) AS units
        FROM "StockMovement" m
        JOIN docs d ON d.id = m."documentId"
        JOIN "Batch" b ON b.id = m."batchId"
        GROUP BY 1
      )
      SELECT p.article, p.name, p.color, COALESCE(u.units, 0)::int AS units,
             mo.revenue, mo.cost
      FROM money mo
      JOIN "Product" p ON p.id = mo."productId"
      LEFT JOIN units u ON u."productId" = mo."productId"
      ${ctx.productId ? Prisma.sql`WHERE mo."productId" = ${ctx.productId}::uuid` : Prisma.empty}`;
    const sortByProfit = ctx.canViewCost;
    const out = rows
      .map((r) => {
        const revenue = dec(r.revenue);
        const profit = revenue.sub(r.cost);
        return { r, revenue, profit };
      })
      .sort(
        (a, b) =>
          (sortByProfit ? b.profit.cmp(a.profit) : b.revenue.cmp(a.revenue)) ||
          a.r.article.localeCompare(b.r.article),
      )
      .map(({ r, revenue, profit }) => ({
        article: r.article,
        name: r.name,
        color: r.color,
        units: num(r.units),
        revenue: money(revenue),
        cost: money(r.cost),
        profit: money(profit),
      }));
    return withTotals(
      [
        col('article', 'Artikul', 'text'),
        col('name', 'Nomi', 'text'),
        col('color', 'Rang', 'text'),
        col('units', 'Sotilgan juft/dona', 'number'),
        col('revenue', 'Sotuv summasi', 'money'),
        col('cost', 'Tannarx', 'money', true),
        col('profit', 'Foyda', 'money', true),
      ],
      out,
    );
  }

  /**
   * Qarzdorlar (FR-HIS-10): tanlangan valyutadagi ochiq qarz (so'm va dollar alohida — o'girilmaydi).
   * Σ qarz = Σ CustomerBalance.debt (ADR-011). `overdueOnly=true` — faqat muddati o'tganlar.
   */
  private async debtors(ctx: Ctx): Promise<Built> {
    const today = dateOnly(tashkentDate());
    const debts = (
      await customerDebtSummaries(this.prisma, ctx.companyId, today, { currency: ctx.currency })
    ).filter((d) => d.debt.gt(0) && (ctx.query.overdueOnly !== 'true' || d.overdue.gt(0)));
    const customers = await this.prisma.customer.findMany({
      where: { id: { in: debts.map((d) => d.customerId) } },
      select: { id: true, name: true, phone: true, type: true },
    });
    const byId = new Map(customers.map((c) => [c.id, c]));
    const rows = debts
      .sort((a, b) => b.debt.cmp(a.debt) || a.customerId.localeCompare(b.customerId))
      .map((d) => {
        const c = byId.get(d.customerId);
        return {
          name: c?.name ?? '',
          phone: c?.phone ?? null,
          type: c ? (CUSTOMER_TYPE_LABELS[c.type] ?? c.type) : null,
          debt: money(d.debt),
          overdueDebt: money(d.overdue),
          oldestDueDate: d.oldestDueDate ? formatDateOnly(d.oldestDueDate) : null,
        };
      });
    return withTotals(
      [
        col('name', 'Mijoz', 'text'),
        col('phone', 'Telefon', 'text'),
        col('type', 'Turi', 'text'),
        col('debt', 'Qarz', 'money'),
        col('overdueDebt', "Muddati o'tgan", 'money'),
        col('oldestDueDate', 'Eng eski muddat', 'date'),
      ],
      rows,
    );
  }

  /** Top mijozlar (FR-HIS-10): davr bo'yicha sof savdo (yoki foyda) kamayish tartibida. */
  private async topCustomers(ctx: Ctx): Promise<Built> {
    const cur = ctx.currency;
    const byProfit = ctx.query.sort === 'profit' && ctx.canViewCost;
    const limit = ctx.query.limit ?? 20;
    const rows = await this.prisma.$queryRaw<
      {
        name: string;
        phone: string | null;
        salesCount: number;
        sales: D;
        returns: D;
        cost: D;
      }[]
    >`
      SELECT c.name, c.phone,
        (COUNT(*) FILTER (WHERE d.type = 'SALE'))::int AS "salesCount",
        COALESCE(SUM(${conv(cur, Prisma.sql`d.total`)}) FILTER (WHERE d.type = 'SALE'), 0) AS sales,
        COALESCE(SUM(${conv(cur, Prisma.sql`d.total`)}) FILTER (WHERE d.type = 'SALE_RETURN'), 0) AS returns,
        COALESCE(SUM(CASE WHEN d.type = 'SALE_RETURN' THEN -1 ELSE 1 END
          * ${conv(cur, Prisma.sql`d."costTotal"`)}), 0) AS cost
      FROM "Document" d
      JOIN "Customer" c ON c.id = d."customerId"
      WHERE ${this.saleDocFilter(ctx)}
      GROUP BY c.id, c.name, c.phone
      ORDER BY ${
        byProfit
          ? Prisma.sql`(SUM(CASE WHEN d.type = 'SALE' THEN 1 WHEN d.type = 'SALE_RETURN' THEN -1 ELSE 0 END
                * ${conv(cur, Prisma.sql`d.total`)})
              - SUM(CASE WHEN d.type = 'SALE_RETURN' THEN -1 ELSE 1 END
                * ${conv(cur, Prisma.sql`d."costTotal"`)})) DESC`
          : Prisma.sql`SUM(CASE WHEN d.type = 'SALE' THEN 1 WHEN d.type = 'SALE_RETURN' THEN -1 ELSE 0 END
                * ${conv(cur, Prisma.sql`d.total`)}) DESC`
      }, c.name, c.id
      LIMIT ${limit}`;
    return withTotals(
      [
        col('rank', "O'rin", 'number', false, false),
        col('name', 'Mijoz', 'text'),
        col('phone', 'Telefon', 'text'),
        col('salesCount', 'Savdolar soni', 'number'),
        col('salesAmount', 'Savdo', 'money'),
        col('returnsAmount', 'Qaytarish', 'money'),
        col('netAmount', 'Sof savdo', 'money'),
        col('profit', 'Foyda', 'money', true),
      ],
      rows.map((r, i) => {
        const net = dec(r.sales).sub(r.returns);
        return {
          rank: i + 1,
          name: r.name,
          phone: r.phone,
          salesCount: num(r.salesCount),
          salesAmount: money(r.sales),
          returnsAmount: money(r.returns),
          netAmount: money(net),
          profit: money(net.sub(r.cost)),
        };
      }),
    );
  }

  /** Yetkazib beruvchilarga qarz (FR-HIS-11): tanlangan valyutada, Σ = Σ SupplierBalance.debt. */
  private async supplierDebts(ctx: Ctx): Promise<Built> {
    const rows = await this.prisma.$queryRaw<
      { name: string; phone: string | null; debt: D; lastPurchase: Date | null }[]
    >`
      SELECT s.name, s.phone, sb.debt,
        (SELECT MAX(d."documentDate") FROM "Document" d
          WHERE d."supplierId" = s.id AND d.type = 'PURCHASE' AND d.status = 'POSTED') AS "lastPurchase"
      FROM "SupplierBalance" sb
      JOIN "Supplier" s ON s.id = sb."supplierId"
      WHERE sb."companyId" = ${ctx.companyId}::uuid AND sb.currency = ${ctx.currency}::"Currency"
        AND sb.debt <> 0
      ORDER BY sb.debt DESC, s.name, s.id`;
    return withTotals(
      [
        col('name', 'Yetkazib beruvchi', 'text'),
        col('phone', 'Telefon', 'text'),
        col('debt', 'Qarzimiz', 'money'),
        col('lastPurchaseDate', 'Oxirgi kirim', 'date'),
      ],
      rows.map((r) => ({
        name: r.name,
        phone: r.phone,
        debt: money(r.debt),
        lastPurchaseDate: r.lastPurchase ? tashkentDate(r.lastPurchase) : null,
      })),
    );
  }

  /**
   * Pul qoldig'i (FR-HIS-12): tanlangan valyutada to'lov usuli bo'yicha. yakuniy = boshlang'ich +
   * kirim − chiqim = Σ Payment.amount (to'lov hujjati sanasigacha). from/to berilmasa — hozirgi holat.
   */
  private async cash(ctx: Ctx): Promise<Built> {
    const fromTs = ctx.hasFrom ? ctx.fromTs : new Date(0);
    const toTs = ctx.hasTo ? ctx.toTs : tashkentDayEnd(tashkentDate());
    const rows = await this.prisma.$queryRaw<
      { method: PaymentMethod; opening: D; incoming: D; outgoing: D }[]
    >`
      SELECT p.method::text AS method,
        COALESCE(SUM(p.amount) FILTER (WHERE d."documentDate" < ${ts(fromTs)}), 0) AS opening,
        COALESCE(SUM(p.amount) FILTER (WHERE d."documentDate" >= ${ts(fromTs)} AND p.amount > 0), 0) AS incoming,
        COALESCE(-SUM(p.amount) FILTER (WHERE d."documentDate" >= ${ts(fromTs)} AND p.amount < 0), 0) AS outgoing
      FROM "Payment" p
      JOIN "Document" d ON d.id = p."documentId"
      WHERE p."companyId" = ${ctx.companyId}::uuid AND p.currency = ${ctx.currency}::"Currency"
        AND d."documentDate" < ${ts(toTs)}
      GROUP BY 1`;
    const byMethod = new Map(rows.map((r) => [r.method, r]));
    const out = Object.values(PaymentMethod).map((m) => {
      const r = byMethod.get(m);
      const opening = dec(r?.opening ?? 0);
      const incoming = dec(r?.incoming ?? 0);
      const outgoing = dec(r?.outgoing ?? 0);
      return {
        method: METHOD_LABELS[m],
        opening: money(opening),
        incoming: money(incoming),
        outgoing: money(outgoing),
        closing: money(opening.add(incoming).sub(outgoing)),
      };
    });
    return withTotals(
      [
        col('method', "To'lov usuli", 'text'),
        col('opening', "Boshlang'ich", 'money'),
        col('incoming', 'Kirim', 'money'),
        col('outgoing', 'Chiqim', 'money'),
        col('closing', 'Qoldiq', 'money'),
      ],
      out,
    );
  }

  /**
   * Xarajat va yo'qotishlar (FR-HIS-13): davr × tur. Xarajat — hujjat summasi; brak/yo'qotish —
   * tannarx (faqat `cost.view` bilan). Joy filtri faqat brakka tegishli (xarajatda joy yo'q).
   */
  private async expenses(ctx: Ctx): Promise<Built> {
    const cur = ctx.currency;
    const writeOff = ctx.canViewCost
      ? Prisma.sql`OR (d.type = 'WRITE_OFF' ${
          ctx.locationId ? Prisma.sql`AND d."locationId" = ${ctx.locationId}::uuid` : Prisma.empty
        })`
      : Prisma.empty;
    const rows = await this.prisma.$queryRaw<
      { period: Date; kind: string; count: number; amount: D }[]
    >`
      SELECT ${bucket(ctx.groupBy ?? 'month')} AS period,
        CASE WHEN d.type = 'EXPENSE' THEN 'EXPENSE:' || d."expenseKind"::text
             ELSE 'WRITE_OFF:' || d."writeOffReason"::text END AS kind,
        COUNT(*)::int AS count,
        COALESCE(SUM(${conv(
          cur,
          Prisma.sql`CASE WHEN d.type = 'EXPENSE' THEN d.total ELSE d."costTotal" END`,
        )}), 0) AS amount
      FROM "Document" d
      WHERE d."companyId" = ${ctx.companyId}::uuid AND d.status = 'POSTED'
        AND ${inPeriod(ctx.fromTs, ctx.toTs)}
        AND (d.type = 'EXPENSE' ${writeOff})
      GROUP BY 1, 2
      ORDER BY 1, 2`;
    return withTotals(
      [
        col('period', 'Davr', 'date'),
        col('kind', 'Turi', 'text'),
        col('count', 'Hujjatlar soni', 'number'),
        col('amount', 'Summa', 'money'),
      ],
      rows.map((r) => ({
        period: formatDateOnly(r.period),
        kind: EXPENSE_LABELS[r.kind] ?? r.kind,
        count: num(r.count),
        amount: money(r.amount),
      })),
    );
  }
}

function localizeTotals(row: ReportRow, locale: Locale): ReportRow {
  return Object.fromEntries(
    Object.entries(row).map(([k, v]) => [k, v === 'Jami' ? localize(v, locale) : v]),
  );
}

/** Holat hisobotlari: from/to berilmasa javobda null (hozirgi holat). */
const SNAPSHOT: ReadonlySet<ReportName> = new Set<ReportName>([
  'stock',
  'debtors',
  'supplier-debts',
  'cash',
]);

interface BuiltColumn extends ReportColumn {
  /** Jami qatorida yig'iladimi (son va pul ustunlari, standart — ha). */
  total: boolean;
}

interface Built {
  columns: BuiltColumn[];
  rows: ReportRow[];
  totals: ReportRow | null;
}

function col(
  key: string,
  title: string,
  type: ReportColumn['type'],
  cost = false,
  total = type === 'money' || type === 'number',
): BuiltColumn {
  return { key, title, type, cost, total };
}

/** Jami qatori: pul ustunlari Decimal'da, sonlar — son; birinchi ustunda "Jami". */
function withTotals(columns: BuiltColumn[], rows: ReportRow[]): Built {
  const totals: ReportRow = {};
  for (const c of columns) {
    if (!c.total) {
      totals[c.key] = null;
      continue;
    }
    if (c.type === 'money') {
      totals[c.key] = rows
        .reduce((s, r) => s.add(dec((r[c.key] as string | null) ?? 0)), dec(0))
        .toFixed(2);
    } else {
      totals[c.key] = rows.reduce((s, r) => s + Number(r[c.key] ?? 0), 0);
    }
  }
  const first = columns[0];
  if (first && !first.total) totals[first.key] = 'Jami';
  return { columns, rows, totals };
}
