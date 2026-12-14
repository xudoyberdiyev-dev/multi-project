#!/usr/bin/env node
/**
 * Veb panelning BFF orqali "tutun" sinovi (docs/web-panel.md §10).
 *
 * Faqat lokal xizmatlarga qarshi: ishga tushgan API (bo'sh, seed qilingan baza) va `next start`.
 * Brauzer qiladigan so'rovlarni takrorlaydi: /api/auth/* (cookie sessiya) va /api/bff/* proksi.
 *
 *   SMOKE_PHONE=+99890... SMOKE_PASSWORD=... node apps/web/scripts/smoke.mjs
 *
 * Muhit: WEB_URL (standart http://localhost:3001), SMOKE_PHONE, SMOKE_PASSWORD — seed egasi
 * (SEED_OWNER_PHONE / SEED_OWNER_PASSWORD). Har ishga tushishda yangi nomlar bilan yozuvlar yaratadi.
 * Kurs bo'lishi shart (USD to'lov qadami): API CBU'dan ololmasa `ExchangeRate` qatorini qo'lda kiriting.
 */
import { randomUUID } from 'node:crypto';

const WEB = (process.env.WEB_URL || 'http://localhost:3001').replace(/\/+$/, '');
const PHONE = process.env.SMOKE_PHONE;
const PASSWORD = process.env.SMOKE_PASSWORD;

const host = new URL(WEB).hostname;
if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(host)) {
  console.error(`WEB_URL faqat lokal bo'lishi mumkin (berilgan: ${host})`);
  process.exit(2);
}
if (!PHONE || !PASSWORD) {
  console.error('SMOKE_PHONE va SMOKE_PASSWORD kerak (seed egasining lokal hisobi)');
  process.exit(2);
}

// ── Cookie (brauzer o'rniga): nom → qiymat; path tekshiruvi soddalashtirilgan ──
const jar = new Map();
function storeCookies(res) {
  for (const line of res.headers.getSetCookie?.() ?? []) {
    const [pair, ...attrs] = line.split(';');
    const eq = pair.indexOf('=');
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    const expired = attrs.some((a) => /^\s*max-age=0\s*$/i.test(a)) || value === '';
    if (expired) jar.delete(name);
    else jar.set(name, value);
  }
}
const cookieHeader = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');

let step = 0;
const results = [];
function ok(name, detail = '') {
  step += 1;
  results.push({ step, name, ok: true });
  console.log(`✓ ${String(step).padStart(2)} ${name}${detail ? ` — ${detail}` : ''}`);
}
function fail(name, err) {
  step += 1;
  results.push({ step, name, ok: false });
  console.log(`✗ ${String(step).padStart(2)} ${name}: ${err instanceof Error ? err.message : err}`);
}

async function call(method, path, { body, form, key, cookies = true, raw = false } = {}) {
  const headers = { accept: 'application/json' };
  if (method !== 'GET') headers['x-ms-csrf'] = '1';
  if (cookies && jar.size) headers.cookie = cookieHeader();
  if (key) headers['idempotency-key'] = key;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${WEB}${path}`, { method, headers, body: payload, redirect: 'manual' });
  storeCookies(res);
  if (raw) return res;
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const e = new Error(
      `${method} ${path} → ${res.status} ${data?.code ?? ''} ${data?.detail ?? data?.title ?? ''}`,
    );
    e.status = res.status;
    e.data = data;
    throw e;
  }
  return data;
}
const bff = (method, path, opts) => call(method, `/api/bff/${path}`, opts);
const doc = (path, body) => bff('POST', path, { body, key: randomUUID() });

function expect(cond, message) {
  if (!cond) throw new Error(message);
}

async function run(name, fn) {
  try {
    const detail = await fn();
    ok(name, typeof detail === 'string' ? detail : '');
    return true;
  } catch (e) {
    fail(name, e);
    if (e?.data && typeof e.data === 'object') console.log('     ', JSON.stringify(e.data));
    return false;
  }
}

// 1×1 PNG (rasm yuklash/o'qish uchun).
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const tag = Date.now().toString(36);
const s = {};

async function main() {
  console.log(`Veb: ${WEB}`);

  await run('login (/api/auth/login → httpOnly cookie)', async () => {
    const res = await call('POST', '/api/auth/login', {
      body: { phone: PHONE, password: PASSWORD },
      raw: true,
    });
    expect(res.status === 204, `status ${res.status}`);
    expect(jar.has('ms_at') && jar.has('ms_rt'), 'sessiya cookie yo‘q');
    const me = await bff('GET', 'me');
    s.me = me;
    return `${me.fullName}, ${me.permissions.length} ruxsat`;
  });
  if (!s.me) return;

  await run('refresh (/api/auth/refresh, token aylantirish)', async () => {
    const before = jar.get('ms_rt');
    const res = await call('POST', '/api/auth/refresh', { raw: true });
    expect(res.status === 204, `status ${res.status}`);
    expect(jar.get('ms_rt') !== before, 'refresh token almashmadi');
    await bff('GET', 'me');
  });

  await run('joylar va kurs', async () => {
    const locs = await bff('GET', 'locations');
    s.store = locs.find((l) => l.type === 'STORE' && l.isActive);
    // Yangi (seed qilingan) bazada joy yo'q — do'kon yaratiladi.
    if (!s.store) {
      s.store = await bff('POST', 'locations', { body: { name: `Do'kon ${tag}`, type: 'STORE' } });
    }
    const rate = await bff('GET', 'exchange-rates/latest');
    s.rate = rate;
    return `do'kon ${s.store.name}; kurs ${rate.rate} (${rate.date}${rate.isStale ? ', eskirgan' : ''})`;
  });

  await run('kategoriya', async () => {
    s.category = await bff('POST', 'categories', { body: { name: `Poyabzal ${tag}` } });
  });
  await run('qadoq konfiguratsiyasi (36:1, 37:2, 38:2, 39:1)', async () => {
    s.pack = await bff('POST', 'pack-configs', {
      body: {
        name: `6 juft ${tag}`,
        items: [
          { size: '36', quantity: 1 },
          { size: '37', quantity: 2 },
          { size: '38', quantity: 2 },
          { size: '39', quantity: 1 },
        ],
      },
    });
  });
  await run('tovar (PACKED)', async () => {
    s.product = await bff('POST', 'products', {
      body: {
        categoryId: s.category.id,
        packConfigId: s.pack.id,
        article: `SM-${tag}`,
        name: 'Krossovka',
        color: 'qora',
        unitKind: 'PACKED',
        minStock: 1,
      },
    });
  });
  await run('narxlar (UZS: qadoq ulgurji, juft chakana)', async () => {
    const p = await bff('PUT', `products/${s.product.id}/prices`, {
      body: { priceCurrency: 'UZS', wholesalePackPrice: '600000.00', retailUnitPrice: '120000.00' },
    });
    expect(p.wholesalePackPrice === '600000.00', `wholesalePackPrice=${p.wholesalePackPrice}`);
  });
  await run('tovar rasmi: yuklash va /api/bff/files/{id}', async () => {
    const form = new FormData();
    form.set('file', new Blob([PNG], { type: 'image/png' }), 'p.png');
    const p = await bff('PUT', `products/${s.product.id}/image`, { form });
    expect(p.imageFileId, 'imageFileId yo‘q');
    const res = await call('GET', `/api/bff/files/${p.imageFileId}`, { raw: true });
    expect(res.status === 200, `status ${res.status}`);
    expect(
      (res.headers.get('content-type') ?? '').startsWith('image/png'),
      res.headers.get('content-type'),
    );
    return `${(await res.arrayBuffer()).byteLength} bayt`;
  });

  await run('yetkazib beruvchi va mijoz', async () => {
    s.supplier = await bff('POST', 'suppliers', { body: { name: `Ta'minotchi ${tag}` } });
    const c = await bff('POST', 'customers', {
      body: { name: `Mijoz ${tag}`, type: 'WHOLESALE', phone: null },
    });
    expect(!('totals' in c), 'POST /customers qisqa shakl qaytarishi kerak');
    s.customer = c;
  });

  await run('kirim (3 qadoq, qisman to‘lov)', async () => {
    const d = await doc('purchases', {
      supplierId: s.supplier.id,
      locationId: s.store.id,
      currency: 'UZS',
      lines: [{ productId: s.product.id, mode: 'FULL_PACK', quantity: 3, unitPrice: '420000.00' }],
      payments: [{ method: 'CASH', currency: 'UZS', amount: '260000.00' }],
    });
    expect(d.status === 'POSTED', d.status);
    s.purchase = d;
    return `${d.number}, jami ${d.total}`;
  });

  const saleBody = (extra = {}) => ({
    saleKind: 'WHOLESALE',
    locationId: s.store.id,
    customerId: s.customer.id,
    currency: 'UZS',
    lines: [
      { productId: s.product.id, mode: 'FULL_PACK', quantity: 1 },
      {
        productId: s.product.id,
        mode: 'HALF_PACK',
        items: [
          { size: '37', quantity: 2 },
          { size: '38', quantity: 1 },
        ],
        discount: '10000.00',
      },
    ],
    payments: [{ method: 'CASH', currency: 'UZS', amount: '200000.00' }],
    ...extra,
  });

  await run('savdo preview (to‘liq + yarim qadoq)', async () => {
    const pv = await bff('POST', 'sales/preview', { body: saleBody() });
    expect(pv.ok === true, `ok=${pv.ok} ${JSON.stringify(pv.shortages)}`);
    expect(pv.lines.length === 2, `lines=${pv.lines.length}`);
    expect(
      pv.packOpenings.some((o) => o.mode === 'HALF_PACK' && !o.requiresConfirmation),
      'yarim qadoq ochilishi yo‘q',
    );
    s.preview = pv;
    return `jami ${pv.total}, qarz ${pv.debt}, qadoq ochish ${pv.packOpenings.length}`;
  });

  await run('savdo (POST /sales)', async () => {
    const sale = await doc('sales', saleBody());
    expect(sale.type === 'SALE' && sale.status === 'POSTED', `${sale.type} ${sale.status}`);
    expect(sale.total === s.preview.total, `total ${sale.total} ≠ preview ${s.preview.total}`);
    expect(sale.debt === s.preview.debt, `debt ${sale.debt} ≠ preview ${s.preview.debt}`);
    s.sale = sale;
    return `${sale.number}: jami ${sale.total}, to'langan ${sale.paid}, qarz ${sale.debt}, qadoq ochildi ${sale.packOpenings.length}`;
  });

  await run(
    'juft sotuvi (ochiq qadoqda 37 qolmagan): PACK_OPEN_REQUIRED → allowPackOpening',
    async () => {
      const body = {
        saleKind: 'RETAIL',
        locationId: s.store.id,
        customerId: null,
        currency: 'UZS',
        lines: [{ productId: s.product.id, mode: 'UNIT', size: '37', quantity: 1 }],
        payments: [{ method: 'CARD', currency: 'UZS', amount: '120000.00' }],
      };
      const pv = await bff('POST', 'sales/preview', { body });
      const need = pv.packOpenings.find((o) => o.requiresConfirmation);
      expect(need, 'juft sotuvida qadoq ochish tasdig‘i kutilgan edi');
      try {
        await doc('sales', body);
        throw new Error('409 kutilgan edi');
      } catch (e) {
        expect(e.data?.code === 'PACK_OPEN_REQUIRED', `kod ${e.data?.code}`);
      }
      const sale = await doc('sales', { ...body, allowPackOpening: true });
      s.retail = sale;
      return `${sale.number}, jami ${sale.total}`;
    },
  );

  await run('mijoz kartochkasi va lenta', async () => {
    const card = await bff('GET', `customers/${s.customer.id}`);
    const uzs = card.balances.find((b) => b.currency === 'UZS');
    expect(uzs && uzs.debt === s.sale.debt, `qarz ${uzs?.debt} ≠ ${s.sale.debt}`);
    const tl = await bff('GET', `customers/${s.customer.id}/timeline`);
    expect(
      tl.items.some((i) => i.documentId === s.sale.id),
      'savdo lentada yo‘q',
    );
    s.debtBefore = uzs.debt;
    return `qarz ${uzs.debt} UZS, lenta ${tl.items.length} ta`;
  });

  await run('mijoz to‘lovi USD bilan UZS qarzga', async () => {
    const d = await doc('customer-payments', {
      customerId: s.customer.id,
      currency: 'UZS',
      payments: [{ method: 'CASH', currency: 'USD', amount: '10.00' }],
    });
    s.payment = d;
    const card = await bff('GET', `customers/${s.customer.id}`);
    const uzs = card.balances.find((b) => b.currency === 'UZS');
    const expected = (Number(s.debtBefore) - 10 * Number(d.rate ?? s.rate.rate)).toFixed(2);
    expect(uzs.debt === expected, `qarz ${uzs.debt}, kutilgan ${expected}`);
    return `${d.number}, kurs ${d.rate}; qarz ${s.debtBefore} → ${uzs.debt}`;
  });

  await run('qaytarish (yarim qadoqdan 1 juft)', async () => {
    const line = s.sale.lines.find((l) => l.mode === 'HALF_PACK' && l.size === '37');
    expect(line, 'yarim qadoq qatori topilmadi');
    const d = await doc('sale-returns', {
      saleId: s.sale.id,
      lines: [{ sourceLineId: line.id, quantity: 1 }],
    });
    expect(d.type === 'SALE_RETURN' && d.status === 'POSTED', `${d.type} ${d.status}`);
    s.ret = d;
    try {
      await doc('sale-returns', {
        saleId: s.sale.id,
        lines: [{ sourceLineId: line.id, quantity: 5 }],
      });
      throw new Error('RETURN_EXCEEDS_SALE kutilgan edi');
    } catch (e) {
      expect(e.data?.code === 'RETURN_EXCEEDS_SALE', `kod ${e.data?.code}`);
    }
    return `${d.number}, jami ${d.total}`;
  });

  await run('savdolar ro‘yxati (filtrlar)', async () => {
    const page = await bff(
      'GET',
      `sales?customerId=${s.customer.id}&locationId=${s.store.id}&saleKind=WHOLESALE&status=POSTED`,
    );
    expect(
      page.items.length === 1 && page.items[0].id === s.sale.id,
      `topildi ${page.items.length}`,
    );
    expect(page.items[0].customerName, 'customerName yo‘q');
  });

  await run('hisobot: sales (groupBy=day, UZS)', async () => {
    const r = await bff('GET', 'reports/sales?currency=UZS&groupBy=day');
    expect(
      r.name === 'sales' && r.currency === 'UZS' && r.groupBy === 'day',
      JSON.stringify(r).slice(0, 120),
    );
    expect(r.rows.length >= 1, 'qator yo‘q');
    return `${r.columns.length} ustun, ${r.rows.length} qator`;
  });

  await run('bosh sahifa (dashboard)', async () => {
    const d = await bff('GET', 'dashboard');
    const uzs = d.salesToday.find((x) => x.currency === 'UZS');
    expect(uzs && uzs.count >= 2, `salesToday ${JSON.stringify(d.salesToday)}`);
    return `bugun ${uzs.total} UZS (${uzs.count} savdo), kassa ${d.cashBalances.length} qator`;
  });

  await run('eslatmalar soni', async () => {
    const c = await bff('GET', 'notifications/unread-count');
    expect(typeof c.count === 'number', JSON.stringify(c));
    return `${c.count}`;
  });

  await run('chek PDF (80 / 58 / A4, kirill)', async () => {
    const sizes = [];
    for (const [id, format, locale] of [
      [s.sale.id, '80', 'UZ_LATN'],
      [s.sale.id, '58', 'UZ_CYRL'],
      [s.sale.id, 'a4', 'UZ_LATN'],
      [s.payment.id, '80', 'UZ_LATN'],
      [s.ret.id, '80', 'UZ_LATN'],
    ]) {
      const res = await call(
        'GET',
        `/api/bff/documents/${id}/receipt?format=${format}&locale=${locale}`,
        {
          raw: true,
        },
      );
      expect(res.status === 200, `${format}: status ${res.status}`);
      expect(
        res.headers.get('content-type')?.includes('application/pdf'),
        res.headers.get('content-type'),
      );
      const buf = Buffer.from(await res.arrayBuffer());
      expect(buf.subarray(0, 4).toString() === '%PDF', 'PDF emas');
      sizes.push(`${format}:${buf.length}`);
    }
    const bad = await call('GET', `/api/bff/documents/${s.purchase.id}/receipt`, { raw: true });
    expect(bad.status === 400, `kirim cheki ${bad.status} (400 kutilgan)`);
    return sizes.join(', ');
  });

  await run('logotip: imzolangan havola BFF orqali (cookie siz)', async () => {
    const form = new FormData();
    form.set('file', new Blob([PNG], { type: 'image/png' }), 'logo.png');
    const company = await bff('PUT', 'company/logo', { form });
    expect(company.logoUrl, 'logoUrl yo‘q');
    const url = company.logoUrl.startsWith('/api/v1/')
      ? `/api/bff/${company.logoUrl.slice('/api/v1/'.length)}`
      : company.logoUrl;
    expect(url.startsWith('/api/bff/'), `mutlaq havola: ${company.logoUrl}`);
    const res = await call('GET', url, { raw: true, cookies: false });
    expect(res.status === 200, `status ${res.status}`);
    return res.headers.get('content-type');
  });

  await run('import: shablonlar va ro‘yxat', async () => {
    const x = await call('GET', '/api/bff/imports/template?format=xlsx', { raw: true });
    expect(x.status === 200, `xlsx ${x.status}`);
    const c = await call('GET', '/api/bff/imports/template?format=csv&section=customers', {
      raw: true,
    });
    expect(c.status === 200, `csv ${c.status}`);
    const list = await bff('GET', 'imports');
    return `${x.headers.get('content-disposition')}; ${list.items.length} import`;
  });

  await run('logout va sessiya tugagani', async () => {
    const res = await call('POST', '/api/auth/logout', { raw: true });
    expect(res.status === 204, `status ${res.status}`);
    expect(!jar.has('ms_at') && !jar.has('ms_rt'), `cookie qoldi: ${[...jar.keys()]}`);
    const me = await call('GET', '/api/bff/me', { raw: true });
    expect(me.status === 401, `me → ${me.status}`);
  });
}

main()
  .catch((e) => fail('kutilmagan xato', e))
  .finally(() => {
    const failed = results.filter((r) => !r.ok).length;
    console.log(`\n${results.length - failed}/${results.length} qadam o'tdi`);
    process.exitCode = failed ? 1 : 0;
  });
