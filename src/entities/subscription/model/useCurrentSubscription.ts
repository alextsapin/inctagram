'use client';

import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { subscriptionQueryKeys } from '../api/queryKeys';
import { subscriptionApi } from '../api/subscriptionApi';

import type { CurrentSubscriptionResponse } from './types';

// Текущая подписка и флаг canPurchase (GET /api/v1/billing/subscription).
// subscription: null — подписки нет, это не ошибка.
export const useCurrentSubscription = (): UseQueryResult<
    CurrentSubscriptionResponse,
    Error
> =>
    useQuery({
        queryKey: subscriptionQueryKeys.current(),
        queryFn: () => subscriptionApi.getCurrentSubscription(),
    });
