// Lotin xabarlar faylidan kirill faylini generatsiya qiladi (FR-TIZ-08).
// Ishga tushirish: npm run i18n:cyrl -w apps/web  (Node 22.18+ — .ts fayllarni to'g'ridan-to'g'ri yuklaydi)
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildCyrillicMessages } from '../../../packages/shared/src/i18n/translit.ts';

const dir = fileURLToPath(new URL('../src/messages/', import.meta.url));
const latn = JSON.parse(readFileSync(`${dir}uz-Latn.json`, 'utf8'));
const cyrl = buildCyrillicMessages(latn);
writeFileSync(`${dir}uz-Cyrl.json`, `${JSON.stringify(cyrl, null, 2)}\n`);
console.log('uz-Cyrl.json yangilandi');
