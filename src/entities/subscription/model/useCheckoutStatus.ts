'use client';

import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { subscriptionQueryKeys } from '../api/queryKeys';
import { subscriptionApi } from '../api/subscriptionApi';

import type { CheckoutStatusResponse } from './types';

/**
 * Сверка статуса при открытии экрана, возвращении на вкладку и восстановлении
 * соединения. Для ручной сверки используется `refetch()`. Без checkoutId
 * запрос отключён. `PENDING` сохраняет смысл «платёж обрабатывается».
 */
export const useCheckoutStatus = (
    checkoutId: string | null,
): UseQueryResult<CheckoutStatusResponse, Error> =>
    useQuery({
        queryKey: subscriptionQueryKeys.checkout(checkoutId ?? ''),
        queryFn: ({ signal }) => {
            if (!checkoutId) {
                throw new Error('checkoutId is required');
            }

            return subscriptionApi.getCheckoutStatus(checkoutId, signal);
        },
        enabled: Boolean(checkoutId),
        staleTime: 0,
        refetchOnMount: true,
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
        refetchInterval: false,
        retry: false,
    });
