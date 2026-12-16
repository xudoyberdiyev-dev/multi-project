import { NAV, filterNav, homeFor, requiredPermission } from './nav';

const keys = (perms: string[]) =>
  filterNav(NAV, perms).map((s) => `${s.key}:${s.items.map((i) => i.key).join(',')}`);

describe('permission-based menu', () => {
  it('shows only items the user has permissions for', () => {
    expect(keys(['sale.create', 'stock.view'])).toEqual([
      'sales:newSale',
      'warehouse:stock',
      'settings:profile',
    ]);
  });

  it('hides whole sections without visible items, keeps profile for everyone', () => {
    expect(keys([])).toEqual(['settings:profile']);
  });

  it('owner with all permissions sees every web section including Import and Audit', () => {
    const all = NAV.flatMap((s) => s.items.map((i) => i.permission)).filter(
      (p): p is string => p !== null,
    );
    const sections = filterNav(NAV, all).map((s) => s.key);
    expect(sections).toEqual([
      'dashboard',
      'sales',
      'warehouse',
      'customers',
      'suppliers',
      'catalog',
      'reports',
      'import',
      'audit',
      'settings',
    ]);
  });

  it('resolves the permission of detail routes', () => {
    expect(requiredPermission('/sales/new')).toBe('sale.create');
    expect(requiredPermission('/sales/abc')).toBe('sale.view');
    expect(requiredPermission('/sales/abc/return')).toBe('return.create');
    expect(requiredPermission('/catalog/products/new')).toBe('catalog.manage');
    expect(requiredPermission('/catalog/products/123')).toBe('catalog.view');
    expect(requiredPermission('/customers/abc/edit')).toBe('customer.manage');
    expect(requiredPermission('/suppliers/abc/return')).toBe('purchase.return');
    expect(requiredPermission('/warehouse/purchase')).toBe('purchase.create');
    expect(requiredPermission('/settings/profile')).toBeNull();
    expect(requiredPermission('/unknown')).toBeUndefined();
  });

  it('chooses a home page the user can open', () => {
    expect(homeFor(['dashboard.view'])).toBe('/');
    expect(homeFor(['customer.view'])).toBe('/customers');
  });
});
