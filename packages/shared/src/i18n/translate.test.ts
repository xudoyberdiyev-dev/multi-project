import { flatten, parseLocale, translate } from './translate';

describe('translate', () => {
  const dict = flatten({ a: { b: 'Salom, {name}!', c: '{n} ta' }, d: 'Oddiy' });

  it('flattens nested message trees into dotted keys', () => {
    expect(dict).toEqual({ 'a.b': 'Salom, {name}!', 'a.c': '{n} ta', d: 'Oddiy' });
  });

  it('substitutes params and keeps unknown placeholders', () => {
    expect(translate(dict, 'a.b', { name: 'Ali' })).toBe('Salom, Ali!');
    expect(translate(dict, 'a.c', { x: 1 })).toBe('{n} ta');
    expect(translate(dict, 'a.c', { n: 0 })).toBe('0 ta');
  });

  it('returns the key itself when missing', () => {
    expect(translate(dict, 'nope.key')).toBe('nope.key');
  });

  it('parses locale values with Latin as default', () => {
    expect(parseLocale('UZ_CYRL')).toBe('UZ_CYRL');
    expect(parseLocale('UZ_LATN')).toBe('UZ_LATN');
    expect(parseLocale(undefined)).toBe('UZ_LATN');
    expect(parseLocale('en')).toBe('UZ_LATN');
  });
});
