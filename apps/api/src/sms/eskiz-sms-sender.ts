import { Logger } from '@nestjs/common';
import { maskPhone, SmsSender, SmsSendResult } from './sms-sender';

/** Eskiz.uz sozlamalari — faqat muhit o'zgaruvchilaridan (`.env.example`). */
export interface EskizConfig {
  email: string;
  password: string;
  /** Jo'natuvchi nomi yoki raqami (Eskiz'da tasdiqlangan), standart `4546`. */
  from: string;
  /** API manzili, standart `https://notify.eskiz.uz/api`. */
  baseUrl: string;
  /** Ixtiyoriy: yetkazish holati uchun callback manzili. */
  callbackUrl?: string;
  /** So'rov vaqti chegarasi, ms. */
  timeoutMs: number;
}

/** `fetch` ning testlarda almashtiriladigan qismi. */
export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export class SmsProviderError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = 'SmsProviderError';
  }
}

/** `+998 90 123-45-67` → `998901234567` (Eskiz formati). O'zbek raqami bo'lmasa — null. */
export function toEskizPhone(phone: string): string | null {
  const digits = phone.replace(/\D/g, '');
  return /^998\d{9}$/.test(digits) ? digits : null;
}

/**
 * Eskiz.uz SMS yuboruvchi (ADR-009). Token `POST /auth/login` (email + parol) bilan olinadi va
 * xotirada saqlanadi; 401 bo'lsa bir marta qayta kiriladi. Xabar: `POST /message/sms/send`
 * (`mobile_phone`, `message`, `from`, ixtiyoriy `callback_url`).
 *
 * Eslatma: Eskiz yangi matnlarni (shablonlarni) moderatsiyadan o'tkazadi — SMS shabloni
 * o'zgartirilganda Eskiz kabinetida tasdiqlatish kerak bo'lishi mumkin (docs/sprint-5.md).
 */
export class EskizSmsSender implements SmsSender {
  readonly provider = 'eskiz';
  private readonly logger = new Logger('EskizSms');
  private token: string | null = null;

  constructor(
    private readonly config: EskizConfig,
    private readonly fetchImpl: FetchLike = (url, init) => fetch(url, init),
  ) {}

  async send(phone: string, text: string): Promise<SmsSendResult> {
    const mobile = toEskizPhone(phone);
    if (!mobile) throw new SmsProviderError('Phone number is not an Uzbekistan mobile number');

    let res = await this.post(mobile, text, await this.getToken());
    if (res.status === 401) {
      this.token = null;
      res = await this.post(mobile, text, await this.getToken());
    }
    const body = await readJson(res);
    if (!res.ok) {
      const message = typeof body.message === 'string' ? body.message : `HTTP ${res.status}`;
      throw new SmsProviderError(`Eskiz rejected the message: ${message}`, res.status);
    }
    const id = body.id ?? (body.data as Record<string, unknown> | undefined)?.id;
    this.logger.log(`sms sent to ${maskPhone(phone)}`);
    return { providerMessageId: id === undefined || id === null ? null : String(id) };
  }

  private async getToken(): Promise<string> {
    if (this.token) return this.token;
    const form = new URLSearchParams({ email: this.config.email, password: this.config.password });
    const res = await this.fetchImpl(`${this.config.baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      signal: AbortSignal.timeout(this.config.timeoutMs),
    });
    const body = await readJson(res);
    const token = (body.data as Record<string, unknown> | undefined)?.token;
    if (!res.ok || typeof token !== 'string' || !token) {
      throw new SmsProviderError(`Eskiz login failed (HTTP ${res.status})`, res.status);
    }
    this.token = token;
    return token;
  }

  private post(mobile: string, text: string, token: string): Promise<Response> {
    const form = new URLSearchParams({
      mobile_phone: mobile,
      message: text,
      from: this.config.from,
    });
    if (this.config.callbackUrl) form.set('callback_url', this.config.callbackUrl);
    return this.fetchImpl(`${this.config.baseUrl}/message/sms/send`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
      signal: AbortSignal.timeout(this.config.timeoutMs),
    });
  }
}

async function readJson(res: Response): Promise<Record<string, unknown>> {
  try {
    const parsed: unknown = await res.json();
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Env'dan Eskiz sozlamalari; `ESKIZ_EMAIL` va `ESKIZ_PASSWORD` bo'lmasa — null. */
export function eskizConfigFromEnv(env: NodeJS.ProcessEnv = process.env): EskizConfig | null {
  const email = env.ESKIZ_EMAIL?.trim();
  const password = env.ESKIZ_PASSWORD;
  if (!email || !password) return null;
  return {
    email,
    password,
    from: env.ESKIZ_FROM?.trim() || '4546',
    baseUrl: (env.ESKIZ_BASE_URL?.trim() || 'https://notify.eskiz.uz/api').replace(/\/+$/, ''),
    callbackUrl: env.ESKIZ_CALLBACK_URL?.trim() || undefined,
    timeoutMs: 15_000,
  };
}
