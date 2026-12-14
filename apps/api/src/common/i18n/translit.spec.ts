import { Locale } from '@prisma/client';
import { latinToCyrillic, localize } from './translit';

describe('latinToCyrillic (FR-TIZ-08)', () => {
  it.each([
    ["O'lcham", 'Ўлчам'],
    ["Yo'l haqi", 'Йўл ҳақи'],
    ['Sof savdo', 'Соф савдо'],
    ['Chegirma', 'Чегирма'],
    ["Boshlang'ich qoldiq", 'Бошланғич қолдиқ'],
    ['Jami', 'Жами'],
    ['Qarz', 'Қарз'],
  ])('%s → %s', (latin, cyr) => {
    expect(latinToCyrillic(latin)).toBe(cyr);
  });

  it('keeps placeholders, acronyms and brand names', () => {
    expect(latinToCyrillic('{name} USD Click/Payme')).toBe('{name} USD Click/Payme');
  });

  it('localize only converts for the Cyrillic locale', () => {
    expect(localize('Savdo', Locale.UZ_LATN)).toBe('Savdo');
    expect(localize('Savdo', Locale.UZ_CYRL)).toBe('Савдо');
  });
});
