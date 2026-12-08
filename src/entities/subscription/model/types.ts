import type { PaymentType, SubscriptionType } from './plans';

// Одна активная подписка пользователя. Контракт GET /api/v1/billing/subscription
// (единственное число).
export type CurrentSubscription = {
    id: string;
    subscriptionType: SubscriptionType;
    // Начало подписки в ISO 8601, например '2026-12-08T10:15:00.000Z'
    startsAt: string;
    // Окончание подписки в ISO 8601
    endsAt: string;
    // Дата следующего списания. null — автопродление выключено
    nextPaymentAt: string | null;
};

// Ответ GET /api/v1/billing/subscription: подписки и общий для всех флаг
// автопродления. Пустой items — активной подписки нет.
export type CurrentSubscriptionsResponse = {
    items: CurrentSubscription[];
    autoRenewal: boolean;
};

// Тело POST /api/v1/billing/checkout.
export type CreateCheckoutDto = {
    subscriptionType: SubscriptionType;
    paymentType: PaymentType;
};

// Ответ POST /api/v1/billing/checkout: ссылка на страницу оплаты Stripe/PayPal.
export type CheckoutResponse = {
    url: string;
};

// Статус оплаты, который фронт опрашивает после возврата со страницы оплаты.
export type CheckoutStatus = 'PENDING' | 'PAID' | 'FAILED';

// Ответ GET /api/v1/billing/checkout/{checkoutId}.
export type CheckoutStatusResponse = {
    status: CheckoutStatus;
};
