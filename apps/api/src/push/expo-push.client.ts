/**
 * Expo push HTTP API (https://docs.expo.dev/push-notifications/sending-notifications/) uchun yupqa
 * mijoz. Global `fetch` ishlatiladi — testlarda u soxta (tarmoqqa so'rov yo'q).
 */
export const EXPO_SEND_URL = 'https://exp.host/--/api/v2/push/send';
export const EXPO_RECEIPTS_URL = 'https://exp.host/--/api/v2/push/getReceipts';
/** Expo bitta so'rovda ko'pi bilan 100 xabar qabul qiladi. */
export const SEND_BATCH_SIZE = 100;
/** Kvitansiyalar so'rovida ko'pi bilan 1000 id. */
export const RECEIPT_BATCH_SIZE = 1000;

export interface ExpoMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: 'default' | null;
  priority?: 'default' | 'normal' | 'high';
  channelId?: string;
}

export type ExpoTicket =
  | { status: 'ok'; id: string }
  | { status: 'error'; message?: string; details?: { error?: string; expoPushToken?: string } };

export type ExpoReceipt =
  { status: 'ok' } | { status: 'error'; message?: string; details?: { error?: string } };

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export class ExpoPushClient {
  constructor(private readonly accessToken?: string) {}

  private headers(): Record<string, string> {
    return {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(this.accessToken ? { Authorization: `Bearer ${this.accessToken}` } : {}),
    };
  }

  private async post(url: string, body: unknown): Promise<unknown> {
    const res = await fetch(url, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Expo push HTTP ${res.status}: ${text.slice(0, 200)}`);
    }
    return res.json();
  }

  /** Bitta paket (≤ 100 xabar); javob tartibi xabarlar tartibi bilan bir xil. */
  async send(messages: ExpoMessage[]): Promise<ExpoTicket[]> {
    const json = (await this.post(EXPO_SEND_URL, messages)) as { data?: unknown };
    if (!Array.isArray(json.data) || json.data.length !== messages.length) {
      throw new Error('Expo push: unexpected response shape');
    }
    return json.data as ExpoTicket[];
  }

  async receipts(ids: string[]): Promise<Record<string, ExpoReceipt>> {
    const json = (await this.post(EXPO_RECEIPTS_URL, { ids })) as { data?: unknown };
    return json.data && typeof json.data === 'object'
      ? (json.data as Record<string, ExpoReceipt>)
      : {};
  }
}
