'use client';

import { useMutation } from '@tanstack/react-query';
import { useRef } from 'react';
import { createIdempotencyKeeper } from '@multishop/shared/idempotency';

/**
 * Hujjat yaratuvchi so'rov: Idempotency-Key har yuborish urinishiga bitta; tarmoq xatosidan keyin
 * "Qayta yuborish" bir xil ma'lumot bilan o'sha kalitni ishlatadi (NFR-09).
 */
export function useDocumentSubmit<TInput, TResult>(
  send: (input: TInput, key: string) => Promise<TResult>,
  onSuccess?: (result: TResult, input: TInput) => void,
) {
  const keeper = useRef(createIdempotencyKeeper());
  return useMutation({
    mutationFn: (input: TInput) => send(input, keeper.current.keyFor(input)),
    onSuccess: (result, input) => {
      keeper.current.reset();
      onSuccess?.(result, input);
    },
  });
}
