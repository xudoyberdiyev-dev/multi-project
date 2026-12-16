/// <reference types="node" />
// Faqat shu test manba fayllarni o'qiydi (Node fs); ilova kodi Node tiplarini ko'rmaydi.
import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import { DICTS, makeT } from '.';

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'test' ? [] : sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

const SRC = join(__dirname, '..');
const code = sources(SRC).map((p) => readFileSync(p, 'utf8'));
const latn = DICTS.UZ_LATN;
const cyrl = DICTS.UZ_CYRL;

describe('i18n', () => {
  it("has every literal t('…') key used in the app", () => {
    const missing = new Set<string>();
    for (const text of code) {
      for (const m of text.matchAll(/\bt\(\s*'([a-zA-Z][\w.-]*)'/g)) {
        if (!(m[1]! in latn)) missing.add(m[1]!);
      }
    }
    expect([...missing]).toEqual([]);
  });

  it('has keys for every dynamic prefix used with template literals', () => {
    const prefixes = new Set<string>();
    for (const text of code) {
      for (const m of text.matchAll(/\bt\(\s*`([a-zA-Z][\w.-]*\.)\$\{/g)) prefixes.add(m[1]!);
    }
    expect(prefixes.size).toBeGreaterThan(0);
    for (const prefix of prefixes) {
      expect(Object.keys(latn).some((k) => k.startsWith(prefix))).toBe(true);
    }
    for (const name of ['sales', 'cash', 'debtors', 'top-customers', 'stock']) {
      expect(latn[`reports.names.${name}`]).toBeTruthy();
    }
  });

  it('builds the Cyrillic dictionary with exactly the same keys', () => {
    expect(Object.keys(cyrl).sort()).toEqual(Object.keys(latn).sort());
  });

  it('transliterates texts but keeps placeholders and brand names', () => {
    const t = makeT('UZ_CYRL');
    expect(t('nav.customers')).toBe('Мижозлар');
    expect(t('lock.wrong', { remaining: 3 })).toBe('PIN нотўғри. Қолган уринишлар: 3'); // qisqartmalar (PIN) o'zgarmaydi;
    expect(t('app.name')).toBe(makeT('UZ_LATN')('app.name'));
    expect(t('enums.locale.UZ_LATN')).toBe(makeT('UZ_LATN')('enums.locale.UZ_LATN'));
  });

  it('falls back to the key for unknown messages', () => {
    expect(makeT('UZ_LATN')('no.such.key')).toBe('no.such.key');
  });
});
