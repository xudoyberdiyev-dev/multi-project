import type { NavigationContainerRefWithCurrent } from '@react-navigation/native';
import { useCallback, useEffect, useRef } from 'react';
import { useSession } from '../auth/session';
import { useLock } from '../lock/lock-context';
import { visibleTabs } from '../navigation/tabs';
import type { TabParams } from '../navigation/types';
import { useServices } from '../services';
import { pushTarget } from './routes';

/**
 * RootNavigator uchun: (1) kirish va qulf ochilgandan keyin bir marta push ro'yxatdan o'tkaziladi
 * (faqat `notification.view` bo'lsa — server ham faqat shularga yuboradi); (2) bosilgan bildirishnoma
 * `data.route` bo'yicha tegishli ekranni ochadi — qulf ochilgach va navigatsiya tayyor bo'lgach.
 */
export function usePushNotifications(navRef: NavigationContainerRefWithCurrent<TabParams>) {
  const { push } = useServices();
  const session = useSession();
  const lock = useLock();
  const pending = useRef<unknown>(null);
  const registeredFor = useRef<string | null>(null);
  const me = session.me;
  const canNotify = session.can('notification.view');

  useEffect(() => {
    if (!me) {
      registeredFor.current = null;
      return;
    }
    if (lock.locked || !canNotify || registeredFor.current === me.id) return;
    registeredFor.current = me.id;
    void push.register(me.locale);
  }, [me, lock.locked, canNotify, push]);

  const flush = useCallback(() => {
    if (pending.current === null || lock.locked || !navRef.isReady()) return;
    const target = pushTarget(pending.current, visibleTabs(me));
    pending.current = null;
    if (!target) return;
    navRef.navigate(target.tab, { screen: target.screen, params: target.params } as never);
  }, [lock.locked, me, navRef]);

  const flushRef = useRef(flush);
  useEffect(() => {
    flushRef.current = flush;
    flush();
  }, [flush]);

  useEffect(
    () =>
      push.onOpened((n) => {
        pending.current = n.data ?? {};
        flushRef.current();
      }),
    [push],
  );

  // NavigationContainer `onReady` uchun.
  return useCallback(() => flushRef.current(), []);
}
