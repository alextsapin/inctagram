// Ответ GET /api/v1/billing/payments: одна строка истории платежей.
export type Payment = {
    id: string;
    // Дата оплаты в ISO 8601, например '2026-12-08T10:15:00.000Z'
    paidAt: string;
    // Дата окончания оплаченной подписки в ISO 8601
    subscriptionEndsAt: string;
    price: number;
    currency: string;
    // ЗАМОРОЖЕННАЯ категория, не ссылка на planId: история остаётся читаемой,
    // даже если тариф в каталоге изменят
    subscriptionType: 'DAILY' | 'WEEKLY' | 'MONTHLY';
    paymentType: 'STRIPE' | 'YOOKASSA';
};

// Параметры страницы истории платежей. Нумерация страниц — с 1.
export type GetMyPaymentsParams = {
    page: number;
    pageSize: number;
};

// Ответ GET /api/v1/billing/payments: страница платежей и параметры пагинации.
export type MyPaymentsResponse = {
    items: Payment[];
    // Номер запрошенной страницы, с 1
    page: number;
    pageSize: number;
    // Общее число страниц при текущем pageSize
    pagesCount: number;
    // Общее число платежей
    totalCount: number;
};
