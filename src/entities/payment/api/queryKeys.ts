export const paymentQueryKeys = {
    all: ['payments'] as const,

    // Страница истории платежей (GET /api/v1/billing/payments).
    // page и pageSize входят в ключ: у каждой страницы своя запись кэша,
    // поэтому keepPreviousData в useMyPayments показывает предыдущую страницу,
    // пока грузится новая.
    list: (page: number, pageSize: number) =>
        [...paymentQueryKeys.all, 'list', page, pageSize] as const,
};
