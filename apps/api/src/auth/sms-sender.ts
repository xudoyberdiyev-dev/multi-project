import { Injectable, Logger } from '@nestjs/common';

export const SMS_SENDER = Symbol('SMS_SENDER');

/** SMS provayder interfeysi (ADR-009). Haqiqiy Eskiz.uz implementatsiyasi — Sprint 5. */
export interface SmsSender {
  send(phone: string, text: string): Promise<void>;
}

/** Telefonni log uchun yashiradi: +998901234567 → +998..*** */
export function maskPhone(phone: string): string {
  return `${phone.slice(0, 4)}..***`;
}

/** Dev implementatsiya: SMS yubormaydi, faqat log'ga yozadi. Matn (kod) log'ga yozilmaydi. */
@Injectable()
export class LoggingSmsSender implements SmsSender {
  private readonly logger = new Logger('Sms');

  send(phone: string, _text: string): Promise<void> {
    this.logger.log(`code sent to ${maskPhone(phone)}`);
    return Promise.resolve();
  }
}
