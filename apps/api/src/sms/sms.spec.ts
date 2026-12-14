import { BusinessError } from '../common/errors/business-error';
import {
  EskizSmsSender,
  eskizConfigFromEnv,
  SmsProviderError,
  toEskizPhone,
} from './eskiz-sms-sender';
import { createSmsSender } from './sms-core.module';
import { LoggingSmsSender } from './sms-sender';
import {
  assertValidTemplate,
  DEFAULT_SMS_TEMPLATE,
  formatSmsAmount,
  formatSmsDate,
  renderTemplate,
  smsCurrency,
} from './sms-template';

describe('SMS template (FR-HIS-16)', () => {
  const values = {
    name: 'Akmal',
    debt: formatSmsAmount('144000.00'),
    currency: smsCurrency('UZS'),
    dueDate: formatSmsDate('2026-12-24'),
    company: 'Multi shop',
  };

  it('renders the default template with every placeholder', () => {
    expect(renderTemplate(DEFAULT_SMS_TEMPLATE, values)).toBe(
      "Hurmatli Akmal! Sizning 144 000 so'm qarzingiz bor. To'lov muddati: 24.12.2026. Multi shop",
    );
  });

  it('renders Cyrillic templates and collapses blanks left by empty values', () => {
    expect(
      renderTemplate('Ҳурматли {name},  қарз {debt} {currency} {company}', {
        ...values,
        company: '',
      }),
    ).toBe("Ҳурматли Akmal, қарз 144 000 so'm");
  });

  it('formats amounts, currency and dates', () => {
    expect(formatSmsAmount('1234567.5')).toBe('1 234 567,50');
    expect(formatSmsAmount('50.00')).toBe('50');
    expect(formatSmsAmount('-1000')).toBe('-1 000');
    expect(smsCurrency('USD')).toBe('USD');
    expect(formatSmsDate(null)).toBe('-');
  });

  it('rejects unknown placeholders with TEMPLATE_INVALID', () => {
    expect(() => assertValidTemplate('Salom {name} {qarz} {}')).toThrow(BusinessError);
    try {
      assertValidTemplate('Salom {qarz}');
    } catch (err) {
      expect((err as BusinessError).code).toBe('TEMPLATE_INVALID');
    }
    expect(() => assertValidTemplate(DEFAULT_SMS_TEMPLATE)).not.toThrow();
  });
});

describe('Eskiz sender (mocked HTTP, no network)', () => {
  const config = {
    email: 'e@example.com',
    password: 'p',
    from: '4546',
    baseUrl: 'https://eskiz.test/api',
    timeoutMs: 1000,
  };
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });

  it('logs in once, sends form-encoded and returns the provider id', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = jest.fn((url: string, init: RequestInit) => {
      calls.push({ url, init });
      if (url.endsWith('/auth/login')) return Promise.resolve(json(200, { data: { token: 't1' } }));
      return Promise.resolve(json(200, { id: 'abc-1', status: 'waiting' }));
    });
    const sender = new EskizSmsSender(config, fetchImpl);
    await expect(sender.send('+998 90 123-45-67', 'Salom')).resolves.toEqual({
      providerMessageId: 'abc-1',
    });
    await sender.send('+998901234567', 'Yana');
    expect(calls.map((c) => c.url)).toEqual([
      'https://eskiz.test/api/auth/login',
      'https://eskiz.test/api/message/sms/send',
      'https://eskiz.test/api/message/sms/send',
    ]);
    const body = new URLSearchParams(calls[1].init.body as string);
    expect(Object.fromEntries(body)).toEqual({
      mobile_phone: '998901234567',
      message: 'Salom',
      from: '4546',
    });
    expect((calls[1].init.headers as Record<string, string>).Authorization).toBe('Bearer t1');
  });

  it('re-logs in once on 401', async () => {
    let logins = 0;
    let sends = 0;
    const fetchImpl = jest.fn((url: string) => {
      if (url.endsWith('/auth/login')) {
        logins += 1;
        return Promise.resolve(json(200, { data: { token: `t${logins}` } }));
      }
      sends += 1;
      return Promise.resolve(sends === 1 ? json(401, {}) : json(200, { id: 7 }));
    });
    const sender = new EskizSmsSender(config, fetchImpl);
    await expect(sender.send('+998901234567', 'x')).resolves.toEqual({ providerMessageId: '7' });
    expect(logins).toBe(2);
  });

  it('throws SmsProviderError on rejection, failed login and non-Uzbek phones', async () => {
    const rejecting = new EskizSmsSender(config, (url) =>
      Promise.resolve(
        url.endsWith('/auth/login')
          ? json(200, { data: { token: 't' } })
          : json(400, { message: 'bad text' }),
      ),
    );
    await expect(rejecting.send('+998901234567', 'x')).rejects.toThrow('bad text');
    const noLogin = new EskizSmsSender(config, () => Promise.resolve(json(401, {})));
    await expect(noLogin.send('+998901234567', 'x')).rejects.toBeInstanceOf(SmsProviderError);
    const never = jest.fn();
    await expect(new EskizSmsSender(config, never).send('+1 555 0100', 'x')).rejects.toThrow(
      SmsProviderError,
    );
    expect(never).not.toHaveBeenCalled();
    expect(toEskizPhone('901234567')).toBeNull();
  });

  it('is configured only from env; the logging sender is the default and always in tests', () => {
    expect(eskizConfigFromEnv({})).toBeNull();
    expect(
      eskizConfigFromEnv({
        ESKIZ_EMAIL: 'a@b.c',
        ESKIZ_PASSWORD: 'x',
        ESKIZ_BASE_URL: 'https://h/api/',
      }),
    ).toMatchObject({ from: '4546', baseUrl: 'https://h/api' });
    expect(createSmsSender({ NODE_ENV: 'development' })).toBeInstanceOf(LoggingSmsSender);
    expect(
      createSmsSender({ NODE_ENV: 'test', ESKIZ_EMAIL: 'a@b.c', ESKIZ_PASSWORD: 'x' }),
    ).toBeInstanceOf(LoggingSmsSender);
    expect(
      createSmsSender({ NODE_ENV: 'development', ESKIZ_EMAIL: 'a@b.c', ESKIZ_PASSWORD: 'x' }),
    ).toBeInstanceOf(EskizSmsSender);
  });
});
