import type { BarcodeLookup, Product } from '../api-types';
import { validateBarcode } from '../barcode';
import { itemFromBarcode, type CartItem } from './cart';

/**
 * Skaner natijasi (web: USB skaner kodni yozib Enter bosadi; mobil: kamera):
 *  - `item` — savatga darhol qo'shiladi (1 qadoq / 1 juft / 1 dona);
 *  - `product` — tovar topildi, lekin usulni tanlash kerak (o'lcham noma'lum, sotuvdan olingan);
 *  - `notFound` — kod to'g'ri, lekin tovarda yo'q;
 *  - `notBarcode` — shtrix-kod emas, oddiy matnli qidiruv davom etadi.
 */
export type ScanResult =
  | { kind: 'item'; item: CartItem; lookup: BarcodeLookup }
  | { kind: 'product'; product: Product; lookup: BarcodeLookup }
  | { kind: 'notFound'; code: string }
  | { kind: 'notBarcode' };

/** `lookup` — `GET /products/barcode/{code}`, 404 da null qaytaradi (boshqa xatolar tashlanadi). */
export async function resolveBarcodeScan(
  raw: string,
  lookup: (code: string) => Promise<BarcodeLookup | null>,
  key: string,
): Promise<ScanResult> {
  const check = validateBarcode(raw);
  if (!check.ok) return { kind: 'notBarcode' };
  const found = await lookup(check.code);
  if (!found) return { kind: 'notFound', code: check.code };
  const item = itemFromBarcode(found, key);
  return item
    ? { kind: 'item', item, lookup: found }
    : { kind: 'product', product: found.product, lookup: found };
}
