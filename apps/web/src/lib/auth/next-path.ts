/** Ochiq yo'naltirishdan himoya: `?next=` faqat ichki yo'l bo'lishi mumkin. */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return '/';
  return next;
}
