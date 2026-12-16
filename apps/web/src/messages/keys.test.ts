import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DOCUMENT_TYPES, PAYMENT_METHODS, REPORT_NAMES } from '@/lib/api/types';
import { flatten } from '@/lib/i18n/translate';
import { NAV } from '@/lib/nav';
import cyrl from './uz-Cyrl.json';
import latn from './uz-Latn.json';

const SRC = join(__dirname, '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return sourceFiles(p);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [p] : [];
  });
}

describe('xabar fayllari', () => {
  const keys = new Set(Object.keys(flatten(latn)));

  it("koddagi har bir t('...') kaliti uz-Latn.json da bor", () => {
    const missing: string[] = [];
    for (const file of sourceFiles(SRC)) {
      const text = readFileSync(file, 'utf8');
      for (const m of text.matchAll(/\bt\(\s*'([a-zA-Z0-9_.-]+)'/g)) {
        if (!keys.has(m[1]!)) missing.push(`${m[1]} (${file.slice(SRC.length)})`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('kirill fayli lotin bilan bir xil kalitlarga ega', () => {
    expect(Object.keys(flatten(cyrl)).sort()).toEqual([...keys].sort());
  });

  it("menyu, hujjat turlari, to'lov usullari va hisobot nomlari tarjima qilingan", () => {
    const needed = [
      ...NAV.map((s) => `nav.sections.${s.key}`),
      ...NAV.flatMap((s) => s.items.map((i) => `nav.items.${i.key}`)),
      ...DOCUMENT_TYPES.map((d) => `enums.documentType.${d}`),
      ...PAYMENT_METHODS.map((p) => `enums.paymentMethod.${p}`),
      ...REPORT_NAMES.map((r) => `reports.names.${r}`),
    ];
    expect(needed.filter((k) => !keys.has(k))).toEqual([]);
  });
});
