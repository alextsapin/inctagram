'use client';

import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { paymentMethodsApi } from '../api/paymentMethodsApi';
import { paymentMethodQueryKeys } from '../api/queryKeys';

import type { PaymentMethod } from './types';

// Способы оплаты (GET /api/v1/billing/payment-methods).
// ЧЕРНОВИК: planId необязателен — документ допускает зависимость методов
// от тарифа, но не описывает её.
export const usePaymentMethods = (
    planId?: string,
): UseQueryResult<{ items: PaymentMethod[] }, Error> =>
    useQuery({
        queryKey: paymentMethodQueryKeys.byPlan(planId),
        queryFn: () => paymentMethodsApi.getPaymentMethods(planId),
    });
