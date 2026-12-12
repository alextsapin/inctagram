'use client';

import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { subscriptionQueryKeys } from '../api/queryKeys';
import { subscriptionApi } from '../api/subscriptionApi';

import type { CheckoutStatusResponse } from './types';

/**
 * Разовая сверка статуса оплаты через `GET /api/v1/billing/checkout/{checkoutId}`.
 *
 * Без polling, без тайм-аута и без `recheckStatus`: документ прямо запрещает
 * старый цикл опроса каждые 2 секунды и трактовку 20 секунд как границы оплаты.
 * Повторная сверка — новый вызов хука (например, по кнопке Retry).
 *
 * `checkoutId === null` — оплата ещё не создана, запрос не уходит.
 */
export const useCheckoutStatus = (
    checkoutId: string | null,
): UseQueryResult<CheckoutStatusResponse, Error> =>
    useQuery({
        queryKey: subscriptionQueryKeys.checkout(checkoutId ?? ''),
        queryFn: ({ signal }) => {
            if (checkoutId === null) {
                throw new Error('checkoutId is required');
            }

            return subscriptionApi.getCheckoutStatus(checkoutId, signal);
        },
        enabled: checkoutId !== null,
        retry: false,
    });
