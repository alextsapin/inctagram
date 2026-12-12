export const subscriptionQueryKeys = {
    all: ['subscriptions'] as const,

    // Текущая подписка пользователя (GET /api/v1/billing/subscription).
    // Лежит внутри all, поэтому инвалидация subscriptionQueryKeys.all обновит
    // и текущую подписку, и статусы оплаты.
    current: () => [...subscriptionQueryKeys.all, 'current'] as const,

    // Статус конкретной оплаты (GET /api/v1/billing/checkout/{checkoutId}).
    // checkoutId входит в ключ: у каждой оплаты своя запись кэша.
    checkout: (checkoutId: string) =>
        [...subscriptionQueryKeys.all, 'checkout', checkoutId] as const,
};

export const planQueryKeys = {
    all: ['plans'] as const,

    // Каталог тарифов (GET /api/v1/billing/plans).
    list: () => [...planQueryKeys.all, 'list'] as const,
};

export const paymentMethodQueryKeys = {
    all: ['payment-methods'] as const,

    // Способы оплаты (GET /api/v1/billing/payment-methods).
    // planId входит в ключ: у разных тарифов может быть свой набор методов.
    byPlan: (planId?: string) =>
        [...paymentMethodQueryKeys.all, 'by-plan', planId ?? 'all'] as const,
};
