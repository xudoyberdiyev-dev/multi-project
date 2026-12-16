import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { palette, theme } from '@multishop/shared/theme';
import { documentStatusTone, importStatusTone, smsStatusTone } from './status-tone';

const SRC = join(__dirname, '..');
const css = readFileSync(join(SRC, 'app/globals.css'), 'utf8');

/** camelCase kalit → CSS o'zgaruvchisi: primarySoft → --primary-soft, text2 → --text-2. */
const cssVarName = (key: string) =>
  `--${key
    .replace(/([A-Z])/g, '-$1')
    .replace(/(\d+)/g, '-$1')
    .toLowerCase()}`;

function cssVar(name: string): string | undefined {
  const m = css.match(new RegExp(`${name}:\\s*([^;]+);`));
  return m?.[1]?.trim();
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return sourceFiles(p);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [p] : [];
  });
}

describe('rang tokenlari (globals.css ↔ @multishop/shared/theme)', () => {
  it.each(Object.entries(palette))('%s CSS da ham bir xil', (key, hex) => {
    expect(cssVar(cssVarName(key))?.toLowerCase()).toBe(hex.toLowerCase());
  });

  it('radius bir xil', () => {
    expect(cssVar('--radius')).toBe(`${theme.radius}px`);
  });

  it("sahifalarda Tailwind palitrasidagi to'g'ridan-to'g'ri ranglar qolmagan", () => {
    const raw =
      /\b(?:bg|text|border|ring|divide|outline|fill|stroke|from|to|via)-(?:t-|b-|l-|r-)?(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/;
    const offenders = sourceFiles(SRC).filter((f) => raw.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
});

describe('holat → ohang', () => {
  it('hujjat', () => {
    expect(documentStatusTone('POSTED')).toBe('success');
    expect(documentStatusTone('CANCELLED')).toBe('danger');
  });
  it('import', () => {
    expect(importStatusTone('APPLIED')).toBe('success');
    expect(importStatusTone('FAILED')).toBe('danger');
    expect(importStatusTone('VALIDATED')).toBe('primary');
    expect(importStatusTone('ROLLED_BACK')).toBe('neutral');
  });
  it('SMS', () => {
    expect(smsStatusTone('SENT')).toBe('success');
    expect(smsStatusTone('FAILED')).toBe('danger');
    expect(smsStatusTone('QUEUED')).toBe('warning');
  });
});
