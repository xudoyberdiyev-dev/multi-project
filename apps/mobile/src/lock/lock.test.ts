import { memoryStorage } from '../lib/secure-storage';
import { MAX_PIN_ATTEMPTS, checkNewPin, registerFailure, shouldLockOnResume } from './lock-state';
import { createPinRecord, createPinStore, parsePinRecord, verifyPin } from './pin';

describe('PIN rules', () => {
  it.each([
    ['123', 'LENGTH'],
    ['12a4', 'DIGITS'],
    ['1111', 'WEAK'],
    ['1234', 'WEAK'],
    ['9876', 'WEAK'],
    ['2580', null],
    ['1123', null],
  ])('checkNewPin(%s) → %s', (pin, expected) => {
    expect(checkNewPin(pin)).toBe(expected);
  });

  it('locks after the background timeout only', () => {
    expect(shouldLockOnResume(null, 10_000, 60_000)).toBe(false);
    expect(shouldLockOnResume(0, 59_999, 60_000)).toBe(false);
    expect(shouldLockOnResume(0, 60_000, 60_000)).toBe(true);
    expect(shouldLockOnResume(1_000, 1_000, 0)).toBe(true);
  });

  it('wipes the session after the maximum number of failed attempts', () => {
    let attempts = 0;
    for (let i = 1; i < MAX_PIN_ATTEMPTS; i++) {
      const r = registerFailure(attempts);
      expect(r.wipe).toBe(false);
      expect(r.remaining).toBe(MAX_PIN_ATTEMPTS - i);
      attempts = r.attempts;
    }
    expect(registerFailure(attempts)).toEqual({
      attempts: MAX_PIN_ATTEMPTS,
      remaining: 0,
      wipe: true,
    });
  });
});

describe('PIN hashing and storage', () => {
  const salt = new Uint8Array(16).fill(7);

  it('never stores the PIN in clear text and verifies with the salted hash', () => {
    const record = createPinRecord('2580', salt, 50);
    expect(JSON.stringify(record)).not.toContain('2580');
    expect(record.salt).toBe('07'.repeat(16));
    expect(verifyPin('2580', record)).toBe(true);
    expect(verifyPin('2581', record)).toBe(false);
  });

  it('different salts give different hashes for the same PIN', () => {
    const a = createPinRecord('2580', salt, 10);
    const b = createPinRecord('2580', new Uint8Array(16).fill(8), 10);
    expect(a.hash).not.toBe(b.hash);
  });

  it('rejects corrupt records', () => {
    expect(parsePinRecord(null)).toBeNull();
    expect(parsePinRecord('{')).toBeNull();
    expect(
      parsePinRecord(JSON.stringify({ v: 2, salt: 'aa', hash: 'bb', iterations: 1 })),
    ).toBeNull();
  });

  it('persists PIN, attempts and biometric flag in the key-value store and clears them', async () => {
    const storage = memoryStorage();
    const store = createPinStore(storage, 20);
    expect(await store.hasPin()).toBe(false);
    await store.setPin('2580');
    expect(await store.hasPin()).toBe(true);
    expect(await store.verify('2580')).toBe(true);
    expect(await store.verify('0000')).toBe(false);
    await store.setAttempts(3);
    expect(await store.attempts()).toBe(3);
    await store.setBiometricEnabled(true);
    expect(await store.biometricEnabled()).toBe(true);
    await store.clear();
    expect(storage.data.size).toBe(0);
    expect(await store.verify('2580')).toBe(false);
  });
});
