import { Locale, NotificationType, Prisma } from '@prisma/client';
import { localize } from '../common/i18n/translit';

/** Kunlik eslatma (Notification qatori) — push uchun kerakli qismi. */
export interface PushNotificationSource {
  id: string;
  type: NotificationType;
  payload: Prisma.JsonValue;
}

/**
 * Bosilganda mobil ilovada ochiladigan ekran (apps/mobile/src/push/routes.ts dagi ro'yxat bilan
 * bir xil nomlar). Noma'lum ekranni ilova e'tiborsiz qoldiradi.
 */
export type PushRoute =
  | { screen: 'CustomerDetail'; params: { id: string } }
  | { screen: 'CustomersList'; params: { sort: 'debt' } }
  | { screen: 'ProductStock'; params: { productId: string; locationId: string } }
  | { screen: 'StockList'; params: { lowOnly: true } }
  | { screen: 'Notifications' };

export interface PushContent {
  title: string;
  body: string;
  data: { notificationId: string; type: NotificationType; route: PushRoute };
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {};
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const str = (v: unknown): string =>
  typeof v === 'string' || typeof v === 'number' ? String(v) : '';

/** Matndagi `{nom}` larni almashtiradi (shablon avval tarjima qilinadi, qiymatlar — yo'q). */
function fill(template: string, locale: Locale, params: Record<string, string>): string {
  return localize(template, locale).replace(/\{(\w+)\}/g, (_, k: string) => params[k] ?? '');
}

const ddmmyyyy = (iso: string): string =>
  /^\d{4}-\d{2}-\d{2}$/.test(iso)
    ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`
    : iso;

const BODY_MAX = 178; // Expo/iOS bildirishnomasi qisqa ko'rinadi — ortiqchasi "…" bilan kesiladi.
const clip = (s: string): string => (s.length > BODY_MAX ? `${s.slice(0, BODY_MAX - 1)}…` : s);

/**
 * Push matni va marshruti (docs/sprint-6.md). Shablonlar lotin yozuvida; foydalanuvchi tili kirill
 * bo'lsa server transliteratsiyasi (`localize`) bilan o'giriladi, mijoz/tovar nomlari o'zgarmaydi.
 */
export function buildPushContent(n: PushNotificationSource, locale: Locale): PushContent {
  const p = obj(n.payload);
  const count = str(p.count) || '0';
  const base = { notificationId: n.id, type: n.type };

  if (n.type === NotificationType.OVERDUE_DEBT) {
    const customers = list(p.customers);
    const names = customers
      .slice(0, 3)
      .map((c) => str(c.name))
      .filter(Boolean)
      .join(', ');
    const first = customers[0];
    const route: PushRoute =
      count === '1' && first && str(first.customerId)
        ? { screen: 'CustomerDetail', params: { id: str(first.customerId) } }
        : { screen: 'CustomersList', params: { sort: 'debt' } };
    return {
      title: localize("Muddati o'tgan qarzlar", locale),
      body: clip(
        fill("{count} ta mijozning qarzi muddati o'tgan", locale, { count }) +
          (names ? `: ${names}` : ''),
      ),
      data: { ...base, route },
    };
  }

  if (n.type === NotificationType.LOW_STOCK) {
    const items = list(p.items);
    const names = items
      .slice(0, 3)
      .map((i) => [str(i.name), str(i.article)].filter(Boolean).join(' '))
      .filter(Boolean)
      .join(', ');
    const first = items[0];
    const route: PushRoute =
      count === '1' && first && str(first.productId) && str(first.locationId)
        ? {
            screen: 'ProductStock',
            params: { productId: str(first.productId), locationId: str(first.locationId) },
          }
        : { screen: 'StockList', params: { lowOnly: true } };
    return {
      title: localize('Kam qoldiq', locale),
      body: clip(
        fill('{count} ta tovar kam qoldi', locale, { count }) + (names ? `: ${names}` : ''),
      ),
      data: { ...base, route },
    };
  }

  const rateDate = str(p.rateDate);
  return {
    title: localize('Valyuta kursi eskirgan', locale),
    body: rateDate
      ? fill('Oxirgi dollar kursi {date} sanasiga. Bugungi kursni tekshiring.', locale, {
          date: ddmmyyyy(rateDate),
        })
      : localize('Dollar kursi hali kiritilmagan.', locale),
    data: { ...base, route: { screen: 'Notifications' } },
  };
}
