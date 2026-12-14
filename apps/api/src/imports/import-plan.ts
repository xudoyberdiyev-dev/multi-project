import { Currency, CustomerType, Prisma, ProductUnitKind, StockForm } from '@prisma/client';
import { dec } from '../common/money/convert';
import { isMoneyString } from '../common/money/money';
import { PHONE_PATTERN } from '../common/validation/validation';
import { ImportIssue, ParsedImport, RawRow } from './import-format';

type Tx = Prisma.TransactionClient;
type D = Prisma.Decimal;

export const productForImportInclude = {
  packConfig: { include: { items: true } },
  sizes: true,
} satisfies Prisma.ProductInclude;
export type ProductForImport = Prisma.ProductGetPayload<{
  include: typeof productForImportInclude;
}>;

export interface StockPlan {
  row: number;
  locationId: string;
  locationName: string;
  product: ProductForImport;
  form: StockForm;
  size: string;
  quantity: number;
  /** QADOQ — qadoq tannarxi, boshqalarida juft/dona tannarxi (o'z valyutasida). */
  cost: D;
  currency: Currency;
  /** Juft/donada. */
  units: number;
}

export interface PartyKey {
  /** Mavjud yozuv (telefon yoki ism bo'yicha topilgan) yoki null — yangi yaratiladi. */
  existingId: string | null;
  /** Fayl ichida bir xil kontragentni birlashtirish kaliti. */
  key: string;
  name: string;
  phone: string | null;
}

export interface CustomerPlan extends PartyKey {
  row: number;
  type: CustomerType;
  currency: Currency;
  debt: D;
  advance: D;
  dueDate: string | null;
}

export interface SupplierPlan extends PartyKey {
  row: number;
  currency: Currency;
  debt: D;
}

export interface ImportPlan {
  stock: StockPlan[];
  customers: CustomerPlan[];
  suppliers: SupplierPlan[];
}

export type PreviewRow = Record<string, string | number | null>;

export interface ImportSummary {
  rows: number;
  stockRows: number;
  customerRows: number;
  supplierRows: number;
  products: number;
  locations: number;
  totalUnits: number;
  fullPacks: number;
  newCustomers: number;
  newSuppliers: number;
  stockValue: Record<Currency, string>;
  customerDebt: Record<Currency, string>;
  customerAdvance: Record<Currency, string>;
  supplierDebt: Record<Currency, string>;
}

export interface Validated {
  plan: ImportPlan;
  errors: ImportIssue[];
  summary: ImportSummary;
  preview: PreviewRow[];
}

const PREVIEW_ROWS = 50;

const FORMS: Record<string, StockForm> = {
  qadoq: StockForm.FULL_PACK,
  toliqqadoq: StockForm.FULL_PACK,
  fullpack: StockForm.FULL_PACK,
  ochiq: StockForm.OPEN_PACK_UNIT,
  ochiqqadoq: StockForm.OPEN_PACK_UNIT,
  openpackunit: StockForm.OPEN_PACK_UNIT,
  juft: StockForm.OPEN_PACK_UNIT,
  dona: StockForm.PIECE,
  piece: StockForm.PIECE,
};

const CUSTOMER_TYPES: Record<string, CustomerType> = {
  ulgurji: CustomerType.WHOLESALE,
  wholesale: CustomerType.WHOLESALE,
  chakana: CustomerType.RETAIL,
  retail: CustomerType.RETAIL,
};

const key = (s: string) =>
  s
    .toLowerCase()
    .replace(/[‘’ʻʼ'`]/g, '')
    .replace(/[\s_-]+/g, '');

/** Summa: `150000`, `150 000`, `150000,50` → `150000.50`; noto'g'ri bo'lsa null. */
export function parseMoney(raw: string): string | null {
  const s = raw.replace(/[\s\u00a0]/g, '').replace(',', '.');
  if (!s) return '0';
  return isMoneyString(s) && !s.startsWith('-') ? s : null;
}

/** Telefon: `+998901234567`, `998901234567`, `901234567` → E.164; bo'sh — null; noto'g'ri — false. */
export function parsePhone(raw: string): string | null | false {
  const digits = raw.replace(/[^\d+]/g, '');
  if (!digits) return null;
  let phone = digits;
  if (/^\d{9}$/.test(phone)) phone = `+998${phone}`;
  else if (/^998\d{9}$/.test(phone)) phone = `+${phone}`;
  return PHONE_PATTERN.test(phone) ? phone : false;
}

/** Sana: `2026-12-31` yoki `31.12.2026` → `2026-12-31`; noto'g'ri — false. */
export function parseDate(raw: string): string | null | false {
  const s = raw.trim();
  if (!s) return null;
  let iso: string | null = null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) iso = s;
  const m = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(s);
  if (m) iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  if (!iso) return false;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : false;
}

function parseCurrency(raw: string): Currency | null {
  const s = raw.trim().toUpperCase();
  if (!s || s === 'UZS' || s === "SO'M" || s === 'SOM' || s === 'СЎМ') return Currency.UZS;
  if (s === 'USD' || s === '$') return Currency.USD;
  return null;
}

const zeroes = (): Record<Currency, D> => ({ UZS: dec(0), USD: dec(0) });
const fmt = (r: Record<Currency, D>): Record<Currency, string> => ({
  UZS: r.UZS.toFixed(2),
  USD: r.USD.toFixed(2),
});

/**
 * Fayl qatorlarini tekshiradi va qo'llash rejasini tuzadi. Har xato — qator raqami, ustun va
 * o'zbekcha izoh bilan. Mavjud joy/tovar/kontragentlar bazadan o'qiladi (o'zgartirilmaydi).
 */
export async function validateImport(
  tx: Tx,
  companyId: string,
  parsed: ParsedImport,
): Promise<Validated> {
  const errors: ImportIssue[] = [...parsed.issues];
  const err = (r: RawRow, field: string | null, message: string) =>
    errors.push({ sheet: r.sheet, row: r.row, field, message });

  const stockRows = parsed.rows.filter((r) => r.section === 'stock');
  const customerRows = parsed.rows.filter((r) => r.section === 'customers');
  const supplierRows = parsed.rows.filter((r) => r.section === 'suppliers');

  const locations = await tx.location.findMany({ where: { companyId } });
  const locByName = new Map(locations.map((l) => [l.name.trim().toLowerCase(), l]));
  const articles = [...new Set(stockRows.map((r) => r.values.article ?? '').filter(Boolean))];
  const products = articles.length
    ? await tx.product.findMany({
        where: { companyId, article: { in: articles } },
        include: productForImportInclude,
      })
    : [];
  const productByKey = new Map(products.map((p) => [`${p.article}\u0000${p.color}`, p]));

  // ── Qoldiq ──
  const stock: StockPlan[] = [];
  const seenStock = new Set<string>();
  for (const r of stockRows) {
    const v = r.values;
    const before = errors.length;
    const loc = locByName.get((v.location ?? '').trim().toLowerCase());
    if (!v.location) err(r, 'location', 'Joy kiritilmagan');
    else if (!loc) err(r, 'location', `"${v.location}" joyi topilmadi`);
    else if (!loc.isActive) err(r, 'location', `"${v.location}" joyi faol emas`);
    const product = productByKey.get(`${v.article ?? ''}\u0000${v.color ?? ''}`);
    if (!v.article) err(r, 'article', 'Artikul kiritilmagan');
    else if (!product) {
      err(r, 'article', `"${v.article}" artikul, "${v.color ?? ''}" rangli tovar topilmadi`);
    }
    const form = FORMS[key(v.form ?? '')];
    if (!form) err(r, 'form', 'Shakl QADOQ, OCHIQ yoki DONA bo‘lishi kerak');
    const quantity = Number((v.quantity ?? '').replace(/\s/g, ''));
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 1_000_000) {
      err(r, 'quantity', "Miqdor musbat butun son bo'lishi kerak");
    }
    const cost = parseMoney(v.cost ?? '');
    if (!v.cost) err(r, 'cost', 'Tannarx kiritilmagan');
    else if (cost === null) err(r, 'cost', "Tannarx noto'g'ri (masalan 150000 yoki 12,50)");
    const currency = parseCurrency(v.currency ?? '');
    if (!currency) err(r, 'currency', "Valyuta UZS yoki USD bo'lishi kerak");
    const size = (v.size ?? '').trim();
    let units = 0;
    if (product && form) {
      const packed = product.unitKind === ProductUnitKind.PACKED;
      const packSizes = product.packConfig?.items ?? [];
      const unitsPerPack = packSizes.reduce((s, i) => s + i.quantity, 0);
      if (packed && form === StockForm.PIECE) {
        err(r, 'form', 'Qadoqli tovar uchun QADOQ yoki OCHIQ tanlang');
      } else if (!packed && form !== StockForm.PIECE) {
        err(r, 'form', 'Donali tovar uchun DONA tanlang');
      } else if (form === StockForm.FULL_PACK) {
        if (size) err(r, 'size', "QADOQ uchun o'lcham yozilmaydi");
        if (unitsPerPack <= 0) err(r, 'article', 'Tovarning qadoq konfiguratsiyasi yo‘q');
        units = quantity * unitsPerPack;
      } else if (form === StockForm.OPEN_PACK_UNIT) {
        if (unitsPerPack <= 0) err(r, 'article', 'Tovarning qadoq konfiguratsiyasi yo‘q');
        if (!size) err(r, 'size', "OCHIQ uchun o'lcham majburiy");
        else if (!packSizes.some((i) => i.size === size)) {
          err(r, 'size', `"${size}" o'lchami qadoq tarkibida yo'q`);
        }
        units = quantity;
      } else {
        const sizes = product.sizes.filter((s) => s.isActive).map((s) => s.size);
        if (!sizes.includes(size)) {
          err(r, 'size', size ? `"${size}" o'lchami tovarda yo'q` : "O'lcham majburiy");
        }
        units = quantity;
      }
    }
    const dupKey = `${loc?.id}|${product?.id}|${form}|${size}|${currency}|${cost}`;
    if (errors.length === before && seenStock.has(dupKey)) {
      err(r, null, 'Takroriy qator (joy, tovar, shakl, o‘lcham va tannarx bir xil)');
    }
    seenStock.add(dupKey);
    if (errors.length === before && loc && product && form && cost !== null && currency) {
      stock.push({
        row: r.row,
        locationId: loc.id,
        locationName: loc.name,
        product,
        form,
        size: form === StockForm.FULL_PACK ? '' : size,
        quantity,
        cost: dec(cost),
        currency,
        units,
      });
    }
  }

  // ── Mijozlar va yetkazib beruvchilar ──
  const customers = await partyPlans(tx, companyId, 'customer', customerRows, err).then((list) =>
    list.map(({ r, party, currency }) => {
      const v = r.values;
      const before = errors.length;
      const debt = parseMoney(v.debt ?? '');
      const advance = parseMoney(v.advance ?? '');
      if (debt === null) err(r, 'debt', "Qarz summasi noto'g'ri");
      if (advance === null) err(r, 'advance', "Avans summasi noto'g'ri");
      if (debt !== null && advance !== null) {
        if (dec(debt).gt(0) && dec(advance).gt(0)) {
          err(r, 'advance', "Bir qatorda ham qarz, ham avans bo'lmaydi");
        } else if (dec(debt).isZero() && dec(advance).isZero()) {
          err(r, 'debt', 'Qarz yoki avans kiritilmagan');
        }
      }
      const type = v.type ? CUSTOMER_TYPES[key(v.type)] : CustomerType.RETAIL;
      if (!type) err(r, 'type', "Turi Ulgurji yoki Chakana bo'lishi kerak");
      const due = parseDate(v.dueDate ?? '');
      if (due === false) err(r, 'dueDate', "Muddat noto'g'ri (2026-12-31 yoki 31.12.2026)");
      if (due && advance && dec(advance).gt(0) && (!debt || dec(debt).isZero())) {
        err(r, 'dueDate', 'Muddat faqat qarz uchun');
      }
      if (errors.length !== before || !party || !currency) return null;
      return {
        ...party,
        row: r.row,
        type: type ?? CustomerType.RETAIL,
        currency,
        debt: dec(debt ?? 0),
        advance: dec(advance ?? 0),
        dueDate: due || null,
      } satisfies CustomerPlan;
    }),
  );

  const suppliers = await partyPlans(tx, companyId, 'supplier', supplierRows, err).then((list) =>
    list.map(({ r, party, currency }) => {
      const before = errors.length;
      const debt = parseMoney(r.values.debt ?? '');
      if (debt === null) err(r, 'debt', "Qarz summasi noto'g'ri");
      else if (dec(debt).isZero()) err(r, 'debt', 'Qarz kiritilmagan');
      if (errors.length !== before || !party || !currency || debt === null) return null;
      return { ...party, row: r.row, currency, debt: dec(debt) } satisfies SupplierPlan;
    }),
  );

  const plan: ImportPlan = {
    stock,
    customers: customers.filter((c): c is CustomerPlan => c !== null),
    suppliers: suppliers.filter((s): s is SupplierPlan => s !== null),
  };
  errors.sort((a, b) => a.sheet.localeCompare(b.sheet) || a.row - b.row);
  return {
    plan,
    errors,
    summary: summarize(parsed, plan),
    preview: preview(plan),
  };
}

/** Kontragent qatorlari: ism, telefon, valyuta, mavjudini topish, fayl ichidagi takrorlar. */
async function partyPlans(
  tx: Tx,
  companyId: string,
  kind: 'customer' | 'supplier',
  rows: RawRow[],
  err: (r: RawRow, field: string | null, message: string) => void,
): Promise<{ r: RawRow; party: PartyKey | null; currency: Currency | null }[]> {
  const existing =
    kind === 'customer'
      ? await tx.customer.findMany({
          where: { companyId },
          select: { id: true, name: true, phone: true },
        })
      : await tx.supplier.findMany({
          where: { companyId },
          select: { id: true, name: true, phone: true },
        });
  const byPhone = new Map<string, string>();
  const byName = new Map<string, string[]>();
  for (const e of existing) {
    if (e.phone && !byPhone.has(e.phone)) byPhone.set(e.phone, e.id);
    const n = e.name.trim().toLowerCase();
    byName.set(n, [...(byName.get(n) ?? []), e.id]);
  }
  const seen = new Set<string>();
  return rows.map((r) => {
    const v = r.values;
    const name = (v.name ?? '').trim();
    if (!name) err(r, 'name', 'Ism kiritilmagan');
    else if (name.length > 200) err(r, 'name', 'Ism juda uzun');
    const phone = parsePhone(v.phone ?? '');
    if (phone === false) err(r, 'phone', "Telefon noto'g'ri (+998901234567)");
    const currency = parseCurrency(v.currency ?? '');
    if (!currency) err(r, 'currency', "Valyuta UZS yoki USD bo'lishi kerak");
    if (!name || phone === false) return { r, party: null, currency };
    let existingId: string | null = null;
    if (phone && byPhone.has(phone)) existingId = byPhone.get(phone) ?? null;
    else {
      const same = byName.get(name.toLowerCase()) ?? [];
      if (same.length === 1) existingId = same[0];
    }
    const partyKey = existingId ?? (phone ? `p:${phone}` : `n:${name.toLowerCase()}`);
    const dup = `${partyKey}|${currency}`;
    if (seen.has(dup)) {
      err(r, null, 'Shu kontragent va valyuta uchun takroriy qator');
      return { r, party: null, currency };
    }
    seen.add(dup);
    return { r, party: { existingId, key: partyKey, name, phone: phone || null }, currency };
  });
}

function summarize(parsed: ParsedImport, plan: ImportPlan): ImportSummary {
  const stockValue = zeroes();
  for (const s of plan.stock)
    stockValue[s.currency] = stockValue[s.currency].add(s.cost.mul(s.quantity));
  const customerDebt = zeroes();
  const customerAdvance = zeroes();
  for (const c of plan.customers) {
    customerDebt[c.currency] = customerDebt[c.currency].add(c.debt);
    customerAdvance[c.currency] = customerAdvance[c.currency].add(c.advance);
  }
  const supplierDebt = zeroes();
  for (const s of plan.suppliers) supplierDebt[s.currency] = supplierDebt[s.currency].add(s.debt);
  const newKeys = (list: PartyKey[]) =>
    new Set(list.filter((p) => !p.existingId).map((p) => p.key)).size;
  return {
    rows: parsed.rows.length,
    stockRows: parsed.rows.filter((r) => r.section === 'stock').length,
    customerRows: parsed.rows.filter((r) => r.section === 'customers').length,
    supplierRows: parsed.rows.filter((r) => r.section === 'suppliers').length,
    products: new Set(plan.stock.map((s) => s.product.id)).size,
    locations: new Set(plan.stock.map((s) => s.locationId)).size,
    totalUnits: plan.stock.reduce((s, r) => s + r.units, 0),
    fullPacks: plan.stock
      .filter((s) => s.form === StockForm.FULL_PACK)
      .reduce((s, r) => s + r.quantity, 0),
    newCustomers: newKeys(plan.customers),
    newSuppliers: newKeys(plan.suppliers),
    stockValue: fmt(stockValue),
    customerDebt: fmt(customerDebt),
    customerAdvance: fmt(customerAdvance),
    supplierDebt: fmt(supplierDebt),
  };
}

const FORM_LABELS: Record<StockForm, string> = {
  FULL_PACK: 'QADOQ',
  OPEN_PACK_UNIT: 'OCHIQ',
  PIECE: 'DONA',
};

/** Oldindan ko'rish: bir xil ustunli qatorlar (web jadval birinchi qator kalitlarini oladi). */
function preview(plan: ImportPlan): PreviewRow[] {
  const out: PreviewRow[] = [];
  for (const s of plan.stock) {
    out.push({
      "Bo'lim": 'Qoldiq',
      Qator: s.row,
      Nomi: `${s.product.article} ${s.product.name} ${s.product.color}`.trim(),
      Tafsilot: `${s.locationName}, ${FORM_LABELS[s.form]}${s.size ? `, ${s.size}` : ''}`,
      Miqdor: s.quantity,
      Summa: s.cost.mul(s.quantity).toFixed(2),
      Valyuta: s.currency,
    });
  }
  for (const c of plan.customers) {
    out.push({
      "Bo'lim": 'Mijozlar',
      Qator: c.row,
      Nomi: c.name,
      Tafsilot: `${c.existingId ? 'mavjud' : 'yangi'}${c.debt.gt(0) ? ', qarz' : ', avans'}${c.dueDate ? `, muddat ${c.dueDate}` : ''}`,
      Miqdor: null,
      Summa: (c.debt.gt(0) ? c.debt : c.advance).toFixed(2),
      Valyuta: c.currency,
    });
  }
  for (const s of plan.suppliers) {
    out.push({
      "Bo'lim": 'Yetkazib beruvchilar',
      Qator: s.row,
      Nomi: s.name,
      Tafsilot: s.existingId ? 'mavjud' : 'yangi',
      Miqdor: null,
      Summa: s.debt.toFixed(2),
      Valyuta: s.currency,
    });
  }
  return out.slice(0, PREVIEW_ROWS);
}
