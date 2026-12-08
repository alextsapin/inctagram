'use client';

import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { subscriptionQueryKeys } from '../api/queryKeys';
import { subscriptionApi } from '../api/subscriptionApi';

import type { CurrentSubscriptionsResponse } from './types';

// Текущие подписки и общий флаг автопродления
// (GET /api/v1/billing/subscription). Пустой items — активной подписки нет,
// это не ошибка.
export const useCurrentSubscriptions = (): UseQueryResult<
    CurrentSubscriptionsResponse,
    Error
> =>
    useQuery({
        queryKey: subscriptionQueryKeys.current(),
        queryFn: () => subscriptionApi.getCurrentSubscriptions(),
    });
