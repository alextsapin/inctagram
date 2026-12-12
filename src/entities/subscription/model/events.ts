import type { CheckoutStatus } from './types';

// Форма события backend по SSE (GET /api/v1/billing/events — адрес
// ПОДТВЕРЖДЁН). Сам транспорт (EventSource/reconnect/cleanup/закрытие
// при logout) — задача 6, здесь только форма данных.
// ЧЕРНОВИК: единственный известный тип события — "payment.status.changed".
export type BillingEvent = {
    type: 'payment.status.changed';
    checkoutId: string;
    status: CheckoutStatus;
};
