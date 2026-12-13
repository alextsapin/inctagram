import { instance } from '@/shared/api';

import type { PaymentMethod } from '../model/types';

import { getMockPaymentMethods } from './mocks';

// TODO: поставить false и удалить mocks.ts, когда бэкенд добавит
// /api/v1/billing
const USE_MOCKS = true;

export const paymentMethodsApi = {
    // GET /api/v1/billing/payment-methods — способы оплаты.
    // ЧЕРНОВИК: документ допускает зависимость методов от тарифа
    // («с параметром тарифа при необходимости»), поэтому planId необязателен.
    // Access token добавляет interceptor instance.
    async getPaymentMethods(planId?: string): Promise<{ items: PaymentMethod[] }> {
        if (USE_MOCKS) {
            return getMockPaymentMethods(planId);
        }

        const { data } = await instance.get<{ items: PaymentMethod[] }>(
            '/api/v1/billing/payment-methods',
            { params: planId === undefined ? undefined : { planId } },
        );

        return data;
    },
};
