// Каталог тарифов платного аккаунта (GET /api/v1/billing/plans).
export type Plan = {
    id: string;
    subscriptionType: 'DAILY' | 'WEEKLY' | 'MONTHLY';
    // Длительность тарифа в днях — свойство тарифа, приезжает вместе с ним
    durationDays: number;
    // Плоские price/currency, как в примере документа (не { amount, currency })
    price: number;
    currency: string;
};

// Способ оплаты из каталога (GET /api/v1/billing/payment-methods).
export type PaymentMethod = {
    // Опаковый id каталога, например "stripe"
    id: string;
    provider: 'STRIPE' | 'YOOKASSA';
    // Отображаемое имя: "Stripe", "ЮКасса"
    name: string;
};

// Одна активная подписка пользователя (GET /api/v1/billing/subscription).
// Подписка всегда одна: накопления подписок в контракте больше нет.
export type CurrentSubscription = {
    id: string;
    // Название тарифа UI берёт из каталога (usePlans) по id
    planId: string;
    status: 'ACTIVE' | 'CANCELLED';
    startsAt: string;
    endsAt: string;
    // null при status: CANCELLED
    nextPaymentAt: string | null;
    // Приходит с бэкенда, фронт не вычисляет
    canCancel: boolean;
};

// Ответ GET /api/v1/billing/subscription.
export type CurrentSubscriptionResponse = {
    subscription: CurrentSubscription | null;
    // Независимый флаг backend — не выводится из status на фронте
    canPurchase: boolean;
};

// Тело POST /api/v1/billing/checkout.
export type CreateCheckoutDto = {
    planId: string;
    paymentMethodId: string;
};

// Ответ POST /api/v1/billing/checkout.
export type CheckoutResponse = {
    // ЧЕРНОВИК: не показан на диаграмме согласования, нужен для сверки с SSE —
    // рабочее предположение
    checkoutId: string;
    // ПОДТВЕРЖДЕНО: именно checkoutUrl, не url
    checkoutUrl: string;
};

// Статус оплаты, который фронт сверяет после возврата со страницы оплаты.
export type CheckoutStatus = 'PENDING' | 'PAID' | 'FAILED';

// Ответ GET /api/v1/billing/checkout/{checkoutId}.
export type CheckoutStatusResponse = {
    status: CheckoutStatus;
};
