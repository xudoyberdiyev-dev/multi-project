import { Currency, Prisma } from '@prisma/client';
import { GroupBy } from './reports.dto';

/**
 * Hisobot SQL bo'laklari. Har hujjat o'z kursi bilan o'giriladi (FR-HIS-04): `d.rate` — 1 USD
 * necha so'm. Natija har hujjatda 2 xonaga yaxlitlanadi, keyin yig'iladi.
 */

/** `alias.currency` dagi `x` ni `target` valyutaga `alias.rate` bo'yicha o'giradi (yaxlitlamasdan). */
export function convRaw(target: Currency, x: Prisma.Sql, alias = 'd'): Prisma.Sql {
  const a = Prisma.raw(alias);
  return Prisma.sql`(CASE WHEN ${a}.currency::text = ${target}::text THEN (${x})
    WHEN ${target}::text = 'UZS' THEN (${x}) * ${a}.rate
    ELSE (${x}) / ${a}.rate END)`;
}

/** `convRaw` + 2 xonaga yaxlitlash (hujjat darajasida). */
export function conv(target: Currency, x: Prisma.Sql, alias = 'd'): Prisma.Sql {
  return Prisma.sql`ROUND(${convRaw(target, x, alias)}, 2)`;
}

/** `timestamp(3)` (UTC) ustuni bilan solishtirish uchun aniq literal — sessiya zonasiga bog'liq emas. */
export function ts(at: Date): Prisma.Sql {
  return Prisma.sql`${at.toISOString().replace('T', ' ').replace('Z', '')}::timestamp`;
}

/** Hujjat sanasining Toshkent kuni bo'yicha davr boshi (`week` — dushanbadan). */
export function bucket(groupBy: GroupBy, alias = 'd'): Prisma.Sql {
  const a = Prisma.raw(alias);
  return Prisma.sql`date_trunc(${groupBy}::text,
    (${a}."documentDate" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Tashkent')::date`;
}

/** Hujjatning `[from, to)` oralig'ida ekanligi. */
export function inPeriod(fromTs: Date, toTs: Date, alias = 'd'): Prisma.Sql {
  const a = Prisma.raw(alias);
  return Prisma.sql`${a}."documentDate" >= ${ts(fromTs)} AND ${a}."documentDate" < ${ts(toTs)}`;
}

/** FULL_PACK harakatini juftga o'giradi (partiyadagi qadoq juftlari bilan). */
export const MOVEMENT_UNITS = Prisma.sql`m.quantity * CASE WHEN m.form = 'FULL_PACK'
  THEN COALESCE(b."unitsPerPack", 1) ELSE 1 END`;
