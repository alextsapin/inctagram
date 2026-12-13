import { instance } from '@/shared/api';

import type { Plan } from '../model/types';

import { getMockPlans } from './mocks';

// TODO: поставить false и удалить mocks.ts, когда бэкенд добавит
// /api/v1/billing
const USE_MOCKS = true;

export const plansApi = {
    // GET /api/v1/billing/plans — каталог тарифов.
    // Access token добавляет interceptor instance.
    async getPlans(): Promise<{ items: Plan[] }> {
        if (USE_MOCKS) {
            return getMockPlans();
        }

        const { data } = await instance.get<{ items: Plan[] }>('/api/v1/billing/plans');

        return data;
    },
};
