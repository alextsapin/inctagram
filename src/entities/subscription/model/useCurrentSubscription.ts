'use client';

import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { subscriptionQueryKeys } from '../api/queryKeys';
import { subscriptionApi } from '../api/subscriptionApi';

import type { CurrentSubscriptionResponse } from './types';

export const useCurrentSubscription = (): UseQueryResult<
    CurrentSubscriptionResponse,
    Error
> =>
    useQuery({
        queryKey: subscriptionQueryKeys.current(),
        queryFn: subscriptionApi.getCurrentSubscription,
        retry: false,
    });
