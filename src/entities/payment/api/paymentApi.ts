import { instance } from '@/shared/api';

import type { GetMyPaymentsParams, MyPaymentsResponse } from '../model/types';

import { getMockMyPayments } from './mocks';

// TODO: поставить false и удалить mocks.ts, когда бэкенд добавит
// /api/v1/billing
const USE_MOCKS = true;

export const paymentApi = {
    // GET /api/v1/billing/payments?page=&pageSize= — история платежей
    // пользователя. Access token добавляет interceptor instance.
    async getMyPayments({
        page,
        pageSize,
    }: GetMyPaymentsParams): Promise<MyPaymentsResponse> {
        if (USE_MOCKS) {
            return getMockMyPayments({ page, pageSize });
        }

        const { data } = await instance.get<MyPaymentsResponse>(
            '/api/v1/billing/payments',
            { params: { page, pageSize } },
        );

        return data;
    },
};
