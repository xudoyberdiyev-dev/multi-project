/**
 * Ruxsatlar ro'yxati (31 ta, docs/sprint-1.md, ADR-014).
 * Backend rol nomini emas, shu kodlarni tekshiradi. Seed va testlar ham shu ro'yxatdan foydalanadi.
 */
export const PERMISSIONS = [
  { code: 'dashboard.view', groupName: 'Bosh sahifa', description: "Bosh sahifani ko'rish" },
  {
    code: 'cost.view',
    groupName: 'Tannarx va foyda',
    description: "Tannarx, partiya narxi va foydani ko'rish",
  },
  {
    code: 'catalog.view',
    groupName: 'Katalog',
    description: "Modellar va konfiguratsiyalarni ko'rish",
  },
  {
    code: 'catalog.manage',
    groupName: 'Katalog',
    description: 'Kategoriya, belgi, brend, konfiguratsiya, model yaratish va tahrirlash',
  },
  { code: 'price.manage', groupName: 'Narxlar', description: "Sotuv narxlarini o'zgartirish" },
  { code: 'stock.view', groupName: 'Ombor', description: "Qoldiqni ko'rish" },
  { code: 'purchase.create', groupName: 'Ombor', description: 'Kirim kiritish' },
  { code: 'purchase.return', groupName: 'Ombor', description: 'Yetkazib beruvchiga qaytarish' },
  { code: 'transfer.create', groupName: 'Ombor', description: "Ko'chirish" },
  { code: 'pack.open', groupName: 'Ombor', description: 'Qadoqni ochish' },
  { code: 'writeoff.create', groupName: 'Ombor', description: "Brak va yo'qotish" },
  { code: 'expense.create', groupName: 'Ombor', description: 'Tovarga oid xarajat kiritish' },
  {
    code: 'sale.view',
    groupName: 'Savdo',
    description: "Savdolarni ko'rish, chekni qayta chiqarish",
  },
  { code: 'sale.create', groupName: 'Savdo', description: 'Savdo kiritish' },
  { code: 'discount.give', groupName: 'Savdo', description: 'Chegirma berish' },
  { code: 'return.create', groupName: 'Savdo', description: 'Qaytarish va almashtirish' },
  { code: 'document.view', groupName: 'Hujjatlar', description: "Hujjatlar jurnalini ko'rish" },
  {
    code: 'document.cancel',
    groupName: 'Hujjatlar',
    description: 'Hujjatni bekor qilish (teskari hujjat)',
  },
  { code: 'customer.view', groupName: 'Mijozlar', description: "Mijozlar va qarzlarni ko'rish" },
  { code: 'customer.manage', groupName: 'Mijozlar', description: "Mijoz qo'shish va tahrirlash" },
  { code: 'payment.receive', groupName: 'Mijozlar', description: "Mijozdan to'lov qabul qilish" },
  { code: 'debt.adjust', groupName: 'Mijozlar', description: 'Qarz tuzatish hujjati' },
  { code: 'sms.send', groupName: 'Mijozlar', description: 'Mijozga SMS yuborish' },
  {
    code: 'supplier.view',
    groupName: 'Yetkazib beruvchilar',
    description: "Ro'yxat va qarzimizni ko'rish",
  },
  {
    code: 'supplier.manage',
    groupName: 'Yetkazib beruvchilar',
    description: "Qo'shish va tahrirlash",
  },
  {
    code: 'supplier.pay',
    groupName: 'Yetkazib beruvchilar',
    description: "Yetkazib beruvchiga to'lov",
  },
  { code: 'report.view', groupName: 'Hisobotlar', description: "Hisobotlarni ko'rish" },
  { code: 'notification.view', groupName: 'Xabarnomalar', description: "Eslatmalarni ko'rish" },
  {
    code: 'settings.manage',
    groupName: 'Sozlamalar',
    description: 'Kompaniya, joylar, chek, SMS shabloni',
  },
  { code: 'import.run', groupName: 'Sozlamalar', description: "Boshlang'ich qoldiq importi" },
  { code: 'audit.view', groupName: 'Sozlamalar', description: "Audit jurnalini ko'rish" },
] as const;

export type PermissionCode = (typeof PERMISSIONS)[number]['code'];

export const ALL_PERMISSION_CODES: PermissionCode[] = PERMISSIONS.map((p) => p.code);

/** Tizim roli — MVP'da hamma ruxsatga ega (ADR-014). */
export const OWNER_ROLE_NAME = 'Egasi';
