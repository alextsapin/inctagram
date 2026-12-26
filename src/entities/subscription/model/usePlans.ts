'use client';

import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { plansApi } from '../api/plansApi';
import { planQueryKeys } from '../api/queryKeys';

import type { Plan } from './types';

// Каталог тарифов (GET /api/v1/billing/plans).
export const usePlans = (): UseQueryResult<{ items: Plan[] }, Error> =>
    useQuery({
        queryKey: planQueryKeys.list(),
        queryFn: plansApi.getPlans,
        retry: false,
    });
