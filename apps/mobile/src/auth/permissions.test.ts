import { visibleTabs } from '../navigation/tabs';
import { normalizePhone, PHONE_PATTERN } from './phone';
import { can, canAny } from './permissions';

const me = { permissions: ['sale.view', 'customer.view'] };

describe('permissions', () => {
  it('checks single and any-of permissions from /me', () => {
    expect(can(me, 'sale.view')).toBe(true);
    expect(can(me, 'cost.view')).toBe(false);
    expect(can(null, 'sale.view')).toBe(false);
    expect(canAny(me, ['stock.view', 'customer.view'])).toBe(true);
    expect(canAny(me, [])).toBe(true);
  });

  it('shows only the tabs the user may open (Menu is always visible)', () => {
    expect(visibleTabs(me)).toEqual(['sales', 'customers', 'menu']);
    expect(visibleTabs({ permissions: ['dashboard.view', 'stock.view'] })).toEqual([
      'home',
      'stock',
      'menu',
    ]);
    expect(visibleTabs(null)).toEqual(['menu']);
  });
});

describe('phone', () => {
  it('normalizes local input to E.164', () => {
    expect(normalizePhone('+998 90 123-45-67')).toBe('+998901234567');
    expect(PHONE_PATTERN.test(normalizePhone('+998 (90) 123 45 67'))).toBe(true);
    expect(PHONE_PATTERN.test(normalizePhone('90 123'))).toBe(false);
  });
});
