'use client';

import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { subscriptionQueryKeys } from '../api/queryKeys';
import { subscriptionApi } from '../api/subscriptionApi';

import type { CurrentSubscription } from './types';

export const useCurrentSubscription = (): UseQueryResult<CurrentSubscription, Error> =>
    useQuery({
        queryKey: subscriptionQueryKeys.current(),
        queryFn: subscriptionApi.getCurrentSubscription,
        retry: false,
    });
