import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';
import { useSession } from '../auth/session';
import { LOCK_TIMEOUT_MS } from '../config';
import { useServices } from '../services';
import { registerFailure, shouldLockOnResume } from './lock-state';

export type PinState = 'loading' | 'none' | 'set';

export interface UnlockResult {
  ok: boolean;
  remaining: number;
  wiped: boolean;
}

export interface Lock {
  pinState: PinState;
  locked: boolean;
  biometricEnabled: boolean;
  biometricAvailable: boolean;
  setupPin(pin: string): Promise<void>;
  unlock(pin: string): Promise<UnlockResult>;
  unlockWithBiometrics(prompt: string, cancelLabel: string): Promise<boolean>;
  setBiometricEnabled(enabled: boolean): Promise<void>;
}

const LockContext = createContext<Lock | null>(null);

/**
 * FR-TIZ-03: kirgandan keyin PIN o'rnatiladi; ilova sovuq ochilganda va fonda `LOCK_TIMEOUT_MS`
 * dan ko'p turganda qulflanadi. Qulf ekrani navigatsiya ustida chiqadi — ochiq ekranlar holati
 * saqlanadi.
 */
export function LockProvider({
  children,
  timeoutMs = LOCK_TIMEOUT_MS,
}: {
  children: ReactNode;
  timeoutMs?: number;
}) {
  const { pins, biometrics } = useServices();
  const session = useSession();
  const [pinState, setPinState] = useState<PinState>('loading');
  const [locked, setLocked] = useState(true);
  const [biometricEnabled, setBiometricFlag] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const backgroundAt = useRef<number | null>(null);
  const pinStateRef = useRef<PinState>('loading');
  useEffect(() => {
    pinStateRef.current = pinState;
  }, [pinState]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [hasPin, bioFlag, bioAvailable] = await Promise.all([
        pins.hasPin(),
        pins.biometricEnabled(),
        biometrics.available(),
      ]);
      if (cancelled) return;
      setBiometricAvailable(bioAvailable);
      setBiometricFlag(bioFlag && bioAvailable);
      setPinState(hasPin ? 'set' : 'none');
      setLocked(hasPin);
    })();
    return () => {
      cancelled = true;
    };
  }, [pins, biometrics]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        backgroundAt.current = Date.now();
      } else if (state === 'active') {
        if (
          pinStateRef.current === 'set' &&
          shouldLockOnResume(backgroundAt.current, Date.now(), timeoutMs)
        ) {
          setLocked(true);
        }
        backgroundAt.current = null;
      }
    });
    return () => sub.remove();
  }, [timeoutMs]);

  const setupPin = useCallback(
    async (pin: string) => {
      await pins.setPin(pin);
      setPinState('set');
      setLocked(false);
    },
    [pins],
  );

  const unlock = useCallback(
    async (pin: string): Promise<UnlockResult> => {
      if (await pins.verify(pin)) {
        await pins.setAttempts(0);
        setLocked(false);
        return { ok: true, remaining: 0, wiped: false };
      }
      const failure = registerFailure(await pins.attempts());
      await pins.setAttempts(failure.attempts);
      if (failure.wipe) await session.logout('pinWiped');
      return { ok: false, remaining: failure.remaining, wiped: failure.wipe };
    },
    [pins, session],
  );

  const unlockWithBiometrics = useCallback(
    async (prompt: string, cancelLabel: string) => {
      const ok = await biometrics.authenticate(prompt, cancelLabel);
      if (ok) {
        await pins.setAttempts(0);
        setLocked(false);
      }
      return ok;
    },
    [biometrics, pins],
  );

  const setBiometricEnabled = useCallback(
    async (enabled: boolean) => {
      await pins.setBiometricEnabled(enabled);
      setBiometricFlag(enabled);
    },
    [pins],
  );

  const value = useMemo<Lock>(
    () => ({
      pinState,
      locked: pinState === 'set' && locked,
      biometricEnabled,
      biometricAvailable,
      setupPin,
      unlock,
      unlockWithBiometrics,
      setBiometricEnabled,
    }),
    [
      pinState,
      locked,
      biometricEnabled,
      biometricAvailable,
      setupPin,
      unlock,
      unlockWithBiometrics,
      setBiometricEnabled,
    ],
  );

  return <LockContext.Provider value={value}>{children}</LockContext.Provider>;
}

export function useLock(): Lock {
  const ctx = useContext(LockContext);
  if (!ctx) throw new Error('useLock must be used inside LockProvider');
  return ctx;
}
