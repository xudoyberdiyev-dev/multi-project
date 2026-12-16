/**
 * Tasodifiy baytlar. Hermes/Expo'da `crypto.getRandomValues` bo'lsa — u, bo'lmasa `Math.random`
 * (faqat PIN tuzi uchun; tuz maxfiy emas, faqat har qurilmada noyob bo'lishi kerak).
 */
export function randomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (c && typeof c.getRandomValues === 'function') {
    c.getRandomValues(out);
    return out;
  }
  for (let i = 0; i < length; i++) out[i] = Math.floor(Math.random() * 256);
  return out;
}
