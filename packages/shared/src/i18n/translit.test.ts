import { buildCyrillicMessages, latinToCyrillic, transliterateMessages } from './translit';

describe('latinToCyrillic', () => {
  it.each([
    ['Bosh sahifa', 'Бош саҳифа'],
    ["To'lov", 'Тўлов'],
    ["Qo'shish", 'Қўшиш'],
    ["G'alaba", 'Ғалаба'],
    ['Yetkazib beruvchilar', 'Етказиб берувчилар'],
    ['Yangi savdo', 'Янги савдо'],
    ["Ma'lumot", 'Маълумот'],
    ["yo'q", 'йўқ'],
    ['Ekran', 'Экран'],
    ['Choy', 'Чой'],
    ['Yolg‘iz', 'Ёлғиз'],
    ['Konfiguratsiya', 'Конфигурация'],
    ['Hisobotlar', 'Ҳисоботлар'],
    ['Mijozlar', 'Мижозлар'],
    ['poeziya', 'поэзия'],
  ])('%s → %s', (latin, cyr) => {
    expect(latinToCyrillic(latin)).toBe(cyr);
  });

  it('keeps placeholders, abbreviations and brand names', () => {
    expect(latinToCyrillic('{count} ta SMS yuborildi')).toBe('{count} та SMS юборилди');
    expect(latinToCyrillic('Click/Payme orqali')).toBe('Click/Payme орқали');
    expect(latinToCyrillic('Kurs: {rate} UZS')).toBe('Курс: {rate} UZS');
  });

  it('keeps upper case', () => {
    expect(latinToCyrillic('SHAHAR')).toBe('SHAHAR'); // qisqartma deb qaraladi
    expect(latinToCyrillic('Shahar')).toBe('Шаҳар');
    expect(latinToCyrillic("O'zbek")).toBe('Ўзбек');
  });

  it('transliterates a message tree but keeps locale names and the app name', () => {
    const latn = {
      app: { name: 'Multishop', title: 'Bosh sahifa' },
      enums: { locale: { UZ_LATN: "O'zbekcha (lotin)" } },
      nested: { deep: { text: "To'lov {amount}" } },
    };
    const cyrl = buildCyrillicMessages(latn);
    expect(cyrl).toEqual({
      app: { name: 'Multishop', title: 'Бош саҳифа' },
      enums: { locale: { UZ_LATN: "O'zbekcha (lotin)" } },
      nested: { deep: { text: 'Тўлов {amount}' } },
    });
    expect(transliterateMessages({ a: 'Mijoz' })).toEqual({ a: 'Мижоз' });
  });
});
