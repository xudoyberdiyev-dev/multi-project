import { createIdempotencyKeeper } from '@multishop/shared/idempotency';
import { problemMessage } from '@multishop/shared/problem';
import { useInfiniteQuery, type QueryKey } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Page } from '@multishop/shared/api-types';
import { useI18n } from '../i18n';

export function useDebounced<T>(value: T, ms = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

/** Xato → foydalanuvchi matni (`errors.<CODE>` + tafsilot satrlari). */
export function useProblemText() {
  const { t, has } = useI18n();
  return useCallback(
    (error: unknown, describeProduct?: (id: string) => string | undefined) =>
      problemMessage(error, t, has, describeProduct),
    [t, has],
  );
}

/**
 * Hujjat yaratish: har urinishga `Idempotency-Key`; ma'lumot o'zgarmagan holda "Qayta yuborish" —
 * o'sha kalit (server ikkinchi hujjat yaratmaydi), muvaffaqiyatdan keyin — yangi kalit.
 */
export function useSubmit<TInput, TResult>(send: (input: TInput, key: string) => Promise<TResult>) {
  const keeper = useRef(createIdempotencyKeeper()).current;
  const [isPending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const submit = useCallback(
    async (input: TInput): Promise<TResult | undefined> => {
      setPending(true);
      setError(null);
      try {
        const result = await send(input, keeper.keyFor(input));
        keeper.reset();
        return result;
      } catch (e) {
        setError(e);
        return undefined;
      } finally {
        setPending(false);
      }
    },
    [send, keeper],
  );
  return { submit, isPending, error, clearError: () => setError(null) };
}

/** Kursorli ro'yxat (`?cursor=&limit=`). */
export function useCursorList<T>(
  queryKey: QueryKey,
  fetchPage: (cursor: string | undefined) => Promise<Page<T>>,
  enabled = true,
) {
  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => fetchPage(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled,
  });
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  return { ...query, items };
}
