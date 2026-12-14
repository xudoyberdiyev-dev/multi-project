import { Injectable, Logger } from '@nestjs/common';

export const SMS_SENDER = Symbol('SMS_SENDER');

/** Provayder qabul qilgan xabar: provayderdagi id (log yuboruvchida yo'q). */
export interface SmsSendResult {
  providerMessageId: string | null;
}

/**
 * SMS provayder interfeysi (ADR-009). Implementatsiyalar: `EskizSmsSender` (Eskiz.uz, faqat env
 * bilan sozlanadi) va `LoggingSmsSender` (env bo'lmasa standart, testlarda doim).
 * Xato bo'lsa `send` istisno tashlaydi (xabar matni va token istisnoga yozilmaydi).
 */
export interface SmsSender {
  /** `eskiz` yoki `log` — sozlamalar sahifasida ko'rsatiladi. */
  readonly provider: string;
  send(phone: string, text: string): Promise<SmsSendResult>;
}

/** Telefonni log uchun yashiradi: +998901234567 → +998..*** */
export function maskPhone(phone: string): string {
  return `${phone.slice(0, 4)}..***`;
}

/** Dev implementatsiya: SMS yubormaydi, faqat log'ga yozadi. Matn (kod) log'ga yozilmaydi. */
@Injectable()
export class LoggingSmsSender implements SmsSender {
  readonly provider = 'log';
  private readonly logger = new Logger('Sms');

  send(phone: string, _text: string): Promise<SmsSendResult> {
    this.logger.log(`sms logged (not sent) to ${maskPhone(phone)}`);
    return Promise.resolve({ providerMessageId: null });
  }
}
