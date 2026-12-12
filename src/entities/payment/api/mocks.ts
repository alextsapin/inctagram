import { readOrInitPayments, runBillingMock } from '@/shared/api/mocks/billing';

import type { GetMyPaymentsParams, MyPaymentsResponse } from '../model/types';

// Переключатель переехал в общий модуль моков: историю инициализируют и
// платежи, и успешная оплата в подписках. Реэкспорт сохраняет прежний импорт.
export { MOCK_HAS_PAYMENTS } from '@/shared/api/mocks/billing';

// GET /api/v1/billing/payments?page=&pageSize=
export const getMockMyPayments = ({
    page,
    pageSize,
}: GetMyPaymentsParams): Promise<MyPaymentsResponse> =>
    runBillingMock(() => {
        const payments = readOrInitPayments();
        const start = (page - 1) * pageSize;
        const totalCount = payments.length;

        return {
            items: payments.slice(start, start + pageSize),
            page,
            pageSize,
            pagesCount: Math.ceil(totalCount / pageSize),
            totalCount,
        };
    });
