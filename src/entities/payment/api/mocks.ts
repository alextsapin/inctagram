import { getSubscriptionPlan } from '@/entities/subscription';
import {
    createInitialPayments,
    delay,
    MOCK_DELAY_MS,
    readPayments,
    writePayments,
} from '@/shared/api/mocks/billing';

import type { GetMyPaymentsParams, MyPaymentsResponse } from '../model/types';

// Переключатель пустой истории платежей — для проверки empty-состояния
export const MOCK_HAS_PAYMENTS = true;

// GET /api/v1/billing/payments?page=&pageSize=
export const getMockMyPayments = async ({
    page,
    pageSize,
}: GetMyPaymentsParams): Promise<MyPaymentsResponse> => {
    await delay(MOCK_DELAY_MS);

    if (!MOCK_HAS_PAYMENTS) {
        return { items: [], page, pageSize, pagesCount: 0, totalCount: 0 };
    }

    // Стартовая история создаётся один раз и живёт в sessionStorage: новые
    // платежи из успешной оплаты добавляются в её начало
    const stored = readPayments();
    const payments =
        stored ?? createInitialPayments(type => getSubscriptionPlan(type).price);

    if (stored === null) {
        writePayments(payments);
    }

    const start = (page - 1) * pageSize;
    const totalCount = payments.length;

    return {
        items: payments.slice(start, start + pageSize),
        page,
        pageSize,
        pagesCount: Math.ceil(totalCount / pageSize),
        totalCount,
    };
};
