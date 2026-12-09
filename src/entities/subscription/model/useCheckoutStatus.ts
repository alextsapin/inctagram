'use client';

import { useEffect, useRef, useState } from 'react';

import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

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
    // Повторная попытка после тайм-аута: тайм-аут не значит, что платёж
    // не прошёл, поэтому пользователь может перепроверить статус вручную
    recheckStatus: () => void;
};

/**
 * Опрашивает статус оплаты через `GET /api/v1/billing/checkout/{checkoutId}`.
 *
 * Пока статус PENDING, запрос повторяется раз в 2 секунды. Через 20 секунд
 * опрос прекращается и выставляется `isTimedOut`. Ошибки не ретраятся
 * (`retry: false`) и останавливают опрос: повторять статус оплаты вслепую
 * бессмысленно.
 *
 * `checkoutId === null` — оплата ещё не создана, запрос не уходит.
 */
export const useCheckoutStatus = (checkoutId: string | null): UseCheckoutStatusResult => {
    const [isTimedOut, setIsTimedOut] = useState(false);
    // Инкремент запускает новый цикл ожидания для того же checkoutId
    const [recheckCount, setRecheckCount] = useState(0);
    const timeoutIdRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const queryClient = useQueryClient();

    const query = useQuery({
        // enabled гарантирует, что queryFn не вызовется при null, но тип сузить
        // этим не помогает — проверяем ещё раз
        queryKey: subscriptionQueryKeys.checkout(checkoutId ?? ''),
        queryFn: ({ signal }) => {
            if (checkoutId === null) {
                throw new Error('checkoutId is required');
            }

            return subscriptionApi.getCheckoutStatus(checkoutId, signal);
        },
        enabled: checkoutId !== null && !isTimedOut,
        retry: false,
        // Статус оплаты не перезапрашиваем при возврате фокуса и сети:
        // опрос идёт только по таймеру, пока статус PENDING
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        // Функция от query: опрос идёт, только пока статус PENDING и запрос
        // не упал. При ошибке data сохраняет последний PENDING, поэтому одной
        // проверки data недостаточно
        refetchInterval: query =>
            query.state.status !== 'error' && query.state.data?.status === 'PENDING'
                ? POLLING_INTERVAL_MS
                : false,
    });

    const status = query.data?.status;
    const isFinalStatus = status === 'PAID' || status === 'FAILED';

    // Новый checkoutId — новый цикл: сбрасываем таймаут прошлой оплаты
    useEffect(() => {
        setIsTimedOut(false);
    }, [checkoutId]);

    // Таймер стартует при смене checkoutId и при повторной проверке.
    // Промежуточные PENDING отсчёт не сбрасывают
    useEffect(() => {
        if (checkoutId === null) {
            return undefined;
        }

        timeoutIdRef.current = setTimeout(() => {
            timeoutIdRef.current = null;
            setIsTimedOut(true);
            // Отменяем уже выполняющийся запрос: его поздний ответ не должен
            // попасть в кэш и дать isTimedOut вместе с PAID
            queryClient.cancelQueries({
                queryKey: subscriptionQueryKeys.checkout(checkoutId),
            });
        }, POLLING_TIMEOUT_MS);

        return () => {
            if (timeoutIdRef.current !== null) {
                clearTimeout(timeoutIdRef.current);
                timeoutIdRef.current = null;
            }
        };
    }, [checkoutId, recheckCount, queryClient]);

    // Финальный статус или ошибка завершают цикл: таймер останавливаем сразу,
    // чтобы поздний тик не выставил isTimedOut при уже известном результате
    useEffect(() => {
        if (!isFinalStatus && !query.isError) {
            return;
        }

        if (timeoutIdRef.current !== null) {
            clearTimeout(timeoutIdRef.current);
            timeoutIdRef.current = null;
        }
    }, [checkoutId, status, isFinalStatus, query.isError]);

    const recheckStatus = (): void => {
        setIsTimedOut(false);
        setRecheckCount(count => count + 1);
    };

    return { ...query, isTimedOut, recheckStatus };
};
