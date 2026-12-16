import { isUUID } from 'class-validator';
import { uuidv7 } from './uuid7';

describe('uuidv7', () => {
  it('produces valid, strictly increasing UUIDs even within one millisecond', () => {
    const ids = Array.from({ length: 5000 }, () => uuidv7(1_800_000_000_000));
    expect(ids.every((id) => isUUID(id))).toBe(true);
    for (let i = 1; i < ids.length; i++) expect(ids[i] > ids[i - 1]).toBe(true);
    expect(ids[0][14]).toBe('7');
  });

  it('orders by time', () => {
    const a = uuidv7(1_900_000_000_000);
    const b = uuidv7(1_900_000_000_001);
    expect(b > a).toBe(true);
  });
});
