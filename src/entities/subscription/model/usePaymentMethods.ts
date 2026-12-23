'use client';

import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { paymentMethodsApi } from '../api/paymentMethodsApi';
import { paymentMethodQueryKeys } from '../api/queryKeys';

import type { PaymentMethod } from './types';

export const usePaymentMethods = (): UseQueryResult<{ items: PaymentMethod[] }, Error> =>
    useQuery({
        queryKey: paymentMethodQueryKeys.list(),
        queryFn: paymentMethodsApi.getPaymentMethods,
        retry: false,
    });
