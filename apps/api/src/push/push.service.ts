import { Injectable, Logger } from '@nestjs/common';
import { Locale } from '@prisma/client';
import { AuthUser } from '../common/auth/auth-user';
import { PrismaService } from '../prisma/prisma.service';
import {
  chunk,
  ExpoMessage,
  ExpoPushClient,
  RECEIPT_BATCH_SIZE,
  SEND_BATCH_SIZE,
} from './expo-push.client';
import { buildPushContent, PushNotificationSource } from './push-messages';
import { PushDeviceInput, PushDeviceView } from './push.dto';

/** Kvitansiya Expo'da tayyor bo'lishi uchun kutish (Expo tavsiyasi — ~15 daqiqa). */
export const RECEIPT_DELAY_MS = 15 * 60 * 1000;
/** Shundan eski kvitansiya kutilmaydi (Expo ularni 24 soat saqlaydi). */
export const RECEIPT_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** Xotiradagi kutilayotgan kvitansiyalar chegarasi (eskilari tashlanadi). */
export const MAX_PENDING_RECEIPTS = 10_000;
/** Bitta foydalanuvchining faol qurilmalari chegarasi; oshsa eng eski o'chiriladi. */
export const MAX_DEVICES_PER_USER = 10;

/** Push oladigan foydalanuvchilar huquqi — ilova ichidagi eslatmalar bilan bir xil. */
const PUSH_PERMISSION = 'notification.view';

export interface PushConfig {
  enabled: boolean;
  accessToken?: string;
}

export function pushConfigFromEnv(env: NodeJS.ProcessEnv = process.env): PushConfig {
  return {
    enabled: env.PUSH_ENABLED === 'true',
    accessToken: env.EXPO_ACCESS_TOKEN || undefined,
  };
}

export interface SendResult {
  sent: number;
  failed: number;
  disabled: number;
}

const DEVICE_NOT_REGISTERED = 'DeviceNotRegistered';

/**
 * Push bildirishnomalar (docs/sprint-6.md): qurilmalarni ro'yxatga olish va Expo push xizmati
 * orqali yuborish. `PUSH_ENABLED=true` bo'lmasa hech narsa yuborilmaydi (qurilmalar baribir
 * saqlanadi). Xato push eslatma yaratishni to'xtatmaydi — faqat log'ga yoziladi.
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  private readonly config: PushConfig;
  private client: ExpoPushClient;
  /** ticket id → token va yuborilgan vaqt (server qayta ishga tushsa yo'qoladi — qabul qilingan). */
  private readonly pending = new Map<string, { token: string; at: number }>();

  constructor(private readonly prisma: PrismaService) {
    this.config = pushConfigFromEnv();
    this.client = new ExpoPushClient(this.config.accessToken);
  }

  get enabled(): boolean {
    return this.config.enabled;
  }

  /** Testlar uchun: konfiguratsiyani almashtirish. */
  configure(config: Partial<PushConfig>): void {
    Object.assign(this.config, config);
    this.client = new ExpoPushClient(this.config.accessToken);
  }

  get pendingReceipts(): number {
    return this.pending.size;
  }

  // ── qurilmalar ──

  /** Token bo'yicha upsert (idempotent): boshqa foydalanuvchida bo'lsa — joriy foydalanuvchiga o'tadi. */
  async register(user: AuthUser, input: PushDeviceInput): Promise<PushDeviceView> {
    const now = new Date();
    const data = {
      companyId: user.companyId,
      userId: user.userId,
      platform: input.platform,
      locale: input.locale ?? null,
      lastSeenAt: now,
      disabledAt: null,
    };
    const row = await this.prisma.$transaction(async (tx) => {
      const device = await tx.pushDevice.upsert({
        where: { expoPushToken: input.expoPushToken },
        create: { ...data, expoPushToken: input.expoPushToken },
        update: data,
      });
      const active = await tx.pushDevice.findMany({
        where: { userId: user.userId, disabledAt: null },
        orderBy: [{ lastSeenAt: 'desc' }, { id: 'desc' }],
        select: { id: true },
      });
      const extra = active.slice(MAX_DEVICES_PER_USER).map((d) => d.id);
      if (extra.length) {
        await tx.pushDevice.updateMany({ where: { id: { in: extra } }, data: { disabledAt: now } });
      }
      return device;
    });
    return {
      id: row.id,
      expoPushToken: row.expoPushToken,
      platform: row.platform,
      locale: row.locale,
      createdAt: row.createdAt.toISOString(),
      lastSeenAt: row.lastSeenAt.toISOString(),
    };
  }

  /** Faqat o'z tokenini o'chiradi; yo'q bo'lsa ham xato emas (chiqishda takror chaqirilishi mumkin). */
  async unregister(user: AuthUser, token: string): Promise<void> {
    await this.prisma.pushDevice.deleteMany({
      where: { expoPushToken: token, userId: user.userId },
    });
  }

  // ── yuborish ──

  /**
   * Yangi eslatmalar uchun push navbatga qo'yiladi (kutilmaydi). Eslatma tranzaksiyasi yopilgandan
   * keyin chaqiriladi, shuning uchun push xatosi eslatmani bekor qilmaydi.
   */
  enqueueForNotifications(companyId: string, notifications: PushNotificationSource[]): void {
    if (!this.config.enabled || !notifications.length) return;
    void this.sendForNotifications(companyId, notifications).catch((err: unknown) =>
      this.logger.error(`push for company ${companyId} failed: ${errorText(err)}`),
    );
  }

  /** Kompaniyaning `notification.view` huquqli faol foydalanuvchilari qurilmalariga yuboradi. */
  async sendForNotifications(
    companyId: string,
    notifications: PushNotificationSource[],
  ): Promise<SendResult> {
    if (!this.config.enabled || !notifications.length) return { sent: 0, failed: 0, disabled: 0 };
    const users = await this.prisma.user.findMany({
      where: {
        companyId,
        isActive: true,
        roles: {
          some: { role: { permissions: { some: { permissionCode: PUSH_PERMISSION } } } },
        },
      },
      select: { id: true, locale: true },
    });
    if (!users.length) return { sent: 0, failed: 0, disabled: 0 };
    const locales = new Map(users.map((u) => [u.id, u.locale]));
    const devices = await this.prisma.pushDevice.findMany({
      where: { companyId, userId: { in: [...locales.keys()] }, disabledAt: null },
      select: { expoPushToken: true, userId: true },
      orderBy: { id: 'asc' },
    });
    const messages: ExpoMessage[] = [];
    for (const n of notifications) {
      for (const d of devices) {
        const content = buildPushContent(n, locales.get(d.userId) ?? Locale.UZ_LATN);
        messages.push({
          to: d.expoPushToken,
          title: content.title,
          body: content.body,
          data: content.data,
          sound: 'default',
          priority: 'high',
          channelId: 'default',
        });
      }
    }
    return this.sendMessages(messages);
  }

  /**
   * Xabarlarni 100 tadan paketlab yuboradi. Paket xatosi (tarmoq, 5xx) keyingi paketlarni
   * to'xtatmaydi, qayta urinilmaydi. `DeviceNotRegistered` chiptasi — qurilma darhol o'chiriladi;
   * muvaffaqiyatli chiptalar kvitansiya tekshiruvi uchun eslab qolinadi.
   */
  async sendMessages(messages: ExpoMessage[], now = Date.now()): Promise<SendResult> {
    const result: SendResult = { sent: 0, failed: 0, disabled: 0 };
    if (!this.config.enabled || !messages.length) return result;
    const dead = new Set<string>();
    for (const batch of chunk(messages, SEND_BATCH_SIZE)) {
      let tickets;
      try {
        tickets = await this.client.send(batch);
      } catch (err) {
        result.failed += batch.length;
        this.logger.warn(`expo push batch failed: ${errorText(err)}`);
        continue;
      }
      tickets.forEach((t, i) => {
        const token = batch[i]!.to;
        if (t.status === 'ok') {
          result.sent += 1;
          this.remember(t.id, token, now);
        } else {
          result.failed += 1;
          if (t.details?.error === DEVICE_NOT_REGISTERED) dead.add(token);
          else this.logger.warn(`expo push ticket error: ${t.details?.error ?? t.message ?? '?'}`);
        }
      });
    }
    result.disabled = await this.disable([...dead]);
    return result;
  }

  /**
   * Kvitansiyalarni tekshiradi (rejalashtirilgan ish, push.scheduler.ts). 15 daqiqadan eski
   * chiptalar so'raladi; `DeviceNotRegistered` — qurilma o'chiriladi. Javobda hali yo'q kvitansiya
   * 24 soatgacha kutiladi.
   */
  async checkReceipts(now = Date.now()): Promise<{ checked: number; disabled: number }> {
    const due = [...this.pending.entries()].filter(([, v]) => now - v.at >= RECEIPT_DELAY_MS);
    if (!due.length) return { checked: 0, disabled: 0 };
    const dead = new Set<string>();
    let checked = 0;
    for (const batch of chunk(due, RECEIPT_BATCH_SIZE)) {
      let receipts;
      try {
        receipts = await this.client.receipts(batch.map(([id]) => id));
      } catch (err) {
        this.logger.warn(`expo receipts request failed: ${errorText(err)}`);
        continue;
      }
      for (const [id, { token, at }] of batch) {
        const r = receipts[id];
        if (!r) {
          if (now - at >= RECEIPT_MAX_AGE_MS) this.pending.delete(id);
          continue;
        }
        checked += 1;
        this.pending.delete(id);
        if (r.status === 'error') {
          if (r.details?.error === DEVICE_NOT_REGISTERED) dead.add(token);
          else this.logger.warn(`expo push receipt error: ${r.details?.error ?? r.message ?? '?'}`);
        }
      }
    }
    return { checked, disabled: await this.disable([...dead]) };
  }

  private remember(id: string, token: string, at: number): void {
    if (this.pending.size >= MAX_PENDING_RECEIPTS) {
      const oldest = this.pending.keys().next().value;
      if (oldest !== undefined) this.pending.delete(oldest);
    }
    this.pending.set(id, { token, at });
  }

  private async disable(tokens: string[]): Promise<number> {
    if (!tokens.length) return 0;
    const res = await this.prisma.pushDevice.updateMany({
      where: { expoPushToken: { in: tokens }, disabledAt: null },
      data: { disabledAt: new Date() },
    });
    if (res.count) this.logger.log(`push: disabled ${res.count} unregistered device(s)`);
    return res.count;
  }
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
