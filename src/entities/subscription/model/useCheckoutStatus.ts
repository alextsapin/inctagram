'use client';

import { useEffect, useState } from 'react';

import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { subscriptionQueryKeys } from '../api/queryKeys';
import { subscriptionApi } from '../api/subscriptionApi';

import type { CheckoutStatusResponse } from './types';

// Как часто опрашиваем статус оплаты, пока он PENDING
const POLLING_INTERVAL_MS = 2_000;

// Сколько ждём оплату, прежде чем показать «не дождались». Дальше опрос
// прекращается, чтобы не дёргать бэкенд бесконечно.
const POLLING_TIMEOUT_MS = 20_000;

export type UseCheckoutStatusResult = UseQueryResult<CheckoutStatusResponse, Error> & {
    // true, если за 20 секунд статус так и не стал PAID/FAILED
    isTimedOut: boolean;
};

/**
 * Опрашивает статус оплаты через `GET /api/v1/billing/checkout/{checkoutId}`.
 *
 * Пока статус PENDING, запрос повторяется раз в 2 секунды. Через 20 секунд
 * опрос прекращается и выставляется `isTimedOut`. Ошибки не ретраятся
 * (`retry: false`): статус оплаты — не тот запрос, который стоит повторять
 * вслепую.
 *
 * `checkoutId === null` — оплата ещё не создана, запрос не уходит.
 */
export const useCheckoutStatus = (checkoutId: string | null): UseCheckoutStatusResult => {
    const [isTimedOut, setIsTimedOut] = useState(false);

    // Новый checkoutId — новый отсчёт: сбрасываем таймаут прошлой оплаты
    useEffect(() => {
        setIsTimedOut(false);
    }, [checkoutId]);

    useEffect(() => {
        if (checkoutId === null) {
            return undefined;
        }

        const timeoutId = setTimeout(() => {
            setIsTimedOut(true);
        }, POLLING_TIMEOUT_MS);

        return () => {
            clearTimeout(timeoutId);
        };
    }, [checkoutId]);

    const query = useQuery({
        // enabled гарантирует, что queryFn не вызовется при null, но тип сузить
        // этим не помогает — проверяем ещё раз
        queryKey: subscriptionQueryKeys.checkout(checkoutId ?? ''),
        queryFn: () => {
            if (checkoutId === null) {
                throw new Error('checkoutId is required');
            }

            return subscriptionApi.getCheckoutStatus(checkoutId);
        },
        enabled: checkoutId !== null && !isTimedOut,
        retry: false,
        // Функция от query: опрос идёт, только пока статус PENDING
        refetchInterval: query =>
            query.state.data?.status === 'PENDING' ? POLLING_INTERVAL_MS : false,
    });

    return { ...query, isTimedOut };
};
