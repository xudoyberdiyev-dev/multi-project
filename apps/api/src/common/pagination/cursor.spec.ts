import { ApiError } from '../errors/api-errors';
import { decodeCursor, encodeCursor } from './cursor';

describe('cursor', () => {
  it('round-trips', () => {
    const c = encodeCursor({ n: "Krossovka 'A'", i: 'abc' });
    expect(c).not.toContain('Krossovka');
    expect(decodeCursor(c, ['n', 'i'])).toEqual({ n: "Krossovka 'A'", i: 'abc' });
  });

  it('rejects garbage', () => {
    expect(() => decodeCursor('not-a-cursor', ['n', 'i'])).toThrow(ApiError);
    expect(() => decodeCursor(encodeCursor({ n: 'x' }), ['n', 'i'])).toThrow(ApiError);
  });
});
