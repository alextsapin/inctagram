import type { CheckoutStatus } from './types';

// Рабочая форма события для моков и интеграции BLD-172.
// Окончательный формат SSE предстоит согласовать с backend.
export type BillingEvent = {
    type: 'payment.status.changed';
    checkoutId: string;
    status: CheckoutStatus;
};
