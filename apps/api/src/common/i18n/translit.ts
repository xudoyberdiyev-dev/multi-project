import { Locale } from '@prisma/client';

/**
 * O'zbek lotin → kirill transliteratsiyasi (FR-TIZ-08). Veb paneldagi qoidalar bilan bir xil:
 * o' → ў, g' → ғ, sh → ш, ch → ч, yo/yu/ya/ye → ё/ю/я/е, so'z boshida e → э, "tsiya" → "ция",
 * so'z ichidagi tutuq belgisi → ъ. `{o'zgaruvchi}` lar, KATTA HARFLI qisqartmalar (SMS, PDF, USD)
 * va `KEEP` dagi nomlar o'zgarmaydi.
 *
 * Server faqat o'zi yaratadigan matnlarni (hisobot ustun nomlari, chek yorliqlari) o'giradi;
 * foydalanuvchi kiritgan ma'lumotlar (tovar nomi, mijoz ismi) o'zgarmaydi.
 */

const APOSTROPHES = new Set(["'", '‘', '’', 'ʻ', 'ʼ', '`']);

const SINGLE: Record<string, string> = {
  a: 'а',
  b: 'б',
  c: 'с',
  d: 'д',
  e: 'е',
  f: 'ф',
  g: 'г',
  h: 'ҳ',
  i: 'и',
  j: 'ж',
  k: 'к',
  l: 'л',
  m: 'м',
  n: 'н',
  o: 'о',
  p: 'п',
  q: 'қ',
  r: 'р',
  s: 'с',
  t: 'т',
  u: 'у',
  v: 'в',
  w: 'в',
  x: 'х',
  y: 'й',
  z: 'з',
};

const VOWELS = new Set(['a', 'e', 'i', 'o', 'u']);
const IOTATED: Record<string, string> = { o: 'ё', u: 'ю', a: 'я', e: 'е' };

/** Tarjima qilinmaydigan nomlar. */
export const KEEP = ['Click', 'Payme', 'Excel', 'Telegram', 'Multishop', 'Eskiz'];

const isLetter = (ch: string | undefined): boolean => !!ch && /\p{L}/u.test(ch);
const isUpper = (ch: string): boolean => ch !== ch.toLowerCase() && ch === ch.toUpperCase();

function applyCase(source: string, target: string): string {
  if (!source || !isUpper(source[0])) return target;
  const allUpper = source.length > 1 && [...source].every((c) => !isLetter(c) || isUpper(c));
  return allUpper ? target.toUpperCase() : target[0].toUpperCase() + target.slice(1);
}

function transliterateWord(word: string): string {
  if (KEEP.includes(word)) return word;
  if (word.length >= 2 && [...word].every((c) => !isLetter(c) || isUpper(c))) return word;

  let out = '';
  let i = 0;
  const lower = word.toLowerCase();
  while (i < word.length) {
    const ch = lower[i];
    const next = lower[i + 1] as string | undefined;
    const prev = i > 0 ? lower[i - 1] : undefined;
    const atStart = !isLetter(prev);

    if ((ch === 'o' || ch === 'g') && next !== undefined && APOSTROPHES.has(next)) {
      out += applyCase(word.slice(i, i + 1), ch === 'o' ? 'ў' : 'ғ');
      i += 2;
      continue;
    }
    if (lower.startsWith('tsiya', i) && !atStart) {
      out += applyCase(word.slice(i, i + 5), 'ция');
      i += 5;
      continue;
    }
    if ((ch === 's' || ch === 'c') && next === 'h') {
      out += applyCase(word.slice(i, i + 2), ch === 's' ? 'ш' : 'ч');
      i += 2;
      continue;
    }
    if (ch === 'y' && next !== undefined) {
      const after = lower[i + 2] as string | undefined;
      const target = IOTATED[next];
      if (target && !(next === 'o' && after !== undefined && APOSTROPHES.has(after))) {
        out += applyCase(word.slice(i, i + 2), target);
        i += 2;
        continue;
      }
    }
    if (ch === 'e' && (atStart || (prev !== undefined && VOWELS.has(prev)))) {
      out += applyCase(word.slice(i, i + 1), 'э');
      i += 1;
      continue;
    }
    if (APOSTROPHES.has(ch)) {
      out += isLetter(prev) && isLetter(lower[i + 1]) ? 'ъ' : word[i];
      i += 1;
      continue;
    }
    const mapped = SINGLE[ch];
    out += mapped ? applyCase(word[i], mapped) : word[i];
    i += 1;
  }
  return out;
}

/** Matnni transliteratsiya qiladi; `{...}` ichidagi o'zgaruvchilar saqlanadi. */
export function latinToCyrillic(text: string): string {
  let out = '';
  let i = 0;
  while (i < text.length) {
    if (text[i] === '{') {
      const end = text.indexOf('}', i);
      if (end !== -1) {
        out += text.slice(i, end + 1);
        i = end + 1;
        continue;
      }
    }
    if (isLetter(text[i])) {
      let j = i;
      while (
        j < text.length &&
        (isLetter(text[j]) || (APOSTROPHES.has(text[j]) && isLetter(text[j + 1]) && j > i))
      ) {
        j++;
      }
      out += transliterateWord(text.slice(i, j));
      i = j;
      continue;
    }
    out += text[i];
    i++;
  }
  return out;
}

/** Server matnini foydalanuvchi yozuviga moslaydi (lotin — o'zgarmaydi). */
export function localize(text: string, locale: Locale): string {
  return locale === Locale.UZ_CYRL ? latinToCyrillic(text) : text;
}
