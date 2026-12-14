import { Global, Logger, Module } from '@nestjs/common';
import { EskizSmsSender, eskizConfigFromEnv } from './eskiz-sms-sender';
import { LoggingSmsSender, SMS_SENDER, SmsSender } from './sms-sender';

/**
 * SMS yuboruvchini tanlaydi: `ESKIZ_EMAIL` va `ESKIZ_PASSWORD` berilsa — Eskiz.uz, aks holda
 * log'ga yozuvchi. Testlarda (`NODE_ENV=test`) har doim log'ga yozuvchi — tarmoq yo'q.
 */
export function createSmsSender(env: NodeJS.ProcessEnv = process.env): SmsSender {
  const logger = new Logger('Sms');
  if (env.NODE_ENV === 'test') return new LoggingSmsSender();
  const config = eskizConfigFromEnv(env);
  if (config) return new EskizSmsSender(config);
  if (env.NODE_ENV === 'production') {
    logger.warn('ESKIZ_EMAIL/ESKIZ_PASSWORD are not set: SMS will only be logged, not sent');
  }
  return new LoggingSmsSender();
}

@Global()
@Module({
  providers: [{ provide: SMS_SENDER, useFactory: () => createSmsSender() }],
  exports: [SMS_SENDER],
})
export class SmsCoreModule {}
