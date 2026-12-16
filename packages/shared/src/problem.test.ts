import { ApiProblem, networkProblem, parseProblem, problemMessage, toProblem } from './problem';

const dict: Record<string, string> = {
  'errors.STOCK_INSUFFICIENT': 'Qoldiq yetmaydi',
  'errors.VALIDATION': "Ma'lumot noto'g'ri",
  'errors.UNKNOWN': 'Kutilmagan xato',
  'errors.NETWORK': "Internet yo'q",
  'errors.stockLine': '{product}, {size}: kerak {requested}, bor {available}',
  'errors.lineIndex': '{line}-qator',
  'errors.RETURN_EXCEEDS_SALE': "Ko'p qaytarib bo'lmaydi",
  'errors.returnLine': '{line}-qator, {size}: {requested}/{available}',
  'errors.packOpenLine': '{product}: {packs}',
  'errors.overpaymentLine': '{debt} < {amount} {currency}',
};
const t = (key: string, params: Record<string, string | number> = {}) =>
  (dict[key] ?? key).replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? `{${k}}`));
const has = (key: string) => key in dict;

describe('problem+json', () => {
  it('parses a business problem response', async () => {
    const res = new Response(
      JSON.stringify({
        type: 'urn:multishop:problem:STOCK_INSUFFICIENT',
        title: 'Qoldiq yetarli emas',
        status: 409,
        code: 'STOCK_INSUFFICIENT',
        errors: [{ lineIndex: 0, productId: 'p1', size: '38', requested: 3, available: 1 }],
      }),
      { status: 409, headers: { 'content-type': 'application/problem+json' } },
    );
    const p = await parseProblem(res);
    expect(p).toBeInstanceOf(ApiProblem);
    expect(p.code).toBe('STOCK_INSUFFICIENT');
    expect(p.isBusiness).toBe(true);
    const m = problemMessage(p, t, has, (id) => (id === 'p1' ? 'Krossovka A1' : undefined));
    expect(m.message).toBe('Qoldiq yetmaydi');
    expect(m.details).toEqual(['Krossovka A1, 38: kerak 3, bor 1']);
  });

  it('adds detail lines for return, pack opening and overpayment problems', () => {
    const ret = toProblem(409, {
      status: 409,
      code: 'RETURN_EXCEEDS_SALE',
      errors: [{ lineIndex: 1, sourceLineId: 'l2', size: '38', requested: 2, available: 1 }],
    });
    expect(problemMessage(ret, t, has)).toEqual({
      message: "Ko'p qaytarib bo'lmaydi",
      details: ['2-qator, 38: 2/1'],
    });
    const pack = toProblem(409, {
      status: 409,
      code: 'PACK_OPEN_REQUIRED',
      errors: [{ lineIndex: 0, productId: 'p1', mode: 'UNIT', size: '38', packs: 1 }],
    });
    expect(problemMessage(pack, t, has, () => 'Krossovka').details).toEqual(['Krossovka: 1']);
    const over = toProblem(409, {
      status: 409,
      code: 'OVERPAYMENT',
      errors: [{ currency: 'UZS', debt: '100.00', amount: '150.00' }],
    });
    expect(problemMessage(over, t, has).details).toEqual(['100.00 < 150.00 UZS']);
    expect(toProblem(405, null).code).toBe('METHOD_NOT_ALLOWED');
  });

  it('falls back to status code when body is not JSON', async () => {
    const p = await parseProblem(new Response('oops', { status: 502 }));
    expect(p.code).toBe('INTERNAL');
    expect(toProblem(404, null).code).toBe('NOT_FOUND');
    expect(toProblem(418, null).code).toBe('HTTP_418');
  });

  it('lists validation field errors', () => {
    const p = toProblem(400, {
      status: 400,
      code: 'VALIDATION',
      errors: [{ field: 'phone', message: 'phone must be E.164' }],
    });
    expect(p.fieldErrors).toEqual([{ field: 'phone', message: 'phone must be E.164' }]);
    expect(problemMessage(p, t, has).details).toEqual(['phone: phone must be E.164']);
  });

  it('uses the server title for unknown business codes', () => {
    const p = toProblem(409, { status: 409, code: 'NEW_RULE', title: 'Yangi qoida' });
    expect(problemMessage(p, t, has).message).toBe('Yangi qoida');
  });

  it('maps network failures and unknown errors', () => {
    expect(problemMessage(networkProblem(new TypeError('fetch failed')), t, has).message).toBe(
      "Internet yo'q",
    );
    expect(problemMessage(new Error('x'), t, has).message).toBe('Kutilmagan xato');
  });
});
