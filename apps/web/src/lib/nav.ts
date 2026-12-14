/**
 * Chap menyu (05-ekranlar.md "Navigatsiya"): bo'limlar mobil bilan bir xil, web'da Import va Audit
 * qo'shiladi. Band foydalanuvchida kerakli ruxsat bo'lmasa ko'rinmaydi; bo'sh bo'lim ham yashiriladi.
 */

export type Permission = string;

export interface NavItem {
  key: string;
  href: string;
  /** null — kirgan har kim. */
  permission: Permission | null;
  /** Ekran kodi (05-ekranlar.md). */
  screen: string;
}

export interface NavSection {
  key: string;
  icon: string;
  items: NavItem[];
}

export const NAV: NavSection[] = [
  {
    key: 'dashboard',
    icon: '⌂',
    items: [
      { key: 'dashboard', href: '/', permission: 'dashboard.view', screen: 'S-10' },
      {
        key: 'notifications',
        href: '/notifications',
        permission: 'notification.view',
        screen: 'S-11',
      },
    ],
  },
  {
    key: 'sales',
    icon: '₴',
    items: [
      { key: 'newSale', href: '/sales/new', permission: 'sale.create', screen: 'S-21' },
      { key: 'sales', href: '/sales', permission: 'sale.view', screen: 'S-20' },
    ],
  },
  {
    key: 'warehouse',
    icon: '▦',
    items: [
      { key: 'stock', href: '/stock', permission: 'stock.view', screen: 'S-30' },
      {
        key: 'purchase',
        href: '/warehouse/purchase',
        permission: 'purchase.create',
        screen: 'S-32',
      },
      {
        key: 'transfer',
        href: '/warehouse/transfer',
        permission: 'transfer.create',
        screen: 'S-33',
      },
      { key: 'packOpen', href: '/warehouse/pack-open', permission: 'pack.open', screen: 'S-34' },
      {
        key: 'writeOff',
        href: '/warehouse/write-off',
        permission: 'writeoff.create',
        screen: 'S-35',
      },
      { key: 'expense', href: '/warehouse/expense', permission: 'expense.create', screen: 'S-55' },
      { key: 'documents', href: '/documents', permission: 'document.view', screen: 'S-37' },
      {
        key: 'locations',
        href: '/warehouse/locations',
        permission: 'settings.manage',
        screen: 'S-36',
      },
    ],
  },
  {
    key: 'customers',
    icon: '☺',
    items: [{ key: 'customers', href: '/customers', permission: 'customer.view', screen: 'S-40' }],
  },
  {
    key: 'suppliers',
    icon: '⇄',
    items: [{ key: 'suppliers', href: '/suppliers', permission: 'supplier.view', screen: 'S-50' }],
  },
  {
    key: 'catalog',
    icon: '☰',
    items: [
      { key: 'products', href: '/catalog/products', permission: 'catalog.view', screen: 'S-60' },
      {
        key: 'categories',
        href: '/catalog/categories',
        permission: 'catalog.manage',
        screen: 'S-62',
      },
      { key: 'brands', href: '/catalog/brands', permission: 'catalog.manage', screen: 'S-63' },
      {
        key: 'packConfigs',
        href: '/catalog/pack-configs',
        permission: 'catalog.manage',
        screen: 'S-64',
      },
    ],
  },
  {
    key: 'reports',
    icon: '◔',
    items: [{ key: 'reports', href: '/reports', permission: 'report.view', screen: 'S-70' }],
  },
  {
    key: 'import',
    icon: '⇪',
    items: [{ key: 'import', href: '/import', permission: 'import.run', screen: 'S-90' }],
  },
  {
    key: 'audit',
    icon: '☷',
    items: [{ key: 'audit', href: '/audit', permission: 'audit.view', screen: 'S-91' }],
  },
  {
    key: 'settings',
    icon: '⚙',
    items: [
      { key: 'company', href: '/settings/company', permission: 'settings.manage', screen: 'S-80' },
      { key: 'smsTemplate', href: '/settings/sms', permission: 'settings.manage', screen: 'S-82' },
      { key: 'profile', href: '/settings/profile', permission: null, screen: 'S-83' },
    ],
  },
];

export function can(
  permissions: ReadonlySet<Permission> | readonly Permission[],
  p: Permission | null,
): boolean {
  if (p === null) return true;
  return Array.isArray(permissions)
    ? permissions.includes(p)
    : (permissions as ReadonlySet<Permission>).has(p);
}

/** Ruxsat bo'yicha menyu: ruxsatsiz bandlar va bo'sh bo'limlar olib tashlanadi. */
export function filterNav(
  sections: NavSection[],
  permissions: readonly Permission[],
): NavSection[] {
  const set = new Set(permissions);
  return sections
    .map((s) => ({ ...s, items: s.items.filter((i) => can(set, i.permission)) }))
    .filter((s) => s.items.length > 0);
}

/** Menyudan tashqari sahifalar (tafsilot, yaratish) — asosiy ruxsati (05-ekranlar.md). */
const ROUTE_RULES: Array<[RegExp, Permission | null]> = [
  [/^\/sales\/new$/, 'sale.create'],
  [/^\/sales\/[^/]+\/(return|exchange)$/, 'return.create'],
  [/^\/sales(\/|$)/, 'sale.view'],
  [/^\/stock(\/|$)/, 'stock.view'],
  [/^\/documents(\/|$)/, 'document.view'],
  [/^\/customers\/new$/, 'customer.manage'],
  [/^\/customers\/[^/]+\/edit$/, 'customer.manage'],
  [/^\/customers(\/|$)/, 'customer.view'],
  [/^\/suppliers\/new$/, 'supplier.manage'],
  [/^\/suppliers\/[^/]+\/edit$/, 'supplier.manage'],
  [/^\/suppliers\/[^/]+\/return$/, 'purchase.return'],
  [/^\/suppliers(\/|$)/, 'supplier.view'],
  [/^\/catalog\/products\/new$/, 'catalog.manage'],
  [/^\/catalog\/products(\/|$)/, 'catalog.view'],
];

/** Sahifani ochish uchun kerakli ruxsat (undefined — qoida yo'q, ochiq). */
export function requiredPermission(pathname: string): Permission | null | undefined {
  for (const section of NAV) {
    for (const item of section.items) {
      if (item.href === pathname) return item.permission;
    }
  }
  for (const [re, p] of ROUTE_RULES) if (re.test(pathname)) return p;
  return undefined;
}

/** Ruxsatga qarab birinchi ochiladigan sahifa (bosh sahifa ruxsati bo'lmasa). */
export function homeFor(permissions: readonly Permission[]): string {
  return filterNav(NAV, permissions)[0]?.items[0]?.href ?? '/settings/profile';
}
